"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, useEffect, useRef, Suspense } from "react";
import type { WebResult } from "@/lib/web-inventory";

type Quote = {
  id: string;
  price: number | null;
  response_text: string | null;
  status: string;
  responded_at: string | null;
  suppliers: { name: string | null; store_location: string | null; phone_number: string | null } | null;
};

function fmtTime(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("en-TT", { hour: "numeric", minute: "2-digit" });
}

function ResultsContent() {
  const searchParams = useSearchParams();
  const inquiryId = searchParams.get("id");
  const query = searchParams.get("q") ?? "";

  // Tab state
  const [activeTab, setActiveTab] = useState<"online" | "whatsapp">("online");

  // Web results state
  const [webResults, setWebResults] = useState<WebResult[]>([]);
  const [webLoading, setWebLoading] = useState(true);

  // Blast state
  const [status, setStatus] = useState<"searching" | "contacting" | "found">("searching");
  const [inquiryData, setInquiryData] = useState<any>(null);
  const [responses, setResponses] = useState<Quote[]>([]);
  const [totalContacted, setTotalContacted] = useState(0);
  const pollIdRef = useRef<NodeJS.Timeout | null>(null);

  // Fetch web results on mount
  useEffect(() => {
    if (!query) {
      setWebLoading(false);
      return;
    }
    fetch(`/api/web-search?q=${encodeURIComponent(query)}`)
      .then((r) => r.json())
      .then((json) => setWebResults(json.results ?? []))
      .catch(() => setWebResults([]))
      .finally(() => setWebLoading(false));
  }, [query]);

  // Blast status polling via the owner-checked service route.
  useEffect(() => {
    if (!inquiryId) return;

    let cancelled = false;

    const fetchStatus = async () => {
      try {
        const res = await fetch(`/api/inquiry-status?id=${inquiryId}`);
        if (!res.ok) return;
        const json = await res.json();
        if (cancelled) return;

        if (json.inquiry) {
          setInquiryData(json.inquiry);
          if (json.inquiry.status === "contacting_suppliers") setStatus("contacting");
          if (json.inquiry.status === "completed") setStatus("found");
        }
        if (typeof json.totalContacted === "number") setTotalContacted(json.totalContacted);
        if (json.responses) {
          setResponses(json.responses);
          if (json.responses.length > 0) setStatus("found");
        }
      } catch (err) {
        console.error("[POLL] inquiry-status failed:", err);
      }
    };

    fetchStatus();
    pollIdRef.current = setInterval(fetchStatus, 4000);

    return () => {
      cancelled = true;
      if (pollIdRef.current) clearInterval(pollIdRef.current);
    };
  }, [inquiryId]);

  const partTitle = inquiryData?.part_query?.split(" - ")[0] || query || "Searching…";
  const vehicleSub = inquiryData?.part_query?.split(" - ")[1] ?? null;
  const live = status !== "found" || (inquiryData && inquiryData.status !== "completed");

  // cheapest first, quotes without a price at the end
  const sorted = [...responses].sort((a, b) => {
    if (a.price == null && b.price == null) return 0;
    if (a.price == null) return 1;
    if (b.price == null) return -1;
    return a.price - b.price;
  });
  const best = sorted[0];
  const rest = sorted.slice(1);
  const stillChecking = Math.max(totalContacted - responses.length, 0);

  const firstReply = responses.length
    ? [...responses].sort((a, b) => ((a.responded_at ?? "") < (b.responded_at ?? "") ? -1 : 1))[0]
    : null;

  const headline =
    responses.length === 0
      ? totalContacted > 0
        ? "Request sent. Shops are checking their shelves."
        : "Sending your request to shops…"
      : stillChecking > 0
        ? `${responses.length} ${responses.length !== 1 ? "prices" : "price"} in. More shops are still replying.`
        : `${responses.length} ${responses.length !== 1 ? "prices" : "price"} in.`;

  const Tick = () => (
    <span className="w-6 h-6 rounded-full flex items-center justify-center bg-ok-bg shrink-0" aria-hidden="true">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#1B6B35" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
    </span>
  );

  return (
    <div className="flex flex-col min-h-screen bg-ground relative">
      {/* pinned request context */}
      <header className="pt-safe px-5 pt-3 pb-3 flex items-center gap-3 border-b border-line sticky top-0 bg-ground z-10">
        <Link
          href="/"
          aria-label="Back to search"
          className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 bg-surface border border-line"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#141518" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </Link>
        <div className="flex-1 min-w-0">
          <div className="text-[19px] font-bold truncate text-ink">{partTitle}</div>
          {vehicleSub && (
            <div className="text-[14px] mt-0.5 text-ink-2 truncate">{vehicleSub}</div>
          )}
        </div>
        {live && (
          <span className="text-[14px] font-semibold px-2.5 py-1 rounded-lg shrink-0 flex items-center gap-1.5 bg-ok-bg text-ok">
            <span className="w-2 h-2 rounded-full bg-ok animate-pulse" aria-hidden="true" />
            Live
          </span>
        )}
      </header>

      {/* tabs */}
      <div className="px-5 pt-3 bg-ground" role="tablist">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-sunken">
          <button
            role="tab"
            aria-selected={activeTab === "online"}
            onClick={() => setActiveTab("online")}
            className={`h-11 rounded-lg text-base font-semibold transition-colors flex items-center justify-center gap-2 ${
              activeTab === "online" ? "bg-surface text-ink shadow-sm" : "text-ink-2"
            }`}
          >
            Online
            {!webLoading && webResults.length > 0 && (
              <span className="bg-line text-ink text-[13px] font-bold px-2 py-0.5 rounded-full">{webResults.length}</span>
            )}
          </button>
          <button
            role="tab"
            aria-selected={activeTab === "whatsapp"}
            onClick={() => setActiveTab("whatsapp")}
            className={`h-11 rounded-lg text-base font-semibold transition-colors flex items-center justify-center gap-2 ${
              activeTab === "whatsapp" ? "bg-surface text-ink shadow-sm" : "text-ink-2"
            }`}
          >
            Shop prices
            {responses.length > 0 && (
              <span className="bg-ok-bg text-ok text-[13px] font-bold px-2 py-0.5 rounded-full">{responses.length}</span>
            )}
          </button>
        </div>
      </div>

      <main className="flex-1 px-5 py-5 pb-16">

        {/* ── Online tab ── */}
        {activeTab === "online" && (
          <div>
            {webLoading && (
              <div className="space-y-2" aria-busy="true">
                <p className="text-base font-medium text-ink-2 mb-3">Searching online catalogues…</p>
                <div className="h-24 rounded-2xl bg-sunken animate-pulse" />
                <div className="h-24 rounded-2xl bg-sunken animate-pulse" />
                <div className="h-24 rounded-2xl bg-sunken animate-pulse" />
              </div>
            )}

            {!webLoading && webResults.length === 0 && (
              <div className="py-12 px-6 rounded-2xl bg-surface border border-line text-center">
                <p className="text-[17px] font-semibold text-ink">No online listings found</p>
                <p className="text-base text-ink-2 mt-1">Check Shop prices for replies from local shops.</p>
              </div>
            )}

            {!webLoading && webResults.length > 0 && (
              <div className="space-y-2">
                <p className="text-base font-semibold text-ink-2 mb-2">
                  {webResults.length} {webResults.length !== 1 ? "listings" : "listing"} found online
                </p>
                {webResults.map((result) => (
                  <a
                    key={result.id}
                    href={result.product_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block rounded-2xl bg-surface border border-line p-4 hover:border-ink transition-colors active:scale-[0.99]"
                  >
                    <div className="flex justify-between items-start gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-ink text-[17px] leading-tight">
                          {result.part_name}
                        </p>
                        {result.description && (
                          <p className="text-[15px] text-ink-2 mt-1 line-clamp-2">{result.description}</p>
                        )}
                        <p className="text-[15px] text-ink font-medium mt-2 flex items-center gap-1.5 underline underline-offset-4">
                          {result.site_name}
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                            <polyline points="15 3 21 3 21 9" />
                            <line x1="10" y1="14" x2="21" y2="3" />
                          </svg>
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        {result.price != null ? (
                          <p className="text-[19px] font-bold text-ink tabular-nums">
                            {result.currency} {result.price.toFixed(2)}
                          </p>
                        ) : (
                          <p className="text-[15px] text-ink-2">See site</p>
                        )}
                      </div>
                    </div>
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Shop prices tab ── */}
        {activeTab === "whatsapp" && (
          <div>
            {/* headline state in plain words */}
            <h2 className="font-display text-[26px] font-bold leading-tight text-ink" aria-live="polite">
              {headline}
            </h2>

            {/* timeline: timestamped ticks show the request really went out */}
            <ol className="mt-4 rounded-2xl px-4 py-4 bg-surface border border-line space-y-3">
              <li className="flex items-start gap-3">
                <Tick />
                <span className="flex-1 text-base text-ink">
                  Request sent to <strong>{totalContacted || "the"}</strong> {totalContacted !== 1 ? "shops" : "shop"} on WhatsApp
                </span>
                <span className="text-[14px] shrink-0 text-ink-3 tabular-nums">{fmtTime(inquiryData?.created_at ?? null)}</span>
              </li>
              {firstReply && (
                <li className="flex items-start gap-3">
                  <Tick />
                  <span className="flex-1 text-base text-ink">
                    First price from <strong>{firstReply.suppliers?.name ?? "a shop"}</strong>
                  </span>
                  <span className="text-[14px] shrink-0 text-ink-3 tabular-nums">{fmtTime(firstReply.responded_at)}</span>
                </li>
              )}
              {stillChecking > 0 && (
                <li className="flex items-start gap-3">
                  <span className="w-6 h-6 flex items-center justify-center shrink-0" aria-hidden="true">
                    <span className="w-2.5 h-2.5 rounded-full bg-due animate-pulse" />
                  </span>
                  <span className="flex-1 text-base text-ink-2">
                    {stillChecking} {stillChecking !== 1 ? "shops are" : "shop is"} still checking
                  </span>
                  <span className="text-[14px] shrink-0 text-ink-3">Now</span>
                </li>
              )}
            </ol>

            {/* prices, cheapest first */}
            {responses.length > 0 && (
              <section className="pt-6">
                <div className="flex items-baseline justify-between mb-2.5">
                  <h3 className="text-[17px] font-bold text-ink">Prices ({responses.length})</h3>
                  <span className="text-[14px] text-ink-2">Cheapest first</span>
                </div>

                {/* best price: the one card that stands out */}
                {best && (
                  <article className="rounded-2xl p-4 mb-2 bg-surface border-2 border-ink">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          {best.price != null && (
                            <span className="text-[13px] font-bold px-2 py-0.5 rounded-md bg-accent text-ink">Best price</span>
                          )}
                          <span className="text-[13px] font-semibold px-2 py-0.5 rounded-md bg-ok-bg text-ok">In stock</span>
                        </div>
                        <h4 className="text-[19px] font-bold mt-2 text-ink">
                          {best.suppliers?.name ?? "Supplier"}
                        </h4>
                        <div className="text-[15px] mt-0.5 text-ink-2">
                          {[best.suppliers?.store_location ?? "Trinidad", best.responded_at ? `replied ${fmtTime(best.responded_at)}` : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        {best.price != null ? (
                          <div className="text-[28px] font-bold leading-none text-ink tabular-nums">
                            TT${best.price}
                          </div>
                        ) : (
                          <div className="text-[15px] text-ink-2">Price on pickup</div>
                        )}
                      </div>
                    </div>
                    {best.response_text && (
                      <p className="mt-3 px-3.5 py-2.5 rounded-xl text-base leading-snug bg-sunken text-ink-2">
                        &ldquo;{best.response_text}&rdquo;
                      </p>
                    )}
                    {best.suppliers?.phone_number && (
                      <a
                        href={`tel:${best.suppliers.phone_number}`}
                        className="mt-3 w-full h-14 rounded-xl font-bold text-[17px] flex items-center justify-center gap-2 bg-accent hover:bg-accent-hover text-ink transition-colors active:scale-[0.98]"
                      >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.1 9.9a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" /></svg>
                        Call {best.suppliers.name ?? "the shop"}
                      </a>
                    )}
                  </article>
                )}

                {/* the rest: compact rows */}
                {rest.map((q) => (
                  <article key={q.id} className="rounded-2xl px-4 py-3.5 mb-2 bg-surface border border-line">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="text-[17px] font-semibold truncate text-ink">{q.suppliers?.name ?? "Supplier"}</h4>
                          <span className="text-[13px] font-semibold px-2 py-0.5 rounded-md shrink-0 bg-ok-bg text-ok">In stock</span>
                        </div>
                        <div className="text-[15px] mt-0.5 text-ink-2 truncate">
                          {[q.suppliers?.store_location, q.response_text ? `"${q.response_text}"` : null].filter(Boolean).join(" · ")}
                        </div>
                      </div>
                      <div className="text-[19px] font-bold shrink-0 text-ink tabular-nums">
                        {q.price != null ? `TT$${q.price}` : "No price"}
                      </div>
                    </div>
                    {q.suppliers?.phone_number && (
                      <a
                        href={`tel:${q.suppliers.phone_number}`}
                        className="mt-3 h-11 px-4 rounded-xl inline-flex items-center text-[15px] font-semibold bg-surface border border-line text-ink"
                      >
                        Call {q.suppliers.phone_number}
                      </a>
                    )}
                  </article>
                ))}

                {stillChecking > 0 && (
                  <p className="w-full text-center py-3 text-[15px] text-ink-2">
                    {stillChecking} {stillChecking !== 1 ? "shops haven't" : "shop hasn't"} replied yet. We&apos;ll add them here as they come in.
                  </p>
                )}
              </section>
            )}

            {/* waiting state below the timeline */}
            {responses.length === 0 && (
              <div className="py-12 flex flex-col items-center justify-center text-center">
                <div className="w-10 h-10 border-[3px] border-line border-t-ink rounded-full animate-spin mb-4" aria-hidden="true" />
                <p className="text-[17px] font-semibold text-ink">Waiting for the first price…</p>
                <p className="text-base text-ink-2 mt-1">
                  Shops usually reply within a few minutes during opening hours. You can leave this page; prices also show in your Inbox.
                </p>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

export default function SearchResults() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-ground p-10 text-center text-base text-ink-2">Loading…</div>}>
      <ResultsContent />
    </Suspense>
  );
}
