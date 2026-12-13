'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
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

const CONFIDENCE_LABEL = { high: 'Pretty sure', medium: 'Fairly sure', low: 'Not sure — check this' }

export default function IdentifyPage() {
  const fileRef = useRef<HTMLInputElement>(null)
  const [photo, setPhoto] = useState<{ data: string; mimeType: string; preview: string } | null>(null)
  const [description, setDescription] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [copied, setCopied] = useState<string | null>(null)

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
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        setError('Please sign in again.')
        return
      }
      const res = await fetch('/api/identify-part', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          image: photo?.data,
          mimeType: photo?.mimeType,
          description: description.trim(),
        }),
      })
      const data = await res.json()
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
    <div className="flex flex-col min-h-screen bg-charcoal">
      <header className="pt-safe px-6 pt-6 pb-2 flex items-center gap-3">
        <Link href="/" aria-label="Back" className="w-9 h-9 rounded-lg flex items-center justify-center bg-surface border border-line">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#F5F1EA" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
        </Link>
        <h1 className="font-display text-xl font-bold text-cream">Identify a part</h1>
      </header>

      <main className="flex-1 px-6 pb-16">
        <p className="mt-2 text-[12px] text-muted leading-snug">
          Snap the part (or where it goes), or describe it. We&apos;ll tell you what it&apos;s called and find the genuine part number for your car.
        </p>

        {/* photo */}
        <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPickPhoto} />
        {photo ? (
          <div className="mt-4 relative rounded-xl overflow-hidden border border-line">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.preview} alt="Your part" className="w-full max-h-64 object-cover" />
            <button
              onClick={() => setPhoto(null)}
              className="absolute top-2 right-2 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-charcoal/80 text-cream"
            >
              Remove
            </button>
          </div>
        ) : (
          <button
            onClick={() => fileRef.current?.click()}
            className="mt-4 w-full rounded-xl py-8 flex flex-col items-center gap-2 border border-dashed border-subtle bg-surface active:scale-[0.99]"
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#C9A158" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
              <circle cx="12" cy="13" r="3" />
            </svg>
            <span className="text-[13px] font-semibold text-cream">Take or upload a photo</span>
            <span className="text-[10px] text-muted">Put a coin or tape measure beside it to help with size</span>
          </button>
        )}

        {/* description */}
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          maxLength={500}
          placeholder="Or describe it: “squealing when I brake, front wheels” or “rubber thing under the engine is cracked”"
          className="mt-3 w-full rounded-xl px-4 py-3 text-[13px] bg-surface border border-line text-cream placeholder:text-subtle focus:outline-none focus:ring-2 focus:ring-brass"
        />

        <button
          onClick={identify}
          disabled={loading || (!photo && !description.trim())}
          className="mt-3 w-full rounded-xl py-3 text-[14px] font-semibold bg-brass text-charcoal hover:bg-brass-light disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          {loading && <span className="w-4 h-4 border-2 border-charcoal/30 border-t-charcoal rounded-full animate-spin" />}
          {loading ? 'Working it out…' : 'Identify part'}
        </button>

        {error && <p className="mt-3 text-[12px] text-flag">{error}</p>}

        {/* result */}
        {result && id && (
          <section className="mt-6 rounded-xl p-4 bg-surface border border-brass/30">
            {!id.is_car_part || !id.part_name ? (
              <p className="text-[13px] text-cream">
                That doesn&apos;t look like a car part. Try a closer photo, or add a few words about what&apos;s wrong.
              </p>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-display text-[20px] font-bold leading-tight text-cream">{id.part_name}</h2>
                  <span className={`shrink-0 font-mono text-[9px] tracking-widest uppercase px-1.5 py-0.5 rounded ${id.confidence === 'low' ? 'bg-warm/10 text-warm' : 'bg-live/10 text-live'}`}>
                    {CONFIDENCE_LABEL[id.confidence]}
                  </span>
                </div>
                {id.also_called.length > 0 && (
                  <p className="mt-1 text-[11px] text-muted">Also called: {id.also_called.join(', ')}</p>
                )}
                {id.what_it_does && <p className="mt-3 text-[13px] text-cream leading-snug">{id.what_it_does}</p>}

                {id.position_question && (
                  <p className="mt-3 text-[12px] rounded-lg px-3 py-2 bg-elevated text-warm">{id.position_question}</p>
                )}

                {(id.measurements_seen || id.typical_size) && (
                  <div className="mt-4">
                    <div className="font-mono text-[10px] tracking-widest uppercase text-subtle">Size</div>
                    {id.measurements_seen && <p className="mt-1 text-[12px] text-cream">From your photo: {id.measurements_seen}</p>}
                    {id.typical_size && <p className="mt-1 text-[12px] text-muted">Usual for your car (a guide): {id.typical_size}</p>}
                  </div>
                )}

                <div className="mt-4">
                  <div className="font-mono text-[10px] tracking-widest uppercase text-subtle">Genuine part numbers</div>
                  {result.matches.length > 0 ? (
                    <>
                      <ul className="mt-2 space-y-2">
                        {result.matches.map((m) => (
                          <li key={m.part_number} className="rounded-lg px-3 py-2.5 bg-elevated flex items-center gap-3">
                            <div className="flex-1 min-w-0">
                              <div className="font-mono text-[14px] font-semibold text-brass">{m.part_number}</div>
                              <div className="text-[11px] text-muted truncate">
                                {[m.note, m.part_name.toLowerCase(), m.remarks].filter(Boolean).join(' · ')}
                              </div>
                            </div>
                            <button
                              onClick={() => copy(m.part_number)}
                              className="shrink-0 px-2.5 py-1 rounded-md text-[11px] font-medium border border-line text-cream"
                            >
                              {copied === m.part_number ? 'Copied' : 'Copy'}
                            </button>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-[10px] text-subtle leading-snug">
                        {result.catalog === 'your_car'
                          ? 'From the maker’s catalog for your car.'
                          : 'From the maker’s catalog for the same model — check against your VIN.'}{' '}
                        Double-check with the shop before you buy.
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-[12px] text-muted leading-snug">
                      {result.catalog === 'no_car'
                        ? 'Add your car to get the exact part number.'
                        : 'No number for this part in your car’s catalog yet. Ask Earl, or take the name and old part to the shop.'}
                    </p>
                  )}
                </div>

                {id.tips && <p className="mt-4 text-[11px] text-muted leading-snug">Tip: {id.tips}</p>}

                <div className="mt-5 grid grid-cols-2 gap-2">
                  <Link
                    href={`/?q=${encodeURIComponent(searchText)}`}
                    className="rounded-lg py-2.5 text-center text-[12px] font-semibold bg-brass text-charcoal"
                  >
                    Search for it
                  </Link>
                  {result.catalog === 'no_car' ? (
                    <Link href="/onboarding" className="rounded-lg py-2.5 text-center text-[12px] font-semibold border border-line text-cream">
                      Add my car
                    </Link>
                  ) : (
                    <Link href="/profile" className="rounded-lg py-2.5 text-center text-[12px] font-semibold border border-line text-cream">
                      Ask Earl
                    </Link>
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
