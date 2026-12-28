/**
 * PartSouq catalogue lookups, fetched through Firecrawl.
 *
 * PartSouq switched off its old API (/api/search/vehicle) and its old page
 * addresses (/catalog/genuine/...) in 2026. This reads the normal web pages.
 * Every page costs 1 Firecrawl credit. The reading itself is done by fixed
 * rules in partsouq-parse.ts: part numbers are copied, never written by AI.
 *
 * Server-only: reads FIRECRAWL_API_KEY. Never import from a client component.
 */
import {
  type OemCategory,
  type OemPart,
  type VehiclePage,
  type VehicleRow,
  isDiagramUrl,
  isVehicleUrl,
  catalogPath,
  matchModel,
  matchModels,
  modelListUrl,
  parseCatalogId,
  parseModelNames,
  parseNextPage,
  parseParts,
  parseVehiclePage,
  parseVehicleRows,
  trimFromUrl,
} from '@/lib/partsouq-parse'
import { getMaintenanceSpec } from '@/lib/maintenance-specs'
import { type Identified, chassisOf, chooseTrim, modelForLabel, sameChassis, splitCarName, toyotaOptions } from '@/lib/partsouq-choose'

export type { OemCategory, OemPart, VehiclePage, Identified }

const FIRECRAWL_ENDPOINT = 'https://api.firecrawl.dev/v2/scrape'
const PARTSOUQ = 'https://partsouq.com'

type Page = { markdown: string; html: string; url: string | null }

async function fetchPage(
  url: string,
  opts: { formats?: string[]; waitFor?: number; onlyMainContent?: boolean } = {},
): Promise<Page> {
  const key = process.env.FIRECRAWL_API_KEY
  if (!key) throw new Error('FIRECRAWL_API_KEY is not set')

  const res = await fetch(FIRECRAWL_ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, formats: ['markdown'], ...opts }),
    signal: AbortSignal.timeout(50_000),
  })
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 300)
    throw new Error(`Firecrawl ${res.status} for ${url}: ${detail}`)
  }
  const body = await res.json()
  if (!body?.success) throw new Error(`Firecrawl success=false for ${url}`)
  const data = body.data ?? {}
  return { markdown: data.markdown ?? '', html: data.html ?? '', url: data.metadata?.url ?? null }
}

// ── Which car is it? ────────────────────────────────────────────────────────

/** Open one exact vehicle page. */
export async function loadVehicle(url: string): Promise<VehiclePage | null> {
  if (!isVehicleUrl(url)) return null
  const page = await fetchPage(url)
  return parseVehiclePage(page.markdown, url)
}

/** A full VIN, or a frame number with its dash and serial, e.g. NZE144-6008051. */
export function isFullFrame(input: string): boolean {
  return /^[A-Z0-9]{2,10}-\d{5,8}$/i.test(input) || /^[A-HJ-NPR-Z0-9]{17}$/i.test(input)
}

/**
 * Look a car up by its VIN or frame number: 1 credit for most cars. Honda frame
 * numbers do not say the trim, so those come back as a short list to pick from.
 */
export async function identifyByFrame(vinOrFrame: string, withTrims = true): Promise<Identified> {
  const q = vinOrFrame.trim().toUpperCase()
  const page = await fetchPage(`${PARTSOUQ}/en/search/all?q=${encodeURIComponent(q)}`)
  const direct = parseVehiclePage(page.markdown, page.url)
  if (direct) return { kind: 'vehicle', page: direct }

  const rows = parseVehicleRows(page.markdown)
  if (rows.length === 0) return { kind: 'none', reason: 'not_found' }
  if (rows.length === 1) {
    const only = await loadVehicle(rows[0].url)
    return only ? { kind: 'vehicle', page: only } : { kind: 'none', reason: 'not_found' }
  }

  // The list only says "VEZEL HYBRID" over and over. The by-name list has the
  // same cars, by the same number, with the trim in the address.
  const brand = catalogPath(rows[0].url)!.split('/')[2]
  const trims = new Map<string, string>()
  if (withTrims) try {
    const { rows: named } = await listByModel(brand, rows[0].name, () => false)
    for (const n of named) {
      const trim = trimFromUrl(n.url, n.name)
      if (n.code && trim) trims.set(n.code, trim)
    }
  } catch (err) {
    console.error('[partsouq] trim names unavailable', err)
  }
  return chooseTrim(rows.map((r) => ({ url: r.url, name: r.name, trim: trims.get(r.code ?? '') ?? null })))
}

// The catalogue id and the model list change a few times a year at most.
const CACHE_MS = 12 * 60 * 60 * 1000
const modelCache = new Map<string, { at: number; id: string; models: string[] }>()

async function brandModels(brand: string): Promise<{ id: string; models: string[] } | null> {
  const hit = modelCache.get(brand)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit
  const wide = { formats: ['html'], onlyMainContent: false }
  const home = await fetchPage(`${PARTSOUQ}/catalogs/${brand}/`, wide)
  const id = parseCatalogId(home.html, brand)
  if (!id) return null
  const region = await fetchPage(
    `${PARTSOUQ}/catalogs/${brand}/select/${brand}/catalog/${id}/models/parameters/market/jp/`,
    { ...wide, waitFor: 8000 },
  )
  const models = parseModelNames(region.html)
  if (models.length === 0) return null
  modelCache.set(brand, { at: Date.now(), id, models })
  return { id, models }
}

const MAX_LIST_PAGES = 5

