import { NextResponse } from 'next/server'
import { GoogleGenerativeAI } from '@google/generative-ai'
import { getRequestUser, getUserDb } from '@/lib/api-auth'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getServiceClient } from '@/lib/supabase-server'
import { findSeedTwin } from '@/lib/seed-twin'

// Photo or description → part name, what it does, size, and the genuine part
// numbers for the owner's own car. Part numbers only ever come from the car's
// OEM catalog in our database (PartSouq data) — the AI never makes one up.
// Uses no Firecrawl credits: if the catalog has nothing, we say so.

export const maxDuration = 60

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '')
// Google retired gemini-3.5-flash (calls are routed to 3.6). If the main
// model is busy, over its free limit or gone, fall back to the light model
// the plate and odometer scanners already use, so one hiccup doesn't fail.
const MODELS = ['gemini-3.6-flash', 'gemini-3.1-flash-lite']

type GenPart = string | { inlineData: { mimeType: string; data: string } }

async function askGemini(parts: GenPart[], temperature: number): Promise<Record<string, unknown>> {
  let lastErr: unknown = null
  for (const name of MODELS) {
    const model = genAI.getGenerativeModel({
      model: name,
      generationConfig: { responseMimeType: 'application/json', temperature },
    })
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await model.generateContent(parts)
        const raw = parseJson(result.response.text())
        const obj = Array.isArray(raw) ? raw[0] : raw
        if (obj && typeof obj === 'object') return obj as Record<string, unknown>
        lastErr = new Error(`${name}: reply was not JSON`)
        break
      } catch (err) {
        lastErr = err
        const status = (err as { status?: number })?.status
        // Busy or rate-limited: wait a moment and try once more on this model.
        if ((status === 429 || status === 500 || status === 503) && attempt === 0) {
          await new Promise(r => setTimeout(r, 1200))
          continue
        }
        break
      }
    }
    console.error('[identify-part] model failed, trying next', name, lastErr)
  }
  throw lastErr ?? new Error('no model answered')
}

function errCode(err: unknown): string {
  const status = (err as { status?: number })?.status
  return status ? String(status) : 'ai'
}

type Identified = {
  is_car_part: boolean
  part_name: string | null
  also_called: string[]
  what_it_does: string | null
  position_question: string | null
  catalog_keywords: string[]
  measurements_seen: string | null
  typical_size: string | null
  confidence: 'high' | 'medium' | 'low'
  tips: string | null
}

type PartRow = {
  vehicle_id: string
  category_name: string
  part_number: string
  part_name: string
  remarks: string | null
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

function strList(v: unknown, max: number): string[] {
  return Array.isArray(v)
    ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map(x => x.trim()).slice(0, max)
    : []
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''))
  } catch {
    return null
  }
}

