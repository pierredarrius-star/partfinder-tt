'use client'

import Link from 'next/link'
import EarlBubble from '@/components/EarlBubble'
import { useEffect, useRef, useState } from 'react'
import { createBrowserSupabaseClient } from '@/lib/supabase'

type Identified = {
  part_name: string | null
  also_called: string[]
  what_it_does: string | null
  position_question: string | null
  measurements_seen: string | null
  typical_size: string | null
  confidence: 'high' | 'medium' | 'low'
  tips: string | null
  is_car_part: boolean
}

type Match = {
  part_number: string
  part_name: string
  remarks: string | null
  category: string
  note: string | null
}

type Result = {
  identified: Identified
  matches: Match[]
  catalog: 'your_car' | 'same_model' | 'none' | 'no_car'
  car: string
}

// Phone photos are often 5–10MB. Shrink to a 1280px JPEG before sending.
function shrinkPhoto(file: File): Promise<{ data: string; mimeType: string; preview: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, 1280 / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.width * scale)
      canvas.height = Math.round(img.height * scale)
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new Error('no canvas'))
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      const preview = canvas.toDataURL('image/jpeg', 0.85)
      URL.revokeObjectURL(url)
      resolve({ data: preview.split(',')[1], mimeType: 'image/jpeg', preview })
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('bad image'))
    }
    img.src = url
  })
}

const CONFIDENCE_LABEL = { high: 'Pretty sure', medium: 'Fairly sure', low: 'Not sure, check it' }

