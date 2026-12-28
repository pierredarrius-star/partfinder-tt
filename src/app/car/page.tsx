'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserSupabaseClient } from '@/lib/supabase'

type Vehicle = {
  id: string
  brand: string | null
  name: string | null
  year: number | null
  model_code: string | null
  frame_number: string | null
}
type Details = {
  name: string | null
  brand: string | null
  modelCode: string | null
  trim: string | null
  engine: string | null
  transmission: string | null
  body: string | null
  drive: string | null
  production: string | null
}
type Guide = {
  categories: string[]
  links?: Record<string, string> // only when the server could not save the diagrams
  service: { key: string; label: string; diagram: string | null }[]
  spec: {
    label: string
    engine: string
    fluids: { name: string; spec: string; capacity?: string; warning?: string; confidence?: string }[]
    intervals: string[]
    notes: string[]
  } | null
  manual: { url: string; label: string; language: string; tip: string } | null
}
type Part = { number: string; name: string; remarks: string | null; size: string | null }
type Choice = {
  by: 'trim' | 'chassis' | 'model'
  options: { label: string; detail: string | null; urls: string[]; model?: string }[]
}
type Load = Part[] | 'loading' | 'error'

const titleCase = (s: string | null) => (s ? s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : '')
const heading = 'font-display text-[20px] font-semibold text-ink border-t-2 border-ink pt-2 mb-2.5'
const card = 'rounded-xl px-4 py-3.5 bg-surface border border-line'
const yellow =
  'w-full h-14 rounded-lg font-semibold text-[17px] flex items-center justify-center bg-accent hover:bg-accent-hover text-ink transition-colors active:scale-[0.98] disabled:opacity-60'

const WHY_NOT: Record<string, string> = {
  need_frame: 'For this make we need the frame number (or VIN) to find the exact car. It is on the plate under the bonnet or on your certified copy.',
  not_found: 'We could not find that car. Check the number, or type the frame number again below.',
  wrong_chassis: 'That version does not match your chassis code. Pick another one, or type the full frame number below.',
}

