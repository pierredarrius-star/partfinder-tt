import { NextRequest, NextResponse } from 'next/server'
import { getRequestUser, ownsVehicle } from '@/lib/api-auth'
import { getServiceClient } from '@/lib/supabase-server'
import { loadParts, readCatalog } from '@/lib/oem-store'
import { SERVICE_PARTS, pickServiceParts } from '@/lib/maintenance-parts'
import { sizesFromName, splitSizeNote } from '@/lib/part-sizes'
import type { OemPart } from '@/lib/partsouq-parse'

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

  const { vehicle_id, category_name, service, refresh } = await req.json().catch(() => ({}))
  if (typeof vehicle_id !== 'string' || typeof category_name !== 'string' || !vehicle_id || !category_name) {
    return NextResponse.json({ error: 'vehicle_id and category_name are required' }, { status: 400 })
  }
  if (!(await ownsVehicle(user.id, vehicle_id))) {
    return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 })
  }

  try {
    const db = getServiceClient()
    // The address comes from our own saved list, never from the request.
    const category = (await readCatalog(db, vehicle_id)).find((c) => c.name === category_name)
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
