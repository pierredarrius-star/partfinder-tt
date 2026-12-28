/**
 * Working out which catalogue entry is the person's car, and what to ask when
 * more than one could be. Pure functions, tested in tests/partsouq.test.mts.
 */
import type { VehiclePage, VehicleRow } from '@/lib/partsouq-parse'

export type VehicleOption = {
  label: string
  detail: string | null
  urls: string[] // catalogue pages to open, best first
  model?: string // catalogue model name, when choosing between models
}

export type Identified =
  | { kind: 'vehicle'; page: VehiclePage }
  | { kind: 'choose'; by: 'trim' | 'chassis' | 'model'; options: VehicleOption[] }
  | { kind: 'none'; reason: 'not_found' | 'need_frame' | 'wrong_chassis' }

/** "nze144", "NZE144-AEXNK", "NZE144-6008051" and "DBA-RU1" all hold a chassis code. */
export function chassisOf(code: string | null | undefined): string | null {
  const joined = (code ?? '').trim().toUpperCase().replace(/^((?:[A-Z0-9]{3}-)?[A-Z]{1,5})[ -]+(?=\d{1,3}(?!\d))/, '$1')
  const bare = joined.replace(/^[A-Z0-9]{3}-(?=[A-Z]{1,5}\d)/, '').split('-')[0]
  return /^[A-Z]{1,5}\d{1,3}[A-Z]?$/.test(bare) ? bare : null
}

/** People type "Toyota Corolla Axio NZE 144" as the name. Split off the maker and the chassis code. */
export function splitCarName(name: string, brand: string): { model: string; chassis: string | null } {
  const noBrand = name.trim().replace(new RegExp(`^${brand.replace(/[^a-z]/gi, '')}\\s+`, 'i'), '')
  // The code must follow a model name, so models like "CX 5" or "RAV4" stay whole.
  const m = noBrand.match(/^(.*[a-z0-9])[\s(]+([a-z]{2,5})[ -]?(\d{2,3}[a-z]?)\)?$/i)
  const chassis = m ? chassisOf(m[2] + m[3]) : null
  return chassis ? { model: m![1], chassis } : { model: noBrand, chassis: null }
}

/**
 * Which of several models the chassis code points to, using the name on our own
 * checked service list ("NZE144" is the "Toyota Corolla Axio"). Null when unclear.
 */
export function modelForLabel(models: string[], label: string | null | undefined): string | null {
  if (!label) return null
  const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  const known = new Set(words(label))
  const scored = models.map((m) => ({ m, hits: words(m).filter((w) => known.has(w)).length, all: words(m).every((w) => known.has(w)) }))
  const top = Math.max(...scored.map((s) => s.hits))
  const best = scored.filter((s) => s.hits === top && top > 0)
  const pick = best.length === 1 ? best : best.filter((s) => s.all)
  return pick.length === 1 ? pick[0].m : null
}

/** Toyota adds a G or W to some codes (NZE144G is the wagon) that the frame number leaves out. */
export function sameChassis(a: string | null, b: string | null): boolean {
  const base = (s: string) => s.toUpperCase().replace(/(\d)[A-Z]$/, '$1')
  return Boolean(a && b) && base(a!) === base(b!)
}

/** One choice per trim. Rows with no known trim are numbered instead. */
export function chooseTrim(rows: { url: string; name: string; trim: string | null }[]): Identified {
  const groups = new Map<string, string[]>()
  rows.forEach((r, i) => {
    const label = `${r.name}${r.trim ? `, ${r.trim}` : trimsMissing(rows) ? ` (version ${i + 1})` : ''}`
    groups.set(label, [...(groups.get(label) ?? []), r.url])
  })
  return {
    kind: 'choose',
    by: 'trim',
    options: [...groups].map(([label, urls]) => ({ label, detail: null, urls: firstMiddleLast(urls) })),
  }
}
// A trim's versions run in order, with different chassis codes (2WD, 4WD) further
// down. Spread the tries out so few pages are needed to meet the right one.
const firstMiddleLast = (urls: string[]) =>
  [...new Set([0, 0.5, 1, 0.25, 0.75].map((f) => urls[Math.round(f * (urls.length - 1))]))]
const trimsMissing = (rows: { trim: string | null }[]) => rows.every((r) => !r.trim)

export function toyotaOptions(mine: VehicleRow[], all: VehicleRow[], year: number | null): Identified {
  if (mine.length === 0) {
    // Chassis code unknown (or not in this list): ask for that first.
    const years = new Map<string, number[]>()
    for (const r of all) {
      const chassis = r.code?.split('-')[0]
      if (chassis) years.set(chassis, [...(years.get(chassis) ?? []), ...(r.year ? [r.year] : [])])
    }
    if (years.size === 0) return { kind: 'none', reason: 'not_found' }
    return {
      kind: 'choose',
      by: 'chassis',
      options: [...years].map(([label, y]) => ({
        label,
        detail: y.length ? `from ${Math.min(...y)}` : null,
        urls: [],
      })),
    }
  }

  // One row per code and update date. Take the update in force in the car's year.
  const byCode = new Map<string, VehicleRow[]>()
  for (const r of mine) byCode.set(r.code!, [...(byCode.get(r.code!) ?? []), r])
  const options = [...byCode].map(([label, rows]) => {
    const sorted = [...rows].sort((a, b) => (a.period ?? '').localeCompare(b.period ?? ''))
    const inForce = year ? sorted.filter((r) => (r.year ?? 0) <= year) : sorted
    const best = inForce.at(-1) ?? sorted[0]
    return { label, detail: best.period ? `version from ${best.period}` : null, urls: [best.url] }
  })
  return { kind: 'choose', by: 'trim', options }
}
