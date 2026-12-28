/**
 * Saving and reading a car's catalogue (diagrams and parts) in the database.
 * One place for what three routes used to do separately. Server-only.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { scrapeCategoryParts } from '@/lib/partsouq-firecrawl'
import { type OemCategory, type OemPart, isDiagramUrl } from '@/lib/partsouq-parse'

/** Marks a diagram we read that truly lists no parts, so it isn't paid for twice. */
export const EMPTY_PART = '__empty__'

/** The car's diagrams. Addresses from the old PartSouq site no longer open, so they are left out. */
export async function readCatalog(db: SupabaseClient, vehicleId: string): Promise<OemCategory[]> {
  const { data, error } = await db
    .from('vehicle_oem_catalog')
    .select('category_name, category_url')
    .eq('vehicle_id', vehicleId)
  if (error) throw new Error(`catalog read: ${error.message}`)
  return (data ?? [])
    .map((r) => ({ name: r.category_name as string, url: r.category_url as string }))
    .filter((c) => isDiagramUrl(c.url))
}

/** Replace the car's diagrams. Parts saved for a different version of the car are dropped with them. */
export async function saveCatalog(db: SupabaseClient, vehicleId: string, categories: OemCategory[]): Promise<void> {
  const before = new Set((await readCatalog(db, vehicleId)).map((c) => c.url))
  if (before.size === categories.length && categories.every((c) => before.has(c.url))) return

  for (const table of ['vehicle_oem_parts', 'vehicle_oem_catalog']) {
    const { error } = await db.from(table).delete().eq('vehicle_id', vehicleId)
    if (error) throw new Error(`${table} clear: ${error.message}`)
  }
  const { error } = await db.from('vehicle_oem_catalog').insert(
    categories.map((c) => ({ vehicle_id: vehicleId, category_name: c.name, category_url: c.url })),
  )
  if (error) throw new Error(`catalog insert: ${error.message}`)
}

export async function readParts(db: SupabaseClient, vehicleId: string, categoryName: string): Promise<OemPart[] | null> {
  const { data, error } = await db
    .from('vehicle_oem_parts')
    .select('part_number, part_name, remarks')
    .eq('vehicle_id', vehicleId)
    .eq('category_name', categoryName)
  if (error) throw new Error(`parts read: ${error.message}`)
  if (!data?.length) return null
  // Two requests can save the same diagram at once: show each row once.
  const seen = new Set<string>()
  return (data as OemPart[]).filter((p) => {
    const key = `${p.part_number}|${p.part_name}|${p.remarks}`
    return p.part_number !== EMPTY_PART && !seen.has(key) && seen.add(key)
  })
}

/** The parts of one diagram: from the database when we have them, otherwise 1 credit to read the page. */
export async function loadParts(
  db: SupabaseClient,
  vehicleId: string,
  category: OemCategory,
  refresh = false,
): Promise<OemPart[]> {
  if (!refresh) {
    const saved = await readParts(db, vehicleId, category.name)
    if (saved) return saved
  }
  const parts = await scrapeCategoryParts(category.url)
  const { error: clearError } = await db
    .from('vehicle_oem_parts')
    .delete()
    .eq('vehicle_id', vehicleId)
    .eq('category_name', category.name)
  const rows = parts.length > 0 ? parts : [{ part_number: EMPTY_PART, part_name: EMPTY_PART, remarks: null }]
  const { error } = clearError
    ? { error: clearError }
    : await db
        .from('vehicle_oem_parts')
        .insert(rows.map((p) => ({ vehicle_id: vehicleId, category_name: category.name, ...p })))
  // The person still gets their answer; it just isn't remembered.
  if (error) console.error('[oem-store] parts not saved', category.name, error.message)
  return parts
}