export async function POST(request: Request) {
  const user = await getRequestUser(request)
  if (!user) {
    return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 })
  }

  const body = await request.json().catch(() => ({}))
  const image = typeof body.image === 'string' ? body.image : null
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType : null
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 500) : ''
  const vehicleId = typeof body.vehicle_id === 'string' ? body.vehicle_id : null

  if (!image && !description) {
    return NextResponse.json({ error: 'Add a photo or describe the part.' }, { status: 400 })
  }
  if (image && (!mimeType || !mimeType.startsWith('image/'))) {
    return NextResponse.json({ error: 'That file is not a photo.' }, { status: 400 })
  }
  if (image && image.length * 0.75 > 4 * 1024 * 1024) {
    return NextResponse.json({ error: 'Photo is too large. Please use one under 4MB.' }, { status: 400 })
  }

  let db: SupabaseClient | null = null
  try {
    db = getServiceClient()
  } catch (err) {
    console.error('[identify-part] admin client unavailable', err)
  }

  // The owner's car: the one asked for (if it's theirs), else their main car.
  type Car = { id: string; year?: number | string | null; brand?: string | null; name?: string | null; model_code?: string | null; engine?: string | null; frame_number?: string | null }
  const findCar = async (client: SupabaseClient, label: string): Promise<Car | null> => {
    let q = client.from('user_vehicles').select('*').eq('user_id', user.id)
    q = vehicleId ? q.eq('id', vehicleId) : q.order('is_primary', { ascending: false })
    const { data, error } = await q.limit(1).maybeSingle()
    if (error) console.error(`[identify-part] car lookup failed (${label})`, error.message)
    return (data as Car | null) ?? null
  }
  let car = db ? await findCar(db, 'admin') : null
  if (!car) {
    // Read it the way the app's own garage page does, as the signed-in owner.
    // If that works, use the same client for the catalogue lookups below.
    try {
      const userDb = await getUserDb(request)
      car = await findCar(userDb, 'owner')
      if (car) db = userDb
    } catch (err) {
      console.error('[identify-part] owner car lookup failed', err)
    }
  }
  // Last resort: the car the app already showed them on this page. Only used
  // to tell the AI which car it is, never to look up part numbers.
  const sentCar = body.car && typeof body.car === 'object' ? body.car as Record<string, unknown> : null
  const sentLabel = sentCar
    ? [sentCar.year, sentCar.brand, sentCar.name].map(v => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, 40) : '')).filter(Boolean).join(' ')
    : ''

  const carLabel = car
    ? [car.year, car.brand, car.name, car.model_code && `(${car.model_code})`, car.engine && `engine ${car.engine}`]
        .filter(Boolean).join(' ')
    : sentLabel || 'unknown car'

  // Step 1 — what is this part?
  let identified: Identified
  try {
    const prompt = `You are a senior auto parts specialist in Trinidad & Tobago (mostly JDM right-hand-drive imports).
A car owner needs to identify a part. Their car: ${carLabel}.
${description ? `Owner's description: "${description}"` : 'The owner gave no description.'}
${image ? 'A photo of the part (or where it sits on the car) is attached.' : 'No photo was given.'}

Work out which part this is. Do NOT invent or guess OEM part numbers — never return a part number.
Return JSON with exactly these keys:
- is_car_part: false if the photo/description is clearly not a vehicle part
- part_name: the standard name a parts shop would use (e.g. "Front brake pads", "Lower control arm")
- also_called: up to 4 other common names, including Trini/shop slang if any
- what_it_does: one or two plain sentences, no jargon
- position_question: if the part comes in versions (front/rear, left/right, upper/lower, automatic/manual), ONE short question to ask the owner; otherwise null
- catalog_keywords: 3 to 6 single words or short phrases that would appear in a genuine OEM parts catalog name for this part (catalogs use names like "PAD KIT, DISC BRAKE, FR", "FILTER SUB-ASSY, OIL", "ARM SUB-ASSY, FR SUSPENSION LOWER"); use lowercase
- measurements_seen: sizes you can actually read or reliably estimate from the photo (with units), else null
- typical_size: typical dimensions/specs for this part on this car, clearly as a guide, else null
- confidence: "high", "medium" or "low"
- tips: one short sentence on what to check before buying (e.g. compare the old part, count the pins), else null`

    const parts: GenPart[] = []
    if (image && mimeType) parts.push({ inlineData: { mimeType, data: image } })
    parts.push(prompt)

    const raw = await askGemini(parts, 0.2)

    identified = {
      is_car_part: raw.is_car_part !== false,
      part_name: str(raw.part_name),
      also_called: strList(raw.also_called, 4),
      what_it_does: str(raw.what_it_does),
      position_question: str(raw.position_question),
      catalog_keywords: strList(raw.catalog_keywords, 6).map(k => k.toLowerCase()),
      measurements_seen: str(raw.measurements_seen),
      typical_size: str(raw.typical_size),
      confidence: raw.confidence === 'high' || raw.confidence === 'low' ? raw.confidence : 'medium',
      tips: str(raw.tips),
    }
  } catch (err) {
    console.error('[identify-part] identify failed', err)
    // The code at the end (e.g. 429) tells us what went wrong from a screenshot.
    return NextResponse.json(
      { error: `Couldn't identify the part just now. Please try again in a minute. (code ${errCode(err)})` },
      { status: 502 },
    )
  }

  // Only say "add your car" when they truly have none saved. If the app
  // showed them a car but we couldn't read it here, don't send them to add it.
  const noCar = sentCar ? 'none' : 'no_car'

  if (!identified.is_car_part || !identified.part_name) {
    return NextResponse.json({ identified, matches: [], catalog: car ? 'none' : noCar, car: carLabel })
  }

  if (!car || !db) {
    return NextResponse.json({ identified, matches: [], catalog: noCar, car: carLabel })
  }

  // Step 2 — look up genuine part numbers in this car's OEM catalog (own data
  // first, then the donor "twin" of the same model).
  const twin = await findSeedTwin(db, car)
  const ids = [car.id, ...(twin ? [twin.id] : [])]

  const words = [
    ...identified.catalog_keywords,
    ...identified.part_name.toLowerCase().split(/[^a-z0-9]+/),
  ]
    .map(w => w.replace(/[%_,]/g, ' ').trim())
    .filter(w => w.length > 2 && !['front', 'rear', 'left', 'right', 'the', 'and', 'for', 'assy', 'sub'].includes(w))
  const terms = [...new Set(words)].slice(0, 8)

  const lookups = await Promise.all(
    terms.map(t =>
      db
        .from('vehicle_oem_parts')
        .select('vehicle_id, category_name, part_number, part_name, remarks')
        .in('vehicle_id', ids)
        .ilike('part_name', `%${t}%`)
        .neq('part_number', '__empty__')
        .limit(40),
    ),
  )
  const seen = new Set<string>()
  const candidates = lookups
    .flatMap(r => (r.data ?? []) as PartRow[])
    .filter(p => p.part_number && !seen.has(p.part_number) && seen.add(p.part_number))
    .slice(0, 60)

  const source = candidates.some(c => c.vehicle_id === car.id) ? 'your_car' : 'same_model'

  if (candidates.length === 0) {
    return NextResponse.json({ identified, matches: [], catalog: 'none', car: carLabel })
  }

  // Step 3 — let the AI pick which catalog rows are the actual part (not bolts,
  // clips or hardware). It can only point at rows we sent; numbers come from us.
  let picked: { index: number; note: string | null }[] = []
  try {
    const list = candidates
      .map((c, i) => `${i}. ${c.part_name}${c.remarks ? ` — ${c.remarks}` : ''} [${c.category_name}]`)
      .join('\n')
    const prompt = `Car: ${carLabel}. The owner needs: ${identified.part_name}${description ? ` (they said: "${description}")` : ''}.
Below are rows from this car's genuine OEM parts catalog. Pick the rows that ARE that part (the main part, not bolts, clips, seals or hardware unless that is what they need). Include each version (front/rear, left/right) that could be it.
${list}

Return JSON: {"picks":[{"index":<row number>,"note":"<few words on which version, e.g. 'front, left side' or null>"}]} with at most 6 picks, best first. Return {"picks":[]} if none fit.`
    const raw = await askGemini([prompt], 0)
    const arr = Array.isArray(raw.picks) ? raw.picks as unknown[] : []
    picked = arr
      .map(p => (p && typeof p === 'object' ? p as Record<string, unknown> : {}))
      .filter(p => Number.isInteger(p.index) && (p.index as number) >= 0 && (p.index as number) < candidates.length)
      .map(p => ({ index: p.index as number, note: str(p.note) }))
      .slice(0, 6)
  } catch (err) {
    console.error('[identify-part] pick failed', err)
  }

  const used = new Set<number>()
  const matches = picked
    .filter(p => !used.has(p.index) && used.add(p.index))
    .map(p => {
      const c = candidates[p.index]
      return {
        part_number: c.part_number,
        part_name: c.part_name,
        remarks: c.remarks,
        category: c.category_name,
        note: p.note,
      }
    })

  return NextResponse.json({
    identified,
    matches,
    catalog: matches.length ? source : 'none',
    car: carLabel,
  })
}
