import { NextRequest, NextResponse } from 'next/server'
import { getRequestUser, openCar } from '@/lib/api-auth'
import { loadParts, readCatalog } from '@/lib/oem-store'
import { SERVICE_PARTS, pickServiceParts } from '@/lib/maintenance-parts'
import { sizesFromName, splitSizeNote } from '@/lib/part-sizes'
import { type OemPart, isDiagramUrl } from '@/lib/partsouq-parse'

export const maxDuration = 60

const forScreen = (p: OemPart) => {
  const { remarks, size } = splitSizeNote(p.remarks)
  const s = sizesFromName(p.part_name)
  return {
    number: p.part_number,
    name: p.part_name,
    remarks,
    size: s ? `ID ${s.id} mm, OD ${s.od} mm, width ${s.width} mm (from the car maker)` : size,
  }
}

/**
 * The parts on one diagram of the person's own car. Free when we have read it
 * before, otherwise 1 credit. Body: { vehicle_id, category_name, service?, refresh? }.
 * With `service` (e.g. "oil-filter") only the rows for that service part come back.
 */
export async function POST(req: NextRequest) {
  const user = await getRequestUser(req)
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const { vehicle_id, category_name, service, refresh, category_url } = await req.json().catch(() => ({}))
  if (typeof category_name !== 'string' || !vehicle_id || !category_name) {
    return NextResponse.json({ error: 'vehicle_id and category_name are required' }, { status: 400 })
  }
  const opened = await openCar(req, user.id, vehicle_id)
  if (!opened) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 })
  const { db } = opened

  try {
    // The address comes from our own saved list. Only a car whose list could not
    // be saved may send it, and then it must be a catalogue diagram page.
    const saved = await readCatalog(db, vehicle_id)
    const category =
      saved.find((c) => c.name === category_name) ??
      (saved.length === 0 && typeof category_url === 'string' && isDiagramUrl(category_url)
        ? { name: category_name, url: category_url }
        : undefined)
    if (!category) {
      return NextResponse.json({ error: 'Load this car first.', stale: true }, { status: 409 })
    }
    const all = await loadParts(db, vehicle_id, category, refresh === true)
    const item = SERVICE_PARTS.find((s) => s.key === service)
    const parts = item ? pickServiceParts(item, all) : all
    return NextResponse.json({ vehicle_id, category_name, partCount: all.length, parts: parts.map(forScreen) })
  } catch (err) {
    console.error('[scrape-category]', err)
    return NextResponse.json({ error: 'This page of the catalogue did not load. Try again.' }, { status: 502 })
  }
}
