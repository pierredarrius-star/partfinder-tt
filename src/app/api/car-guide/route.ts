import { NextRequest, NextResponse } from 'next/server'
import { getRequestUser } from '@/lib/api-auth'
import { getServiceClient } from '@/lib/supabase-server'
import {
  type Identified, type VehiclePage, identifyByFrame, identifyByName, isFullFrame, openOption,
} from '@/lib/partsouq-firecrawl'
import { chassisOf, splitCarName } from '@/lib/partsouq-choose'
import { isVehicleUrl } from '@/lib/partsouq-parse'
import { readCatalog, saveCatalog } from '@/lib/oem-store'
import { lookupColorName } from '@/lib/color-codes'
import { getMaintenanceSpec } from '@/lib/maintenance-specs'
import { SERVICE_PARTS, diagramFor } from '@/lib/maintenance-parts'
import { ownerManualFor } from '@/lib/owner-manuals'

// Finding a car by name can take several page loads.
export const maxDuration = 60

const CAR_COLUMNS = 'id, brand, name, model_code, frame_number, vin, year, engine, color_code, color_name, transmission'

type Car = {
  id: string
  brand: string | null
  name: string | null
  model_code: string | null
  frame_number: string | null
  vin: string | null
  year: number | null
  engine: string | null
  color_code: string | null
  color_name: string | null
  transmission: string | null
}

async function findCar(userId: string, vehicleId: unknown): Promise<Car | null> {
  if (typeof vehicleId !== 'string' || !vehicleId) return null
  const { data } = await getServiceClient()
    .from('user_vehicles')
    .select(CAR_COLUMNS)
    .eq('id', vehicleId)
    .eq('user_id', userId)
    .maybeSingle()
  return data as Car | null
}

/** Everything the page can show from what is already saved. Costs nothing. */
async function guideFor(car: Car) {
  const categories = await readCatalog(getServiceClient(), car.id)
  const fullName = [car.brand, car.name].filter(Boolean).join(' ')
  const spec =
    getMaintenanceSpec(chassisOf(car.frame_number) ?? car.frame_number) ??
    getMaintenanceSpec(chassisOf(car.model_code) ?? car.model_code) ??
    getMaintenanceSpec(splitCarName(car.name ?? '', car.brand ?? '').chassis) ??
    getMaintenanceSpec(null, fullName)
  return {
    categories: categories.map((c) => c.name),
    service: SERVICE_PARTS.map((s) => ({ key: s.key, label: s.label, diagram: diagramFor(s, categories)?.name ?? null })),
    spec: spec && {
      label: spec.label,
      engine: spec.engine,
      fluids: spec.fluids,
      intervals: spec.intervals ?? [],
      notes: spec.notes ?? [],
    },
    manual: ownerManualFor(car.brand),
  }
}

export async function GET(req: NextRequest) {
  const user = await getRequestUser(req)
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  const car = await findCar(user.id, req.nextUrl.searchParams.get('vehicle_id'))
  if (!car) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 })
  try {
    return NextResponse.json(await guideFor(car))
  } catch (err) {
    console.error('[car-guide] read', err)
    return NextResponse.json({ error: 'Could not load this car.' }, { status: 500 })
  }
}

/**
 * Find the exact car in the catalogue and save its diagrams.
 * Body: { vehicle_id, urls?, chassis?, frame?, model? }. `urls`, `chassis` and `model` come from
 * the person picking from the list this route sent back.
 */
export async function POST(req: NextRequest) {
  const user = await getRequestUser(req)
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const body = await req.json().catch(() => ({}))
  const car = await findCar(user.id, body.vehicle_id)
  if (!car) return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 })

  const typedFrame = typeof body.frame === 'string' ? body.frame.trim().toUpperCase() : ''
  if (typedFrame && !isFullFrame(typedFrame)) {
    return NextResponse.json(
      { error: 'That number does not look complete. It should be like NZE144-6008051, or 17 letters and numbers.' },
      { status: 400 },
    )
  }
  const picked = typeof body.chassis === 'string' && /^[A-Z0-9]{2,10}$/i.test(body.chassis) ? body.chassis : null
  const model = typeof body.model === 'string' ? body.model.slice(0, 60) : null
  const urls: string[] = Array.isArray(body.urls) ? body.urls.filter(isVehicleUrl).slice(0, 5) : []

  try {
    const frame = typedFrame || [car.frame_number, car.vin].find((n) => n && isFullFrame(n)) || null
    const code = picked ?? chassisOf(typedFrame) ?? chassisOf(car.frame_number) ?? chassisOf(car.model_code)
      ?? splitCarName(car.name ?? '', car.brand ?? '').chassis

    let found: Identified
    if (urls.length > 0) {
      const page = await openOption(urls, code)
      found = page ? { kind: 'vehicle', page } : { kind: 'none', reason: code ? 'wrong_chassis' : 'not_found' }
    } else {
      found = frame && !picked && !model ? await identifyByFrame(frame) : { kind: 'none', reason: 'not_found' }
      // A frame number just typed in must match; don't quietly fall back to the name.
      if (found.kind === 'none' && !typedFrame) {
        found = await identifyByName({ brand: car.brand, name: car.name, modelCode: code, year: car.year, model })
      }
      if (found.kind === 'choose' && found.by === 'trim' && found.options.length === 1) {
        const page = await openOption(found.options[0].urls, code)
        if (page) found = { kind: 'vehicle', page }
      }
    }

    if (found.kind !== 'vehicle') return NextResponse.json(found)
    if (found.page.categories.length === 0) {
      return NextResponse.json({ error: 'The catalogue page did not load fully. Try again.' }, { status: 502 })
    }

    const db = getServiceClient()
    await saveCatalog(db, car.id, found.page.categories)
    const updates = blanksToFill(car, found.page, typedFrame, picked)
    if (Object.keys(updates).length > 0) {
      const { error } = await db.from('user_vehicles').update(updates).eq('id', car.id)
      if (error) console.error('[car-guide] garage update', error.message)
    }
    return NextResponse.json({
      kind: 'vehicle',
      details: found.page.details,
      guide: await guideFor({ ...car, ...updates }),
    })
  } catch (err) {
    console.error('[car-guide] identify', err)
    return NextResponse.json({ error: 'The parts catalogue did not answer. Try again in a minute.' }, { status: 502 })
  }
}

/** Only ever fills gaps. What the owner typed in stays as they typed it. */
function blanksToFill(car: Car, page: VehiclePage, typedFrame: string, picked: string | null) {
  const d = page.details
  const updates: Partial<Car> = {}
  const chassis = d.chassis ?? picked?.toLowerCase() ?? null
  if (!car.model_code && chassis) updates.model_code = chassis
  if (!car.year && d.year) updates.year = d.year
  if (!car.transmission && d.transmission) updates.transmission = d.transmission
  if (!car.color_code && d.colorCode) {
    updates.color_code = d.colorCode
    const name = car.color_name ? null : lookupColorName(car.brand ?? d.brand, d.colorCode)
    if (name) updates.color_name = name
  }
  if (typedFrame.includes('-') && !car.frame_number) updates.frame_number = typedFrame
  if (typedFrame && !typedFrame.includes('-') && !car.vin) updates.vin = typedFrame
  return updates
}