export default function IdentifyPage() {
  const fileRef = useRef<HTMLInputElement>(null)
  const [photo, setPhoto] = useState<{ data: string; mimeType: string; preview: string } | null>(null)
  const [description, setDescription] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [myCar, setMyCar] = useState<{ id: string; year: number | string | null; brand: string | null; name: string | null } | null>(null)

  // Their saved car, read the same way the home page reads it, so Identify
  // always works for the car they own.
  useEffect(() => {
    createBrowserSupabaseClient()
      .from('user_vehicles')
      .select('id, year, brand, name')
      .order('is_primary', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => setMyCar(data ?? null))
  }, [])

  async function onPickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    try {
      setPhoto(await shrinkPhoto(file))
    } catch {
      setError("Couldn't open that photo. Try another one.")
    }
  }

  async function identify() {
    if (loading || (!photo && !description.trim())) return
    setLoading(true)
    setError(null)
    setResult(null)
    try {
      const supabase = createBrowserSupabaseClient()
      const body = JSON.stringify({
        image: photo?.data,
        mimeType: photo?.mimeType,
        description: description.trim(),
        vehicle_id: myCar?.id,
        car: myCar ? { year: myCar.year, brand: myCar.brand, name: myCar.name } : undefined,
      })
      const send = (token?: string) =>
        fetch('/api/identify-part', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body,
        })

      // A phone that slept can hold an old sign-in token. Send what we have
      // (the sign-in cookie goes too); if the server turns it away, get a
      // fresh token once and try again before asking them to sign in.
      const { data: { session } } = await supabase.auth.getSession()
      let res = await send(session?.access_token)
      if (res.status === 401) {
        const { data: refreshed } = await supabase.auth.refreshSession()
        if (refreshed.session) res = await send(refreshed.session.access_token)
      }
      if (res.status === 401) {
        setError('Your sign-in has run out. Please sign out and sign back in, then try again.')
        return
      }
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error ?? 'Something went wrong. Try again.')
        return
      }
      setResult(data as Result)
    } catch {
      setError('Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(text)
      setTimeout(() => setCopied(null), 1500)
    } catch {}
  }

  const id = result?.identified
  const searchText = id?.part_name
    ? [id.part_name, result?.matches[0]?.part_number].filter(Boolean).join(' ')
    : ''

  return (
    <div className="flex flex-col min-h-screen bg-ground">
      <header className="mast pt-safe px-5 pt-4 pb-4 flex items-center gap-3">
        <Link href="/" aria-label="Back" className="w-11 h-11 rounded-lg flex items-center justify-center border border-mast-line text-mast-ink">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
        </Link>
        <h1 className="font-display text-[26px] font-semibold text-mast-ink">Identify a part</h1>
      </header>

      <main className="flex-1 px-5 pb-16">
        <p className="mt-1 text-base text-ink-2 leading-snug">
          Take a photo of the part (or where it goes), or describe it. We&apos;ll tell you what it&apos;s called and find the genuine part number for your car.
        </p>
        {myCar && (
          <p className="mt-2 text-base font-semibold text-ink">
            For your {[myCar.year, myCar.brand, myCar.name].filter(Boolean).join(' ')}
          </p>
        )}

        {/* photo */}
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPickPhoto} />
        {photo ? (
          <div className="mt-4 relative rounded-xl overflow-hidden border border-line bg-surface">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.preview} alt="Your part" className="w-full max-h-64 object-cover" />
            <button
              onClick={() => setPhoto(null)}
              className="absolute top-3 right-3 h-11 px-4 rounded-lg text-[15px] font-semibold bg-surface text-ink "
            >
              Remove
            </button>
          </div>
        ) : (
          <button
            onClick={() => fileRef.current?.click()}
            className="mt-4 w-full rounded-xl py-8 px-4 flex flex-col items-center gap-2 border-2 border-dashed border-line-strong bg-surface active:scale-[0.99]"
          >
            <span className="w-14 h-14 rounded-xl bg-accent flex items-center justify-center" aria-hidden="true">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#18160F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                <circle cx="12" cy="13" r="3" />
              </svg>
            </span>
            <span className="mt-1 text-[17px] font-semibold text-ink">Take or upload a photo</span>
            <span className="text-[15px] text-ink-2 text-center">Put a coin or tape measure beside it to help with size</span>
          </button>
        )}

        {/* description */}
        <label className="block mt-4">
          <span className="block text-[15px] font-semibold text-ink mb-1.5">Or describe it</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            maxLength={500}
            placeholder="“Squealing when I brake, front wheels” or “rubber thing under the engine is cracked”"
            className="w-full rounded-lg px-4 py-3 text-[17px] bg-surface border border-line-strong text-ink placeholder:text-ink-3 focus:outline-none focus:border-ink focus:ring-4 focus:ring-accent/60"
          />
        </label>

        <button
          onClick={identify}
          disabled={loading || (!photo && !description.trim())}
          className="mt-3 w-full h-14 rounded-lg text-[17px] font-semibold bg-accent text-ink hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          {loading && <span className="w-5 h-5 border-[3px] border-ink/25 border-t-ink rounded-full animate-spin" />}
          {loading ? 'Working it out…' : 'Identify part'}
        </button>

        {error && <p className="mt-3 text-[15px] font-medium text-danger" role="alert">{error}</p>}

        {/* result */}
        {result && id && (
          <section className="mt-6 rounded-xl p-5 bg-surface border border-line">
            {!id.is_car_part || !id.part_name ? (
              <p className="text-[17px] text-ink">
                That doesn&apos;t look like a car part. Try a closer photo, or add a few words about what&apos;s wrong.
              </p>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-display text-[28px] font-semibold leading-tight text-ink">{id.part_name}</h2>
                  <span className={`shrink-0 text-[14px] font-semibold px-2.5 py-1 rounded-lg ${id.confidence === 'low' ? 'bg-due-bg text-due' : 'bg-ok-bg text-ok'}`}>
                    {CONFIDENCE_LABEL[id.confidence]}
                  </span>
                </div>
                {id.also_called.length > 0 && (
                  <p className="mt-1 text-[15px] text-ink-2">Also called: {id.also_called.join(', ')}</p>
                )}
                {id.what_it_does && <p className="mt-3 text-[17px] text-ink leading-relaxed">{id.what_it_does}</p>}

                {id.position_question && (
                  <p className="mt-4 text-base rounded-lg px-4 py-3 bg-due-bg text-due leading-snug">{id.position_question}</p>
                )}

                {(id.measurements_seen || id.typical_size) && (
                  <div className="mt-5">
                    <h3 className="text-base font-semibold text-ink border-t-2 border-ink pt-2">Size</h3>
                    {id.measurements_seen && <p className="mt-1 text-base text-ink">From your photo: {id.measurements_seen}</p>}
                    {id.typical_size && <p className="mt-1 text-base text-ink-2">Usual for your car (a guide): {id.typical_size}</p>}
                  </div>
                )}

                <div className="mt-5">
                  <h3 className="text-base font-semibold text-ink border-t-2 border-ink pt-2">Genuine part numbers</h3>
                  {result.matches.length > 0 ? (
                    <>
                      <ul className="mt-2 space-y-2">
                        {result.matches.map((m, idx) => (
                          <li key={m.part_number} className={`rounded-lg pl-4 pr-2 py-2.5 flex items-center gap-3 ${idx === 0 ? 'border-2 border-ink' : 'border border-line'}`}>
                            <div className="flex-1 min-w-0">
                              <div className="font-mono text-[19px] font-semibold text-ink">{m.part_number}</div>
                              <div className="text-[14px] text-ink-2 truncate">
                                {[m.note, m.part_name.toLowerCase(), m.remarks].filter(Boolean).join(' · ')}
                              </div>
                            </div>
                            <button
                              onClick={() => copy(m.part_number)}
                              className={`shrink-0 h-11 px-4 rounded-lg text-[15px] font-semibold ${idx === 0 ? 'bg-ink text-ground' : 'bg-surface border border-line text-ink'}`}
                            >
                              {copied === m.part_number ? 'Copied' : 'Copy'}
                            </button>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-[14px] text-ink-2 leading-snug">
                        {result.catalog === 'your_car'
                          ? 'From the maker’s catalogue for your car.'
                          : 'From the maker’s catalogue for the same model. Check it against your VIN.'}{' '}
                        Check with the shop before you buy.
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-base text-ink-2 leading-snug">
                      {result.catalog === 'no_car'
                        ? 'Add your car to get the exact part number.'
                        : 'No number for this part in your car’s catalogue yet. Ask Earl, or take the name and the old part to the shop.'}
                    </p>
                  )}
                </div>

                {id.tips && <p className="mt-4 text-base text-ink-2 leading-snug"><span className="font-semibold text-ink">Tip:</span> {id.tips}</p>}

                <div className="mt-6 flex flex-col gap-2.5">
                  <Link
                    href={`/?q=${encodeURIComponent(searchText)}`}
                    className="h-14 rounded-lg flex items-center justify-center text-[17px] font-semibold bg-accent text-ink"
                  >
                    Search for this part
                  </Link>
                  {result.catalog === 'no_car' ? (
                    <Link href="/onboarding" className="h-14 rounded-lg flex items-center justify-center text-[17px] font-semibold bg-surface border border-line text-ink">
                      Add my car
                    </Link>
                  ) : (
                    <div className="mt-2">
                      <EarlBubble
                        line="Not sure this is the right part? Tell me what you see and I'll help."
                        action="Ask Earl"
                        href="/profile?earl=1"
                      />
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        )}
      </main>
    </div>
  )
}
