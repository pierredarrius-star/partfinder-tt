// Instant response the moment a navigation lands here — shown while the page's
// code and data are still on the way. Mirrors the Garage layout as a skeleton.
export default function Loading() {
  return (
    <div className="min-h-screen bg-ground px-5 pt-6">
      <div className="flex items-center justify-between">
        <div className="h-8 w-32 rounded-lg bg-sunken animate-pulse" />
        <div className="h-11 w-11 rounded-full bg-sunken animate-pulse" />
      </div>
      <div className="mt-6 h-64 rounded-2xl bg-sunken animate-pulse" />
      <div className="mt-3 h-24 rounded-2xl bg-sunken animate-pulse" />
      <div className="mt-3 h-40 rounded-2xl bg-sunken animate-pulse" />
    </div>
  )
}