export default function CarGuidePage() {
  const router = useRouter()
  const [supabase] = useState(() => createBrowserSupabaseClient())
  const [vehicle, setVehicle] = useState<Vehicle | null>(null)
  const [guide, setGuide] = useState<Guide | null>(null)
  const [details, setDetails] = useState<Details | null>(null)
  const [choice, setChoice] = useState<Choice | null>(null)
  const [model, setModel] = useState<string>() // picked model, sent again with the chassis code
  const [askFrame, setAskFrame] = useState(false)
  const [frame, setFrame] = useState('')
  const [finding, setFinding] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [service, setService] = useState<Record<string, Load>>({})
  const [diagrams, setDiagrams] = useState<Record<string, Load>>({})
  const [open, setOpen] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [sizes, setSizes] = useState<Record<string, string>>({})
  const links = useRef<Record<string, string>>({})
  const run = useRef(0) // a newer car load cancels the older one's results

  async function call(path: string, body?: unknown) {
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error ?? 'Something went wrong. Try again.')
    return data
  }

  useEffect(() => {
    async function start() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        window.location.href = '/login'
        return
      }
      const { data } = await supabase
        .from('user_vehicles')
        .select('id, brand, name, year, model_code, frame_number')
        .eq('user_id', session.user.id)
        .order('is_primary', { ascending: false })
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle()
      if (!data) {
        router.push('/onboarding')
        return
      }
      const v = data as Vehicle
      setVehicle(v)
      try {
        const saved = localStorage.getItem(`car-details:${v.id}`)
        if (saved) setDetails(JSON.parse(saved))
      } catch { /* private browsing: the page still works without it */ }
      try {
        let g: Guide = await call(`/api/car-guide?vehicle_id=${encodeURIComponent(v.id)}`)
        if (g.categories.length === 0) {
          try {
            g = JSON.parse(localStorage.getItem(`car-guide:${v.id}`) ?? 'null') ?? g
          } catch { /* look it up again */ }
        }
        links.current = g.links ?? {}
        setGuide(g)
        if (g.categories.length > 0) loadService(v.id, g)
      } catch (e) {
        setMessage((e as Error).message)
      }
    }
    start()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function find(extra: { urls?: string[]; chassis?: string; frame?: string; model?: string } = {}) {
    if (!vehicle || finding) return
    setFinding(true)
    setMessage(null)
    try {
      const data = await call('/api/car-guide', { vehicle_id: vehicle.id, ...extra })
      if (data.kind === 'vehicle') {
        setChoice(null)
        setAskFrame(false)
        setDetails(data.details)
        setGuide(data.guide)
        setDiagrams({})
        links.current = data.guide.links ?? {}
        try {
          if (data.guide.links) localStorage.setItem(`car-guide:${vehicle.id}`, JSON.stringify(data.guide))
          else localStorage.removeItem(`car-guide:${vehicle.id}`)
        } catch { /* fine */ }
        try { localStorage.setItem(`car-details:${vehicle.id}`, JSON.stringify(data.details)) } catch { /* fine */ }
        loadService(vehicle.id, data.guide)
      } else if (data.kind === 'choose') {
        setChoice({ by: data.by, options: data.options })
      } else {
        setMessage(WHY_NOT[data.reason] ?? WHY_NOT.not_found)
        setAskFrame(true)
      }
    } catch (e) {
      setMessage((e as Error).message)
    } finally {
      setFinding(false)
    }
  }

  function pick(o: Choice['options'][number]) {
    if (choice?.by === 'model') {
      setModel(o.model)
      find({ model: o.model })
    } else {
      find(choice?.by === 'chassis' ? { chassis: o.label, model } : { urls: o.urls })
    }
  }

  // Three at a time, so the first answers show quickly. Services that share a
  // diagram go one after the other: the second is then free from the database.
  async function loadService(vehicleId: string, g: Guide) {
    const mine = ++run.current
    const todo = g.service.filter((s) => s.diagram)
    setService(Object.fromEntries(todo.map((s) => [s.key, 'loading' as Load])))
    const groups = [...new Set(todo.map((s) => s.diagram!))]
    const worker = async () => {
      for (let d = groups.shift(); d; d = groups.shift()) {
        for (const s of todo.filter((t) => t.diagram === d)) {
          if (run.current !== mine) return
          await loadOne(vehicleId, s.key, d, mine)
        }
      }
    }
    await Promise.all([worker(), worker(), worker()])
  }

  async function loadOne(vehicleId: string, key: string, diagram: string, mine = run.current) {
    setService((m) => ({ ...m, [key]: 'loading' }))
    let result: Load = 'error'
    try {
      result = (await call('/api/scrape-category', { vehicle_id: vehicleId, category_name: diagram, service: key, category_url: links.current[diagram] })).parts
    } catch { /* shown as "try again" on the card */ }
    if (run.current === mine) setService((m) => ({ ...m, [key]: result }))
  }

  async function openDiagram(name: string) {
    if (open === name) {
      setOpen(null)
      return
    }
    setOpen(name)
    if (!vehicle || Array.isArray(diagrams[name]) || diagrams[name] === 'loading') return
    setDiagrams((m) => ({ ...m, [name]: 'loading' }))
    let result: Load = 'error'
    try {
      result = (await call('/api/scrape-category', { vehicle_id: vehicle.id, category_name: name, category_url: links.current[name] })).parts
    } catch { /* shown as "try again" */ }
    setDiagrams((m) => ({ ...m, [name]: result }))
  }

  async function checkSize(number: string, name: string) {
    if (!vehicle) return
    setSizes((m) => ({ ...m, [number]: 'loading' }))
    try {
      const { size } = await call('/api/part-size', { vehicle_id: vehicle.id, part_number: number, part_name: name })
      setSizes((m) => ({ ...m, [number]: size }))
    } catch {
      setSizes((m) => ({ ...m, [number]: 'error' }))
    }
  }

  const shown = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean)
    return (guide?.categories ?? []).filter((c) => words.every((w) => c.toLowerCase().includes(w)))
  }, [guide, search])

  const loaded = (guide?.categories.length ?? 0) > 0
  const carName = vehicle ? [vehicle.year, titleCase(vehicle.brand), titleCase(vehicle.name)].filter(Boolean).join(' ') : ''
  const made = (details?.production ?? '').match(/\d{4}/g)?.map(Number) ?? []
  const yearLooksOff = Boolean(vehicle?.year && made.length > 0 && (vehicle.year < made[0] || (made[1] && vehicle.year > made[1])))
  const facts: [string, string | null][] = details
    ? [
        ['Model code', details.modelCode],
        ['Trim', titleCase(details.trim) || null],
        ['Engine', details.engine],
        ['Gearbox', details.transmission],
        ['Body', titleCase(details.body) || null],
        ['Drive', details.drive],
        ['Made', details.production],
      ]
    : []

  const partRow = (p: Part, i: number) => {
    const size = sizes[p.number] ?? p.size
    return (
      <li key={`${p.number}-${i}`} className="py-3 border-t border-line first:border-t-0 first:pt-1">
        <div className="text-[18px] font-semibold text-ink select-all">{p.number}</div>
        <div className="text-base text-ink-2">{p.name}</div>
        {p.remarks && <div className="mt-0.5 text-[14px] text-ink-3">{p.remarks}</div>}
        {size && size !== 'loading' && size !== 'error' ? (
          <div className="mt-1 text-[15px] text-ink">
            {size === 'not published' ? 'Size: no seller publishes it. Measure the old part.' : size}
          </div>
        ) : (
          <button
            onClick={() => checkSize(p.number, p.name)}
            disabled={size === 'loading'}
            className="mt-1 min-h-[44px] text-[15px] font-semibold text-ink underline underline-offset-4 decoration-2 decoration-accent"
          >
            {size === 'loading' ? 'Checking sellers…' : size === 'error' ? 'Did not load. Try again' : 'Check size (OD, ID)'}
          </button>
        )}
      </li>
    )
  }

  const partList = (state: Load | undefined, retry: () => void, none: string) => {
    if (state === undefined || state === 'loading') return <p className="mt-1 text-base text-ink-3">Loading part numbers…</p>
    if (state === 'error') {
      return (
        <button onClick={retry} className="mt-1 min-h-[44px] text-base font-semibold text-danger underline underline-offset-4">
          Did not load. Try again
        </button>
      )
    }
    if (state.length === 0) return <p className="mt-1 text-base text-ink-3">{none}</p>
    return <ul className="mt-1">{state.map(partRow)}</ul>
  }

  return (
    <div className="flex flex-col min-h-screen bg-ground">
      <header className="mast pt-safe px-5 pt-3 pb-3 flex items-center gap-3 sticky top-0 z-10">
        <Link
          href="/profile"
          className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0 border border-mast-line text-mast-ink"
          aria-label="Back to Garage"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </Link>
        <div className="min-w-0">
          <h1 className="font-display text-[24px] font-semibold leading-tight text-mast-ink">Parts and service</h1>
          {carName && <div className="text-[14px] text-mast-ink-2 truncate">{carName}</div>}
        </div>
      </header>

      <div className="flex-1 px-5 pt-5 pb-28 flex flex-col gap-7">
        {!guide && !message && <p className="text-base text-ink-2">Loading your car…</p>}
        {message && <p role="alert" className="rounded-xl px-4 py-3.5 bg-due-bg text-base text-ink">{message}</p>}

        {guide && (
          <section>
            <h2 className={heading}>Your exact car</h2>
            {loaded && facts.length > 0 && (
              <dl className={card}>
                {facts.filter(([, v]) => v).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 py-1.5 text-base">
                    <dt className="text-ink-2 shrink-0">{k}</dt>
                    <dd className="font-semibold text-ink text-right">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
            {loaded && yearLooksOff && (
              <p className="mt-2 text-[15px] text-ink-2">
                Garage says {vehicle?.year}, but this version was made {details?.production}. If the year is wrong, change it
                in Garage under Edit details.
              </p>
            )}
            {!loaded && !choice && !askFrame && (
              <>
                <p className="mb-3 text-base text-ink-2">
                  We look up the exact model and trim, then list the genuine part numbers for it.
                </p>
                <button onClick={() => find()} disabled={finding} className={yellow}>
                  {finding ? 'Finding your car. Up to a minute…' : 'Find my exact car'}
                </button>
              </>
            )}

            {choice && (
              <div>
                <p className="mb-2.5 text-base text-ink-2">
                  {choice.by === 'model'
                    ? 'Which one is yours? The badge on the back says it.'
                    : choice.by === 'chassis'
                    ? 'Which chassis code is on your plate or certified copy?'
                    : 'More than one version matches. Pick yours. Check the plate under the bonnet, or the badge on the back.'}
                </p>
                <ul className="flex flex-col gap-2">
                  {choice.options.map((o) => (
                    <li key={o.label}>
                      <button
                        onClick={() => pick(o)}
                        disabled={finding}
                        className={`${card} w-full min-h-[52px] text-left text-base font-semibold text-ink disabled:opacity-60`}
                      >
                        {o.label}
                        {o.detail && <span className="block text-[14px] font-normal text-ink-3">{o.detail}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
                {finding && <p className="mt-2.5 text-base text-ink-2">Opening it…</p>}
              </div>
            )}

            {!loaded && !choice && !askFrame && vehicle && !vehicle.frame_number && (
              <p className="mt-5 text-base text-ink-2">Or type the frame number. It finds the exact version in one step.</p>
            )}

            {(askFrame || choice || (!loaded && !vehicle?.frame_number)) && (
              <form
                className="mt-4"
                onSubmit={(e) => { e.preventDefault(); find({ frame: frame.trim() }) }}
              >
                <label htmlFor="frame" className="block text-base font-semibold text-ink mb-1.5">
                  Full frame number or VIN
                </label>
                <input
                  id="frame"
                  value={frame}
                  onChange={(e) => setFrame(e.target.value.toUpperCase())}
                  placeholder="NZE144-6008051"
                  autoCapitalize="characters"
                  autoComplete="off"
                  className="w-full h-14 rounded-lg px-4 text-[17px] bg-surface border border-line text-ink mb-2.5"
                />
                <button type="submit" disabled={finding || frame.trim().length < 8} className={yellow}>
                  {finding ? 'Finding your car…' : 'Find it'}
                </button>
              </form>
            )}

            {loaded && !choice && !askFrame && (
              <button
                onClick={() => { setDetails(null); setAskFrame(true); find() }}
                disabled={finding}
                className="mt-1 min-h-[44px] text-[15px] font-semibold text-ink underline underline-offset-4"
              >
                {finding ? 'Checking…' : 'Not the right version? Look it up again'}
              </button>
            )}
          </section>
        )}

        {guide && (
          <section>
            <h2 className={heading}>Service list</h2>
            {guide.spec ? (
              <div className="flex flex-col gap-2.5">
                <p className="text-[15px] text-ink-2">Checked for the {guide.spec.label}, engine {guide.spec.engine}. If your year or engine is different, confirm
                  with your mechanic.</p>
                {guide.spec.intervals.length > 0 && (
                  <div className={card}>
                    <h3 className="text-[17px] font-semibold text-ink mb-1">When to change what</h3>
                    <ul className="list-disc pl-5 text-base text-ink-2 flex flex-col gap-1.5">
                      {guide.spec.intervals.map((i) => <li key={i}>{i}</li>)}
                    </ul>
                  </div>
                )}
                <div className={card}>
                  <h3 className="text-[17px] font-semibold text-ink mb-1">Oils and fluids</h3>
                  {guide.spec.fluids.map((f) => (
                    <div key={f.name} className="py-2 border-t border-line first-of-type:border-t-0">
                      <div className="text-base font-semibold text-ink">{f.name}</div>
                      <div className="text-base text-ink-2">
                        {f.spec}{f.capacity ? `. ${f.capacity}` : ''}
                        {f.confidence === 'unverified' ? ' (amount not confirmed yet, check with your mechanic)' : ''}
                      </div>
                      {f.warning && <div className="text-[15px] font-medium text-danger">{f.warning}</div>}
                    </div>
                  ))}
                </div>
                {guide.spec.notes.map((n) => <p key={n} className="text-[15px] text-ink-3">{n}</p>)}
              </div>
            ) : (
              <p className="text-base text-ink-2">
                We have not checked the maker&apos;s service times for this model yet. Use the owner&apos;s manual below.
              </p>
            )}
          </section>
        )}

        {guide && loaded && vehicle && (
          <section>
            <h2 className={heading}>Service parts</h2>
            <p className="mb-2.5 text-[15px] text-ink-2">
              Genuine part numbers from the catalogue. If a part shows more than one number, match the &quot;Made&quot; dates
              or ask the shop to check both.
            </p>
            <div className="flex flex-col gap-2.5">
              {guide.service.map((s) => (
                <div key={s.key} className={card}>
                  <h3 className="text-[17px] font-semibold text-ink">{s.label}</h3>
                  {s.diagram
                    ? partList(
                        service[s.key],
                        () => loadOne(vehicle.id, s.key, s.diagram!),
                        'The catalogue does not list this one for your car. Try the full list below.',
                      )
                    : <p className="mt-1 text-base text-ink-3">Not in the catalogue for this car.</p>}
                </div>
              ))}
            </div>
          </section>
        )}

        {guide && loaded && (
          <section>
            <h2 className={heading}>Every part on this car</h2>
            <label htmlFor="search" className="block text-base text-ink-2 mb-1.5">
              {guide.categories.length} groups. Type one, like radiator or door, then tap it.
            </label>
            <input
              id="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-14 rounded-lg px-4 text-[17px] bg-surface border border-line text-ink mb-2.5"
            />
            <ul className="flex flex-col gap-2">
              {(search ? shown : shown.slice(0, 12)).map((name) => (
                <li key={name} className={card}>
                  <button
                    onClick={() => openDiagram(name)}
                    aria-expanded={open === name}
                    className="w-full min-h-[44px] text-left text-base font-semibold text-ink"
                  >
                    {name === name.toUpperCase() ? titleCase(name) : name}
                  </button>
                  {open === name && partList(
                    diagrams[name],
                    () => { setOpen(null); setTimeout(() => openDiagram(name)) },
                    'No separate parts listed here.',
                  )}
                </li>
              ))}
            </ul>
            {shown.length === 0 && <p className="text-base text-ink-3">Nothing by that name. Try a shorter word.</p>}
            {!search && shown.length > 12 && (
              <p className="mt-2 text-[15px] text-ink-3">Showing 12 of {shown.length}. Type above to find the rest.</p>
            )}
          </section>
        )}

        {guide && (
          <section>
            <h2 className={heading}>Owner&apos;s manual</h2>
            {guide.manual ? (
              <div className={card}>
                <p className="mb-3 text-base text-ink-2">
                  Free from the car maker, in {guide.manual.language}. {guide.manual.tip} The service list above is the
                  part most owners need, in English.
                </p>
                <a href={guide.manual.url} target="_blank" rel="noopener noreferrer" className={yellow}>
                  Open {guide.manual.label}
                </a>
              </div>
            ) : (
              <p className="text-base text-ink-2">We have not found a free manual from this maker yet.</p>
            )}
          </section>
        )}

        {loaded && (
          <p className="text-[14px] text-ink-3">
            Part numbers read from PartSouq&apos;s genuine parts catalogue. Sizes come from sellers&apos; pages, so check
            them against the old part before you pay.
          </p>
        )}
      </div>
    </div>
  )
}
