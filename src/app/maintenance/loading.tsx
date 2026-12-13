// Instant response the moment a navigation lands here — shown while the page's
// code and data are still on the way. Mirrors the Maintenance layout.
export default function Loading() {
  return (
    <div className="min-h-screen bg-ground px-5 pt-6">
      <div className="flex items-center gap-3">
        <div className="h-11 w-11 rounded-xl bg-sunken animate-pulse" />
        <div className="h-7 w-44 rounded-lg bg-sunken animate-pulse" />
      </div>
      <div className="mt-6 h-24 rounded-2xl bg-sunken animate-pulse" />
      <div className="mt-3 h-24 rounded-2xl bg-sunken animate-pulse" />
      <div className="mt-3 h-16 rounded-2xl bg-sunken animate-pulse" />
    </div>
  )
}
