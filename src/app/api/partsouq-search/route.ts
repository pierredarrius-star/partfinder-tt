import { identifyByFrame } from '@/lib/partsouq-firecrawl'
import { findSeedTwin } from '@/lib/seed-twin'
import { lookupColorName } from '@/lib/color-codes'
import { loadParts, saveCatalog } from '@/lib/oem-store'
import { SERVICE_PARTS, diagramFor } from '@/lib/maintenance-parts'
import type { OemCategory } from '@/lib/partsouq-parse'
import { createClient } from '@supabase/supabase-js'
import { after, NextRequest, NextResponse } from 'next/server'
import { getRequestUser, ownsVehicle } from '@/lib/api-auth'

const serviceClient = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
)

// Finding the car returns fast; the service parts are read in the background
// (after the response) and saved as far as the time budget allows.
export const maxDuration = 60

export async function POST(req: NextRequest) {
  // Signed-in users only: this route spends Firecrawl credits and writes
  // to the database with the service key.
  const user = await getRequestUser(req)
  if (!user) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  }

  const { vin, frame, vehicle_id } = await req.json()

  // Only the car's owner may refresh its catalog.
  if (vehicle_id && !(await ownsVehicle(user.id, vehicle_id))) {
    return NextResponse.json({ error: 'Vehicle not found' }, { status: 404 })
  }

  // Search by VIN when present, otherwise by frame/chassis number (JDM imports).
  const query = (vin || frame || '').trim()
  if (!query) {
    return NextResponse.json({ error: 'vin or frame required' }, { status: 400 })
  }

  try {
    // One page load gives both the exact car and its full list of diagrams.
    const found = await identifyByFrame(query)
    if (found.kind === 'none') {
      return NextResponse.json({ error: 'no vehicle/catalog found', query }, { status: 404 })
    }
    if (found.kind === 'choose') {
      // Honda frame numbers don't say the trim. The owner picks it on the
      // "Parts and service guide" page; we never pick one for them.
      return NextResponse.json({ query, needsChoice: true, categoryCount: 0, prescrapeQueued: false, categories: [] })
    }
    const { details, categories } = found.page
    if (categories.length === 0) {
      return NextResponse.json({ error: 'catalog page incomplete', query }, { status: 502 })
    }

    if (vehicle_id) {
      const { data: row } = await serviceClient
        .from('user_vehicles')
        .select('id, brand, name, model_code, frame_number, year, color_code, color_name, transmission')
        .eq('id', vehicle_id)
        .single()

      if (row) {
        // Fill in garage fields the owner left empty; never overwrite their input.
        const updates: Record<string, unknown> = {}
        if (!row.model_code && details.chassis) updates.model_code = details.chassis
        if (!row.year && details.year) updates.year = details.year
        if (!row.transmission && details.transmission) updates.transmission = details.transmission
        if (!row.color_code && details.colorCode) updates.color_code = details.colorCode
        if (!row.color_name && details.colorCode) {
          const colorName = lookupColorName(row.brand ?? details.brand, details.colorCode)
          if (colorName) updates.color_name = colorName
        }
        if (Object.keys(updates).length > 0) {
          await serviceClient.from('user_vehicles').update(updates).eq('id', vehicle_id)
          Object.assign(row, updates)
        }
      }

      // The exact car's own diagrams are already paid for, so keep them.
      await saveCatalog(serviceClient, vehicle_id, categories)

      // A seeded car of the same model already answers Earl's common questions:
      // save the credits, and read this car's own pages only when asked for.
      const twin = row ? await findSeedTwin(serviceClient, row) : null
      if (twin) {
        return NextResponse.json({
          query,
          twinned: true,
          twinModel: twin.model_code,
          categoryCount: categories.length,
          prescrapeQueued: false,
          categories: [],
        })
      }

      after(async () => {
        const n = await prescrapeService(vehicle_id, categories)
        console.log(`[partsouq-search] read ${n} service diagrams for ${vehicle_id}`)
      })
    }

    return NextResponse.json({
      query,
      categoryCount: categories.length,
      prescrapeQueued: Boolean(vehicle_id),
      categories,
    })
  } catch (err) {
    console.error('[partsouq-search]', err)
    return NextResponse.json({ error: 'catalog scrape failed' }, { status: 500 })
  }
}

// Read the service parts before the owner asks. Four at a time to stay inside
// maxDuration. A page that fails is skipped and still loads on demand later.
async function prescrapeService(vehicleId: string, categories: OemCategory[]): Promise<number> {
  const wanted = new Map<string, OemCategory>()
  for (const item of SERVICE_PARTS) {
    const diagram = diagramFor(item, categories)
    if (diagram) wanted.set(diagram.name, diagram)
  }
  const todo = [...wanted.values()]
  let done = 0
  for (let i = 0; i < todo.length; i += 4) {
    const results = await Promise.allSettled(
      todo.slice(i, i + 4).map((c) => loadParts(serviceClient, vehicleId, c)),
    )
    for (const r of results) {
      if (r.status === 'fulfilled') done++
      else console.error('[partsouq-search] service diagram', r.reason)
    }
  }
  return done
}