async function listByModel(
  brand: string,
  typedName: string,
  enough: (rows: VehicleRow[]) => boolean,
): Promise<{ rows: VehicleRow[] }> {
  const known = await brandModels(brand)
  const model = known && matchModel(typedName, known.models)
  if (!known || !model) return { rows: [] }
  const rows: VehicleRow[] = []
  let url: string | null = modelListUrl(brand, known.id, model)
  for (let i = 0; url && i < MAX_LIST_PAGES; i++) {
    const page: Page = await fetchPage(url)
    rows.push(...parseVehicleRows(page.markdown))
    if (enough(rows)) break
    url = parseNextPage(page.markdown)
  }
  return { rows }
}

// The by-name lists have been checked for these two. Nissan's list is in
// Japanese lettering and does not open by name, so Nissans need the frame number.
const BY_NAME_BRANDS = ['toyota', 'honda']

/** No frame number: find the car from its name, and its chassis code and year if known. */
export async function identifyByName(car: {
  brand: string | null
  name: string | null
  modelCode: string | null
  year: number | null
  model?: string | null // picked by the person from the list this sent back
}): Promise<Identified> {
  const brand = (car.brand ?? '').trim().toLowerCase()
  if (!car.name || !BY_NAME_BRANDS.includes(brand)) return { kind: 'none', reason: 'need_frame' }

  const typed = splitCarName(car.name, brand)
  const prefix = chassisOf(car.modelCode) ?? typed.chassis ?? ''

  // "Corolla" alone is eleven different cars. Ask, because each has its own chassis codes.
  const models = matchModels(typed.model, (await brandModels(brand))?.models ?? [])
  const label = (m: string) => m.toLowerCase().replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  const askModel = (): Identified => ({
    kind: 'choose',
    by: 'model',
    options: models.slice(0, 20).map((m) => ({ label: label(m), detail: null, urls: [], model: m })),
  })
  const picked = car.model && models.includes(car.model) ? car.model : null
  const fromCode = picked ? null : modelForLabel(models, getMaintenanceSpec(prefix)?.label)
  if (!picked && !fromCode && models.length > 1) return askModel()
  const model = picked ?? fromCode ?? typed.model

  const mine = (r: VehicleRow) => sameChassis(r.code?.split('-')[0] ?? null, prefix)

  if (brand === 'honda') {
    const { rows } = await listByModel(brand, model, () => false)
    if (rows.length === 0) return { kind: 'none', reason: 'not_found' }
    return chooseTrim(rows.map((r) => ({ url: r.url, name: r.name, trim: trimFromUrl(r.url, r.name) })))
  }

  // Codes run in order, so once we are past ours there is no need to read on.
  const { rows } = await listByModel(brand, model, (seen) =>
    Boolean(prefix) && seen.some(mine) && !mine(seen[seen.length - 1]))
  if (rows.length === 0) return { kind: 'none', reason: 'not_found' }
  // We guessed the model from the code and it is not there: ask instead.
  if (fromCode && models.length > 1 && !rows.some(mine)) return askModel()
  return toyotaOptions(prefix ? rows.filter(mine) : [], rows, car.year)
}

/**
 * Open the first page in the group that really is the car's chassis. Null when
 * none is: a different chassis has different parts, so it is never shown instead.
 */
export async function openOption(urls: string[], chassis: string | null): Promise<VehiclePage | null> {
  for (const url of urls.slice(0, 5)) {
    const page = await loadVehicle(url)
    if (page && (!chassis || sameChassis(page.details.chassis, chassis))) return page
  }
  return null
}

// ── Parts ───────────────────────────────────────────────────────────────────

/**
 * All the diagrams of a car. Returns [] if the car can't be pinned to one entry.
 */
export async function scrapeCatalog(vinOrFrame: string): Promise<OemCategory[]> {
  const found = await identifyByFrame(vinOrFrame)
  return found.kind === 'vehicle' ? found.page.categories : []
}

/**
 * The parts on one diagram page. Throws if the page did not load its table, so
 * callers never store "no parts" for a page that simply failed.
 */
export async function scrapeCategoryParts(categoryUrl: string): Promise<OemPart[]> {
  if (!isDiagramUrl(categoryUrl)) throw new Error(`Not a current PartSouq diagram address: ${categoryUrl}`)
  const page = await fetchPage(categoryUrl, { onlyMainContent: false, waitFor: 6000 })
  const parts = parseParts(page.markdown)
  if (!parts) throw new Error(`No parts table on ${categoryUrl}`)
  return parts
}

export type DecodedVehicle = {
  brand: string | null
  name: string | null
  modelCode: string | null // e.g. "NZE144-AEXNK"
  chassis: string | null // chassis prefix, lowercase, e.g. "nze144"
  year: number | null
  colorCode: string | null // factory paint code, e.g. "040"
  trimColor: string | null // interior color code
  engine: string | null
  body: string | null // e.g. "sedan"
}

/**
 * Decode a VIN or frame number. Returns null on any failure so callers can
 * fall back. When several trims share a frame (Honda), the first one is opened
 * only to read what they have in common: brand, model and chassis.
 */
export async function decodeVehicle(vinOrFrame: string): Promise<DecodedVehicle | null> {
  try {
    const found = await identifyByFrame(vinOrFrame, false)
    if (found.kind === 'vehicle') return found.page.details
    if (found.kind === 'none') return null
    const page = await openOption(found.options[0].urls.slice(0, 1), null)
    if (!page) return null
    return { ...page.details, modelCode: page.details.chassis, engine: null }
  } catch (err) {
    console.error('[partsouq] decode failed', err)
    return null
  }
}
