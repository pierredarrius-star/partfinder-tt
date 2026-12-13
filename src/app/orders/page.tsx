'use client'

import Link from 'next/link'
import { useState, useEffect } from 'react'
import { createBrowserSupabaseClient } from '@/lib/supabase'

type Inquiry = {
  id: string
  part_query: string
  status: string
  created_at: string
}

type QuoteAgg = { count: number; best: number | null }

function fmtWhen(iso: string): string {
  const d = new Date(iso)
  const today = new Date()
  if (d.toDateString() === today.toDateString()) {
    return d.toLocaleTimeString('en-TT', { hour: 'numeric', minute: '2-digit' })
  }
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export default function Inbox() {
  const supabase = createBrowserSupabaseClient()

  const [inquiries, setInquiries] = useState<Inquiry[]>([])
  const [quotes, setQuotes] = useState<Record<string, QuoteAgg>>({})
  const [initial, setInitial] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        window.location.href = '/login'
        return
      }

      const source = session.user.user_metadata?.full_name || session.user.email || ''
      if (source) setInitial(source.charAt(0).toUpperCase())

      const { data: rows } = await supabase
        .from('inquiries')
        .select('id, part_query, status, created_at')
        .order('created_at', { ascending: false })
        .limit(50)

      const list = rows ?? []
      setInquiries(list)

      if (list.length > 0) {
        // RLS lets us read responses on our own inquiries
        const { data: resp } = await supabase
          .from('supplier_responses')
          .select('inquiry_id, price, status')
          .in('inquiry_id', list.map(i => i.id))
          .eq('status', 'replied')

        const agg: Record<string, QuoteAgg> = {}
        for (const r of resp ?? []) {
          const a = agg[r.inquiry_id] ?? { count: 0, best: null }
          a.count += 1
          if (r.price != null && (a.best == null || r.price < a.best)) a.best = r.price
          agg[r.inquiry_id] = a
        }
        setQuotes(agg)
      }

      setLoading(false)
    }
    load()
  }, [])

  const liveRows = inquiries.filter(i => i.status !== 'completed')
  const earlierRows = inquiries.filter(i => i.status === 'completed')

  const Row = ({ inquiry, live }: { inquiry: Inquiry; live: boolean }) => {
    const agg = quotes[inquiry.id]
    const partTitle = inquiry.part_query.split(' - ')[0]
    return (
      <Link
        href={`/results?id=${inquiry.id}&q=${encodeURIComponent(partTitle)}`}
        className="w-full flex items-center gap-3 px-4 py-3.5 min-h-[76px] rounded-xl mb-2 bg-surface border border-line active:scale-[0.99] transition-transform"
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[17px] font-semibold truncate text-ink">{partTitle}</span>
            <span className="text-[14px] shrink-0 text-ink-3">{fmtWhen(inquiry.created_at)}</span>
          </div>
          <div className="flex items-center gap-2 mt-1.5">
            {agg && agg.count > 0 ? (
              <>
                <span className="text-[14px] font-semibold px-2.5 py-0.5 rounded-lg bg-ok-bg text-ok">
                  {agg.count} {agg.count !== 1 ? 'prices' : 'price'}
                </span>
                {agg.best != null && (
                  <span className="text-[15px] font-semibold text-ink">Best TT${agg.best}</span>
                )}
              </>
            ) : (
              <span className={`text-[14px] font-semibold px-2.5 py-0.5 rounded-lg flex items-center gap-1.5 ${live ? 'bg-due-bg text-due' : 'bg-sunken text-ink-2'}`}>
                {live && <span className="w-2 h-2 rounded-full bg-due animate-pulse" aria-hidden="true" />}
                {live ? 'Waiting on shops' : 'No prices'}
              </span>
            )}
          </div>
        </div>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#655F51" strokeWidth="2" strokeLinecap="round" className="shrink-0" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
      </Link>
    )
  }

  return (
    <div className="flex flex-col min-h-screen bg-ground">

      {/* header */}
      <header className="mast pt-safe px-5 pt-4 pb-4 flex items-center justify-between">
        <h1 className="font-display text-[30px] font-semibold text-mast-ink">Inbox</h1>
        <Link
          href="/profile"
          aria-label="Your garage and account"
          className="w-11 h-11 rounded-full flex items-center justify-center border border-mast-line text-mast-ink"
        >
          <span className="text-base font-semibold text-mast-ink">{initial || '?'}</span>
        </Link>
      </header>

      <main className="flex-1 px-5 pt-2 pb-28">

        {loading && (
          <div className="space-y-2 pt-2" aria-busy="true">
            <div className="h-[76px] rounded-xl bg-sunken animate-pulse" />
            <div className="h-[76px] rounded-xl bg-sunken animate-pulse" />
            <div className="h-[76px] rounded-xl bg-sunken animate-pulse" />
          </div>
        )}

        {!loading && inquiries.length === 0 && (
          <div className="mt-6 py-12 px-6 rounded-xl bg-surface border border-line flex flex-col items-center text-center">
            <svg className="text-ink-3 mb-4" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            <h2 className="text-[19px] font-semibold text-ink mb-1">Nothing here yet</h2>
            <p className="text-base text-ink-2">
              When you search for a part, your request and the shops&apos; prices show up here.
            </p>
            <Link href="/" className="mt-5 h-12 px-6 rounded-lg flex items-center bg-accent text-ink text-base font-semibold">
              Search for a part
            </Link>
          </div>
        )}

        {liveRows.length > 0 && (
          <section className="pt-2">
            <h2 className="font-display text-[20px] font-semibold text-ink border-t-2 border-ink pt-2 mb-2">Waiting for prices</h2>
            {liveRows.map(i => <Row key={i.id} inquiry={i} live />)}
          </section>
        )}

        {earlierRows.length > 0 && (
          <section className="pt-4">
            <h2 className="font-display text-[20px] font-semibold text-ink border-t-2 border-ink pt-2 mb-2">Earlier</h2>
            {earlierRows.map(i => <Row key={i.id} inquiry={i} live={false} />)}
          </section>
        )}
      </main>
    </div>
  )
}
