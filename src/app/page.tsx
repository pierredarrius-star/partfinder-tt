"use client";

import Link from "next/link";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase";

type Vehicle = {
  id: string;
  year: number | null;
  brand: string | null;
  name: string | null;
  model_code: string | null;
  engine: string | null;
  vin: string | null;
  frame_number: string | null;
};

function cap(s: string | null | undefined): string {
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Quick picks. Tapping one fills the search box; nothing is sent until they search.
const COMMON_ASKS = [
  "Brake pads",
  "Oil filter",
  "Shock absorbers",
  "Headlamp",
  "Battery",
  "Radiator",
];

export default function Home() {
  const router = useRouter();
  const [partName, setPartName] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  // useRef guard is synchronous — immune to React's batched render timing,
  // which can let a second tap through before isLoading reflects in the DOM.
  const isSubmitting = useRef(false);

  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [vehicleLoading, setVehicleLoading] = useState(true);
  const [initial, setInitial] = useState("");

  // "Search for it" on the Identify page lands here with ?q= filled in.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) setPartName(q.slice(0, 120));
  }, []);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();

    supabase
      .from("user_vehicles")
      .select("id, year, brand, name, model_code, engine, vin, frame_number")
      .order("is_primary", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        setVehicle(data ?? null);
        setVehicleLoading(false);
      });

    supabase.auth.getUser().then(({ data: { user } }) => {
      const source = user?.user_metadata?.full_name || user?.email || "";
      if (source) setInitial(source.charAt(0).toUpperCase());
    });
  }, []);

  const handleSearch = async () => {
    if (!partName || isSubmitting.current) return;
    isSubmitting.current = true;
    setIsLoading(true);
    try {
      const vehicleDetails = vehicle
        ? [vehicle.year, cap(vehicle.brand), cap(vehicle.name)].filter(Boolean).join(" ")
        : "";
      const vin = vehicle?.vin || vehicle?.frame_number || "";

      const response = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partName, vehicleDetails, vin }),
      });

      const data = await response.json();

      if (data.success) {
        router.push(`/results?id=${data.inquiryId}&q=${encodeURIComponent(partName)}`);
      } else {
        alert("Failed to start search: " + data.error);
        setIsLoading(false);
        isSubmitting.current = false;
      }
    } catch (e) {
      console.error(e);
      setIsLoading(false);
      isSubmitting.current = false;
    }
  };

  const carName = vehicle
    ? [cap(vehicle.brand), cap(vehicle.name)].filter(Boolean).join(" ") || "Your car"
    : "";

  return (
    <div className="flex flex-col min-h-screen bg-ground relative">
      {/* header */}
      <header className="mast pt-safe px-5 pt-4 pb-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-lg bg-accent flex items-center justify-center" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#18160F" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="6.5" />
              <path d="m20 20-4-4" />
            </svg>
          </span>
          <h1 className="font-display text-2xl font-semibold text-mast-ink">PartFinder</h1>
        </div>
        <Link
          href="/profile"
          aria-label="Your garage and account"
          className="w-11 h-11 rounded-full flex items-center justify-center border border-mast-line text-mast-ink"
        >
          <span className="text-base font-semibold text-mast-ink">{initial || "?"}</span>
        </Link>
      </header>

      <main className="flex-1 pb-28">
        {/* vehicle context bar: every search is scoped to the saved car */}
        {vehicleLoading && <div className="mx-5 mt-3 h-[72px] rounded-xl bg-sunken animate-pulse" />}

        {!vehicleLoading && vehicle && (
          <Link
            href="/profile"
            className="mx-5 mt-3 flex items-center gap-3 px-4 py-3 min-h-[72px] rounded-xl bg-surface border border-line"
          >
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#18160F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
              <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
              <circle cx="7" cy="17" r="2" />
              <path d="M9 17h6" />
              <circle cx="17" cy="17" r="2" />
            </svg>
            <div className="flex-1 min-w-0">
              <div className="text-[17px] font-semibold truncate text-ink">
                {[vehicle.year, carName].filter(Boolean).join(" ")}
              </div>
              {(vehicle.model_code || vehicle.engine) && (
                <div className="font-mono text-[13px] mt-0.5 text-ink-2 uppercase truncate">
                  {[vehicle.model_code, vehicle.engine].filter(Boolean).join(" · ")}
                </div>
              )}
            </div>
            <span className="text-[15px] font-semibold text-ink underline underline-offset-4 shrink-0">Change</span>
          </Link>
        )}

        {/* no car yet: send them to add one */}
        {!vehicleLoading && !vehicle && (
          <Link
            href="/onboarding"
            className="mx-5 mt-3 flex items-center gap-3 px-4 py-3 min-h-[72px] rounded-xl bg-surface border-2 border-dashed border-line-strong"
          >
            <span className="w-11 h-11 rounded-lg bg-accent flex items-center justify-center shrink-0" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#18160F" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
            </span>
            <div className="flex-1">
              <div className="text-[17px] font-semibold text-ink">Add your car</div>
              <div className="text-[15px] mt-0.5 text-ink-2">Scan the plate under the bonnet so every search fits your car.</div>
            </div>
          </Link>
        )}

        {/* the ask */}
        <section className="px-5 mt-7">
          <h2 className="font-display text-[30px] font-semibold leading-tight text-ink">What part do you need?</h2>
          <p className="mt-1 text-base text-ink-2">
            {vehicle ? `We search for parts that fit your ${cap(vehicle.name) || "car"}.` : "Type the part. Add your car for an exact fit."}
          </p>
          <div className="mt-4 flex items-stretch gap-2">
            <label className="flex-1 min-w-0 flex items-center gap-2 h-14 rounded-lg px-4 bg-surface border-2 border-ink focus-within:ring-4 focus-within:ring-accent/60">
              <span className="sr-only">Part name</span>
              <input
                type="text"
                value={partName}
                onChange={(e) => setPartName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") handleSearch() }}
                placeholder="Brake pads, alternator…"
                enterKeyHint="search"
                className="flex-1 min-w-0 bg-transparent text-[17px] text-ink placeholder:text-ink-3 focus:outline-none"
              />
            </label>
            <button
              onClick={handleSearch}
              disabled={isLoading || !partName}
              aria-label="Search"
              className="w-14 h-14 rounded-lg flex items-center justify-center shrink-0 bg-accent hover:bg-accent-hover transition-colors active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isLoading ? (
                <span className="w-5 h-5 border-[3px] border-ink/25 border-t-ink rounded-full animate-spin" />
              ) : (
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#18160F" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="m20 20-4-4" />
                </svg>
              )}
            </button>
          </div>
          <p className="mt-2.5 text-[15px] leading-snug text-ink-2">
            We ask parts shops that may have it. Their prices show up in your{" "}
            <Link href="/orders" className="font-semibold text-ink underline underline-offset-4">Inbox</Link>.
          </p>
        </section>

        {/* not sure what it's called? */}
        <section className="px-5 mt-5">
          <Link
            href="/identify"
            className="flex items-center gap-3.5 p-4 rounded-xl bg-ink text-ground active:scale-[0.99] transition-transform"
          >
            <span className="w-12 h-12 rounded-lg flex items-center justify-center shrink-0 bg-accent" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#18160F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                <circle cx="12" cy="13" r="3" />
              </svg>
            </span>
            <div className="flex-1 min-w-0">
              <div className="text-[17px] font-semibold">Don&apos;t know what it&apos;s called?</div>
              <div className="text-[15px] mt-0.5 text-mast-ink-2">Take a photo. We&apos;ll name it and find the part number.</div>
            </div>
          </Link>
        </section>

        {/* quick picks */}
        <section className="px-5 mt-7">
          <h3 className="font-display text-[20px] font-semibold text-ink border-t-2 border-ink pt-2 mb-3">{vehicle ? "Popular for your car" : "Popular parts"}</h3>
          <div className="flex flex-wrap gap-2">
            {COMMON_ASKS.map((query) => (
              <button
                key={query}
                onClick={() => setPartName(query)}
                className={`h-11 px-4 rounded-full text-base font-medium border transition-colors active:scale-[0.97] ${
                  partName === query ? "bg-ink text-ground border-ink" : "bg-surface text-ink border-line hover:border-ink"
                }`}
              >
                {query}
              </button>
            ))}
          </div>
        </section>

        {/* Trinidad mark */}
        <div className="mx-5 mt-12 flex items-center gap-3 text-[13px] text-ink-3">
          <span className="flex h-2 w-10 rounded-full overflow-hidden" aria-hidden="true">
            <span className="flex-1 bg-flag" /><span className="w-1 bg-surface" /><span className="flex-1 bg-ink" /><span className="w-1 bg-surface" /><span className="flex-1 bg-flag" />
          </span>
          Made in Trinidad and Tobago
        </div>
      </main>
    </div>
  );
}
