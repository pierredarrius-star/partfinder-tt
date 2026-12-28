import { NextRequest, NextResponse } from 'next/server'
import { getRequestUser, openCar } from '@/lib/api-auth'
import { readCatalog } from '@/lib/oem-store'
import { searchPartSizes, sizeNote, splitSizeNote, withSizeNote } from '@/lib/part-sizes'

export const maxDuration = 30

/**
 * OD, ID and length for one part of the person's own car. 2 credits the first
 * time, then remembered. Body: { vehicle_id, part_number }.
 */
export async function POST(req: NextRequest) {
  const user = await getRequestUser(req)
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const { vehicle_id, part_number, part_name } = await req.json().catch(() => ({}))
  if (!vehicle_id || typeof part_number !== 'string' || !/^[A-Z0-9-]{6,20}$/i.test(part_number)) {
    return NextResponse.json({ error: 'vehicle_id and part_number are required' }, { status: 400 })
  }
  const opened = await openCar(req, user.id, vehicle_id)
  if (!opened) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 })
  const { db } = opened

  const { data } = await db
    .from('vehicle_oem_parts')
    .select('part_name, remarks')
    .eq('vehicle_id', vehicle_id)
    .eq('part_number', part_number)
  let rows: { part_name: string | null; remarks: string | null }[] = data ?? []
  // Nothing could be saved for this car: take the name the page is showing.
  if (rows.length === 0 && typeof part_name === 'string' && (await readCatalog(db, vehicle_id)).length === 0) {
    rows = [{ part_name: part_name.slice(0, 120), remarks: null }]
  }
  // Only parts already on this car, so this can't be used as a free search box.
  if (!rows.length) return NextResponse.json({ error: 'Part not found on this car' }, { status: 404 })

  const known = rows.map((r) => splitSizeNote(r.remarks).size).find(Boolean)
  if (known) return NextResponse.json({ size: known })

  try {
    const note = sizeNote(await searchPartSizes(part_number, rows[0].part_name ?? ''))
    // The same part can be listed twice with different notes; keep each row's own.
    for (const remarks of new Set(rows.map((r) => r.remarks as string | null))) {
      const row = db
        .from('vehicle_oem_parts')
        .update({ remarks: withSizeNote(remarks, note) })
        .eq('vehicle_id', vehicle_id)
        .eq('part_number', part_number)
      const { error } = await (remarks === null ? row.is('remarks', null) : row.eq('remarks', remarks))
      if (error) console.error('[part-size] not saved', error.message)
    }
    return NextResponse.json({ size: note })
  } catch (err) {
    console.error('[part-size]', err)
    return NextResponse.json({ error: 'Could not check the size right now. Try again.' }, { status: 502 })
  }
}
