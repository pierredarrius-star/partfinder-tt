/**
 * Part sizes (outside diameter, inside diameter, length...). The catalogue does
 * not print them, but filter and bearing sellers do. We search the exact part
 * number and copy sizes only where the page itself labels them in millimetres.
 * No AI, no guessing: if sellers don't publish it, we say so.
 */

export type SizeKey = 'od' | 'id' | 'length' | 'width' | 'height' | 'thickness'
export type Size = { key: SizeKey; mm: number; sites: number }
export type SizeResult = { sizes: Size[]; thread: string | null; sources: string[] }
export type SearchHit = { url: string; title?: string; description?: string }

export const SIZE_LABEL: Record<SizeKey, string> = {
  od: 'Outside diameter (OD)',
  id: 'Inside diameter (ID)',
  length: 'Length',
  width: 'Width',
  height: 'Height',
  thickness: 'Thickness',
}

const LABELS: [SizeKey, string][] = [
  ['od', '(?:outer|outside|external)\\s+(?:diameter|dia)|\\bo\\.?d\\b'],
  ['id', '(?:inner|inside|internal|bore)\\s+(?:diameter|dia)|\\bi\\.?d\\b'],
  ['length', '\\blength'],
  ['width', '\\bwidth'],
  ['height', '\\bheight'],
  ['thickness', '\\bthickness'],
]
// "Outer Diameter. 68.00 mm", "Height (H) = 50,5 mm", "Length [mm]: 240"
const VALUE = '\\.?\\s*(?:\\([a-z]\\d?\\)|\\[[a-z]\\d?\\])?\\s*[:=.]?\\s*(\\d{1,4}(?:[.,]\\d{1,2})?)\\s*mm\\b'
const VALUE_UNIT_FIRST = '\\s*[\\[(]mm[\\])]\\s*[:=]?\\s*(\\d{1,4}(?:[.,]\\d{1,2})?)(?![\\d,.]*\\d)'
// A size that belongs to the box, or to a small piece of the part, is not the part's size.
const NOT_THE_PART = /(box|packag\w*|packing|carton|shipping|parcel|gasket|seal|item|product)\s*(?:size|dimensions?)?[\s:.,(-]*$/i

const squash = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')
const host = (url: string) => {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' }
}

/** Is this result about our part number, and not a different one that mentions it? */
function isAbout(hit: SearchHit, number: string): boolean {
  const mine = squash(number)
  const title = hit.title ?? ''
  if (squash(title).includes(mine)) return true
  if (!squash(hit.description ?? '').includes(mine)) return false
  const others = title.match(/\b[0-9A-Z]{5}-?[0-9A-Z]{5}\b/g)?.filter((t) => (t.match(/\d/g)?.length ?? 0) >= 5)
  return !others?.length
}

function readSizes(text: string): Map<SizeKey, number> {
  const found = new Map<SizeKey, number>()
  for (const [key, label] of LABELS) {
    for (const m of text.matchAll(new RegExp(`(?:${label})(?:${VALUE}|${VALUE_UNIT_FIRST})`, 'gi'))) {
      const before = text.slice(Math.max(0, m.index - 40), m.index)
      const mm = Number((m[1] ?? m[2]).replace(',', '.'))
      if (NOT_THE_PART.test(before) || !(mm >= 1 && mm <= 2500)) continue
      found.set(key, mm)
      break
    }
  }
  return found
}

export function sizesFromHits(number: string, hits: SearchHit[]): SizeResult {
  const byKey = new Map<SizeKey, Map<string, number>>()
  const threads = new Map<string, Set<string>>()
  const sources = new Set<string>()

  for (const hit of hits) {
    const site = host(hit.url)
    if (!site || !isAbout(hit, number)) continue
    const text = `${hit.title ?? ''} . ${hit.description ?? ''}`.replace(/\*+/g, '').replace(/\s+/g, ' ')
    for (const [key, mm] of readSizes(text)) {
      const sites = byKey.get(key) ?? new Map<string, number>()
      if (!sites.has(site)) sites.set(site, mm)
      byKey.set(key, sites)
      sources.add(site)
    }
    const thread = text.match(/\b(M\d{1,2}\s?[x×*]\s?\d(?:[.,]\d{1,2})?|\d\/\d\s?-\s?1\d(?:\s?UNF)?)\b/i)?.[1]
    if (thread) {
      const t = thread.toUpperCase().replace(/\s|UNF/g, '').replace(/[×*]/g, 'X').replace(',', '.')
      threads.set(t, (threads.get(t) ?? new Set()).add(site))
    }
  }

  const sizes: Size[] = []
  for (const key of Object.keys(SIZE_LABEL) as SizeKey[]) {
    const values = [...(byKey.get(key)?.values() ?? [])].sort((a, b) => a - b)
    if (values.length === 0) continue
    // The biggest group of sites that agree (within 2 mm or 2%).
    const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(2, a * 0.02)
    const groups = values.map((v) => values.filter((w) => near(v, w)))
    const most = Math.max(...groups.map((g) => g.length))
    const best = groups.filter((g) => g.length === most)
    // Sites disagree and none is backed up by another: no honest answer.
    if (most === 1 && values.length > 1) continue
    const group = best[0]
    sizes.push({ key, mm: group[Math.floor((group.length - 1) / 2)], sites: group.length })
  }
  const thread = [...threads].sort((a, b) => b[1].size - a[1].size)[0]?.[0] ?? null
  return { sizes, thread, sources: [...sources] }
}

/** Some Honda names carry the maker's own size: "Oil Seal, 80X94X8" is ID x OD x width. */
export function sizesFromName(name: string): { od: number; id: number; width: number } | null {
  const m = name.match(/^oil seal\b.*?(\d+(?:\.\d+)?)X(\d+(?:\.\d+)?)X(\d+(?:\.\d+)?)/i)
  if (!m) return null
  const [id, od, width] = m.slice(1).map(Number)
  return od > id ? { id, od, width } : null
}

// ── Remembering a size on the saved part ────────────────────────────────────
// Kept as plain words in the part's remarks, so Earl can read it too and the
// database needs no new column.
const NOTE = ' · Sizes from sellers: '
export const NO_SIZE = 'not published'

export function sizeNote(r: SizeResult): string {
  if (r.sizes.length === 0) return NO_SIZE
  const bits = r.sizes.map(
    (s) => `${SIZE_LABEL[s.key]} ${s.mm} mm (${s.sites > 1 ? `${s.sites} sites agree` : 'one site only, check first'})`,
  )
  return [...bits, ...(r.thread ? [`Thread ${r.thread}`] : [])].join(', ')
}

export function splitSizeNote(remarks: string | null): { remarks: string | null; size: string | null } {
  const i = ` · ${remarks ?? ''}`.indexOf(NOTE)
  if (!remarks || i === -1) return { remarks, size: null }
  const all = ` · ${remarks}`
  return { remarks: all.slice(3, i) || null, size: all.slice(i + NOTE.length) }
}

export function withSizeNote(remarks: string | null, note: string): string {
  const base = splitSizeNote(remarks).remarks
  return `${base ?? ''}${NOTE}${note}`.replace(/^ · /, '')
}

/** 2 Firecrawl credits. Server-only. */
export async function searchPartSizes(number: string, name: string): Promise<SizeResult> {
  const key = process.env.FIRECRAWL_API_KEY
  if (!key) throw new Error('FIRECRAWL_API_KEY is not set')
  const words = name.replace(/\[.*?\]|\(.*?\)/g, ' ').replace(/[^A-Za-z ]+/g, ' ').replace(/\s+/g, ' ').trim()
  const res = await fetch('https://api.firecrawl.dev/v2/search', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: `"${number}" ${words} outer diameter inner diameter height mm`, limit: 10 }),
    signal: AbortSignal.timeout(25_000),
  })
  if (!res.ok) throw new Error(`Firecrawl search ${res.status}`)
  const body = await res.json()
  if (!body?.success) throw new Error('Firecrawl search failed')
  return sizesFromHits(number, (body.data?.web ?? []) as SearchHit[])
}
