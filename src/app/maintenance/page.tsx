'use client'

import Link from 'next/link'
import EarlBubble from '@/components/EarlBubble'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserSupabaseClient } from '@/lib/supabase'
import EditSheet from '@/components/EditSheet'
import OdometerScanButton from '@/components/OdometerScanButton'
import ReminderOptIn from '@/components/ReminderOptIn'
import { type MaintenanceTask, taskStatus, fmtDate } from '@/lib/maintenance'
import { trackedServicesFor, predictService, mileageIsStale } from '@/lib/service-tracker'

type Vehicle = {
  id: string
  brand: string | null
  name: string | null
  model_code: string | null
  frame_number: string | null
  mileage_km: number | null
  mileage_updated_at: string | null
}

const titleCase = (s: string | null) => s ? s.replace(/\b\w/g, c => c.toUpperCase()) : ''

const PILL: Record<string, string> = {
  overdue: 'bg-danger-bg text-danger',
  due: 'bg-due-bg text-due',
}

export default function MaintenancePage() {
  const router = useRouter()
  const supabase = createBrowserSupabaseClient()

  const [vehicle, setVehicle] = useState<Vehicle | null>(null)
  const [tasks, setTasks] = useState<MaintenanceTask[]>([])
  const [userId, setUserId] = useState<string | null>(null)
  const [remindersEnabled, setRemindersEnabled] = useState(true) // assume on until loaded — avoids a flash of the opt-in
  const [loading, setLoading] = useState(true)

  // log-a-task sheet
  const [logOpen, setLogOpen] = useState(false)
  const [taskName, setTaskName] = useState('')
  const [taskDate, setTaskDate] = useState('')
  const [taskDone, setTaskDone] = useState(false)
  const [taskOdometer, setTaskOdometer] = useState('')
  const [saving, setSaving] = useState(false)

  // mark-done sheet (asks for the odometer at completion)
  const [doneTarget, setDoneTarget] = useState<MaintenanceTask | null>(null)
  const [doneOdometer, setDoneOdometer] = useState('')
  const [doneSaving, setDoneSaving] = useState(false)

  // mileage sheet
  const [mileageOpen, setMileageOpen] = useState(false)
  const [mileageSaving, setMileageSaving] = useState(false)
  const [mileagePrefill, setMileagePrefill] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        window.location.href = '/login'
        return
      }
      setUserId(session.user.id)

      // everything in one round trip — tasks ride along with the vehicle
      const [vehicleRes, profileRes] = await Promise.all([
        supabase
          .from('user_vehicles')
          .select('id, brand, name, model_code, frame_number, mileage_km, mileage_updated_at, maintenance_tasks(*)')
          .eq('user_id', session.user.id)
          .order('is_primary', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase.from('user_profiles').select('reminders_enabled').eq('user_id', session.user.id).maybeSingle(),
      ])

      const row = vehicleRes.data as (Vehicle & { maintenance_tasks: MaintenanceTask[] }) | null
      if (!row) {
        router.push('/profile')
        return
      }
      const { maintenance_tasks: taskRows, ...v } = row
      setVehicle(v)
      setTasks(taskRows ?? [])
      setRemindersEnabled(profileRes.data?.reminders_enabled ?? false)
      setLoading(false)
    }
    load()
  }, [])

  // A logged odometer reading is also a mileage sample — keep the car's
  // mileage fresh from it when it's newer/higher than what's stored.
  async function syncVehicleMileage(odoKm: number, asOfDate: string) {
    if (!vehicle) return
    if (vehicle.mileage_km != null && odoKm <= vehicle.mileage_km) return
    const patch = { mileage_km: odoKm, mileage_updated_at: `${asOfDate}T12:00:00Z` }
    const { error } = await supabase.from('user_vehicles').update(patch).eq('id', vehicle.id)
    if (!error) setVehicle(v => v ? { ...v, ...patch } : v)
  }

  async function handleLogTask() {
    if (!taskName.trim() || !vehicle || !userId || saving) return
    setSaving(true)

    const odoKm = taskDone ? parseInt(taskOdometer.replace(/[^\d]/g, ''), 10) || null : null
    const doneDate = taskDone ? (taskDate || new Date().toISOString().slice(0, 10)) : null
    const row = {
      user_id: userId,
      vehicle_id: vehicle.id,
      task: taskName.trim(),
      due_date: taskDone ? null : (taskDate || null),
      done_at: doneDate,
      odometer_km: odoKm,
    }

    const { data, error } = await supabase.from('maintenance_tasks').insert([row]).select().single()
    setSaving(false)

    if (error) {
      alert(error.message)
      return
    }
    if (odoKm && doneDate) await syncVehicleMileage(odoKm, doneDate)
    setTasks(prev => [...prev, data])
    setLogOpen(false)
    setTaskName('')
    setTaskDate('')
    setTaskDone(false)
    setTaskOdometer('')
  }

  async function handleMarkDone() {
    if (!doneTarget || doneSaving) return
    setDoneSaving(true)
    const today = new Date().toISOString().slice(0, 10)
    const odoKm = parseInt(doneOdometer.replace(/[^\d]/g, ''), 10) || null
    const { error } = await supabase
      .from('maintenance_tasks')
      .update({ done_at: today, odometer_km: odoKm })
      .eq('id', doneTarget.id)
    setDoneSaving(false)
    if (error) {
      alert(error.message)
      return
    }
    if (odoKm) await syncVehicleMileage(odoKm, today)
    setTasks(prev => prev.map(x => x.id === doneTarget.id ? { ...x, done_at: today, odometer_km: odoKm } : x))
    setDoneTarget(null)
    setDoneOdometer('')
  }

  async function handleDeleteTask(t: MaintenanceTask) {
    if (!confirm(`Delete "${t.task}"?`)) return
    const { error } = await supabase.from('maintenance_tasks').delete().eq('id', t.id)
    if (error) {
      alert(error.message)
      return
    }
    setTasks(prev => prev.filter(x => x.id !== t.id))
  }

  async function handleMileageSave(value: string) {
    if (!vehicle) return
    setMileageSaving(true)
    const patch = {
      mileage_km: parseInt(value.replace(/[^\d]/g, ''), 10) || 0,
      mileage_updated_at: new Date().toISOString(),
    }
    const { error } = await supabase.from('user_vehicles').update(patch).eq('id', vehicle.id)
    setMileageSaving(false)
    if (error) {
      alert(error.message)
      return
    }
    setVehicle({ ...vehicle, ...patch })
    setMileageOpen(false)
  }

  const pending = tasks
    .filter(t => !t.done_at)
    .sort((a, b) => ((a.due_date ?? '9999') < (b.due_date ?? '9999') ? -1 : 1))
  const history = tasks
    .filter(t => t.done_at)
    .sort((a, b) => (a.done_at! > b.done_at! ? -1 : 1))

  if (loading) return <div className="min-h-screen bg-ground" aria-busy="true" />

  return (
    <div className="flex flex-col min-h-screen bg-ground">

      {/* header: back to Garage + car context */}
      <header className="mast pt-safe px-5 pt-3 pb-3 flex items-center gap-3  sticky top-0  z-10">
        <Link
          href="/profile"
          className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0 border border-mast-line text-mast-ink"
          aria-label="Back to Garage"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m15 18-6-6 6-6"/>
          </svg>
        </Link>
        <div className="flex-1 min-w-0">
          <h1 className="font-display text-[24px] font-semibold leading-tight text-mast-ink">Maintenance</h1>
          <div className="text-[14px] text-mast-ink-2 truncate">
            {[titleCase(vehicle?.brand ?? null), titleCase(vehicle?.name ?? null), vehicle?.model_code?.toUpperCase()].filter(Boolean).join(' · ')}
          </div>
        </div>
      </header>

      <main className="flex-1 px-5 pb-28">

        {/* mileage */}
        <section className="mt-4 flex items-center gap-3 px-4 py-3.5 rounded-xl bg-surface border border-line">
          <div className="flex-1 min-w-0">
            <div className="text-[15px] text-ink-2">Mileage</div>
            <div className="text-[22px] font-semibold text-ink tabular-nums">
              {vehicle?.mileage_km != null ? `${vehicle.mileage_km.toLocaleString()} km` : 'Not added yet'}
            </div>
          </div>
          <OdometerScanButton
            className="w-12 h-12 rounded-lg bg-sunken shrink-0"
            onReading={km => { setMileagePrefill(String(km)); setMileageOpen(true) }}
          />
          <button
            onClick={() => { setMileagePrefill(null); setMileageOpen(true) }}
            className="h-12 px-4 rounded-lg bg-ink text-ground text-base font-semibold shrink-0"
          >
            Update
          </button>
        </section>

        {/* stale-mileage nudge: one quiet row, never a pop-up */}
        {vehicle && mileageIsStale(vehicle.mileage_updated_at) && (
          <button
            onClick={() => setMileageOpen(true)}
            className="w-full mt-2 rounded-xl px-4 py-3 text-left bg-due-bg"
          >
            <span className="text-[15px] text-due leading-snug">
              {vehicle.mileage_updated_at
                ? <>Mileage was last updated {fmtDate(vehicle.mileage_updated_at.slice(0, 10))}. A new reading keeps the dates below accurate.</>
                : <>Add your current mileage. It&apos;s what lets us work out when each service is due.</>}
              {' '}<span className="font-semibold underline underline-offset-4">Update it</span>
            </span>
          </button>
        )}

        {/* log a task: the only input this page needs is what and when */}
        <button
          onClick={() => setLogOpen(true)}
          className="w-full mt-4 h-14 flex items-center justify-center gap-2 rounded-lg font-semibold text-[17px] bg-accent hover:bg-accent-hover text-ink transition-colors active:scale-[0.98]"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14"/><path d="M12 5v14"/>
          </svg>
          Log a service
        </button>
        <p className="mt-1.5 text-center text-[14px] text-ink-3">Just what was done and the date. That&apos;s all we need.</p>

        {/* reminder opt-in: contextual, dismissible forever */}
        <ReminderOptIn remindersEnabled={remindersEnabled} />

        {/* service tracker: predictions from the owner's own records */}
        <section className="pt-6">
          <h2 className="font-display text-[20px] font-semibold text-ink border-t-2 border-ink pt-2 mb-2.5">Coming up</h2>
          {(vehicle ? trackedServicesFor(vehicle) : []).map(svc => {
            const p = vehicle ? predictService(svc, tasks, vehicle) : null
            if (!p) return null
            return (
              <div key={svc.key} className="rounded-xl px-4 py-3.5 mb-2 bg-surface border border-line">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-[17px] font-semibold text-ink">{svc.label}</div>
                  {p.status === 'overdue' && (
                    <span className="text-[14px] font-semibold px-2.5 py-1 rounded-lg bg-danger-bg text-danger shrink-0">Overdue</span>
                  )}
                  {p.status === 'soon' && (
                    <span className="text-[14px] font-semibold px-2.5 py-1 rounded-lg bg-due-bg text-due shrink-0">Due soon</span>
                  )}
                  {p.status === 'ok' && (
                    <span className="text-[14px] font-semibold px-2.5 py-1 rounded-lg bg-ok-bg text-ok shrink-0">On track</span>
                  )}
                </div>

                {p.status === 'unknown' ? (
                  <p className="text-[15px] mt-1 text-ink-2">
                    Not logged yet. Log the last time it was done (with the mileage) and we&apos;ll work out the next date.
                  </p>
                ) : (
                  <>
                    <p className="text-base mt-1 text-ink">
                      Next due around{' '}
                      {p.dueDate && <strong>{fmtDate(p.dueDate)}</strong>}
                      {p.dueKm != null && (
                        <span className="text-ink-2">{p.dueDate ? ' or ' : ''}{p.dueKm.toLocaleString()} km</span>
                      )}
                    </p>
                    <p className="text-[14px] mt-1 text-ink-3 leading-snug">
                      Last done {fmtDate(p.lastDoneDate, true)}
                      {p.lastOdometer != null && ` at ${p.lastOdometer.toLocaleString()} km`}
                      {p.kmPerDay != null
                        ? `. You drive about ${Math.round(p.kmPerDay)} km a day`
                        : p.basis === 'date-only' ? '. Based on dates only; add mileage readings to sharpen this' : ''}
                      {`. Every ${svc.intervalKm.toLocaleString()} km${svc.intervalMonths != null ? ` or ${svc.intervalMonths} months` : ''}`}
                      {svc.verified && ' (maker’s figure for tough driving)'}.
                    </p>
                  </>
                )}
              </div>
            )
          })}
        </section>

        {/* needs attention */}
        <section className="pt-6">
          <h2 className="font-display text-[20px] font-semibold text-ink border-t-2 border-ink pt-2 mb-2.5">Needs attention</h2>

          {pending.length === 0 && (
            <p className="text-base text-ink-2 py-1">Nothing due. Log upcoming work and we&apos;ll remind you.</p>
          )}

          {pending.map(t => {
            const s = taskStatus(t)
            return (
              <div
                key={t.id}
                className={`rounded-xl px-4 py-3.5 mb-2 flex items-center justify-between gap-3 bg-surface border-2 ${s === 'overdue' ? 'border-danger/40' : 'border-due/30'}`}
              >
                <div className="min-w-0">
                  <div className="text-[17px] font-semibold text-ink truncate">{t.task}</div>
                  <div className="mt-1.5">
                    <span className={`text-[14px] font-semibold px-2.5 py-1 rounded-lg ${PILL[s]}`}>
                      {s === 'overdue' ? `Overdue${t.due_date ? `, was due ${fmtDate(t.due_date)}` : ''}` : `Due${t.due_date ? ` ${fmtDate(t.due_date)}` : ''}`}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => { setDoneOdometer(''); setDoneTarget(t) }}
                  className="shrink-0 h-12 px-4 rounded-lg text-base font-semibold bg-ink text-ground active:scale-95 flex items-center gap-1.5"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
                  Done
                </button>
              </div>
            )
          })}

          {/* the bridge back to the app's core: a due task can become a search */}
          {pending.length > 0 && (
            <Link href="/" className="w-full flex items-center justify-between gap-2 rounded-xl px-4 min-h-[56px] mb-2 bg-surface border border-line">
              <span className="text-base font-semibold text-ink">Need parts for these? Search for them</span>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#18160F" strokeWidth="2" strokeLinecap="round" className="shrink-0" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
            </Link>
          )}
        </section>

        {/* history: flat list, newest first */}
        <section className="pt-6">
          <h2 className="font-display text-[20px] font-semibold text-ink border-t-2 border-ink pt-2 mb-2.5">History</h2>

          {history.length === 0 && (
            <p className="text-base text-ink-2 py-1">Nothing logged yet. Start with your last oil change.</p>
          )}

          {history.length > 0 && (
            <div className="rounded-xl overflow-hidden bg-surface border border-line">
              {history.map((t, i) => (
                <div key={t.id} className={`flex items-center justify-between pl-4 pr-1 min-h-[56px] ${i > 0 ? 'border-t border-line' : ''}`}>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1D6233" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
                      <path d="M20 6 9 17l-5-5"/>
                    </svg>
                    <span className="text-base text-ink truncate">{t.task}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 ml-2">
                    <span className="text-[14px] text-ink-2">{fmtDate(t.done_at, true)}</span>
                    <button
                      onClick={() => handleDeleteTask(t)}
                      className="w-11 h-11 flex items-center justify-center rounded-lg text-ink-3 hover:text-danger hover:bg-danger-bg transition-colors"
                      aria-label={`Delete ${t.task}`}
                    >
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                      </svg>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {history.length > 0 && (
            <div className="mt-5">
              <EarlBubble
                line="I read this list too. Ask me “When did I last change my oil?”"
                action="Ask Earl"
                href="/profile?earl=1"
              />
            </div>
          )}
        </section>
      </main>

      {/* log-a-task sheet */}
      {logOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label="Log a service">
          <div className="absolute inset-0 bg-ink/50" onClick={() => { if (!saving) setLogOpen(false) }} />
          <div className="relative w-full max-w-md bg-surface rounded-t-2xl pt-4 pb-8 px-5 shadow-[0_-8px_24px_rgba(24,22,15,0.12)]">
            <div className="w-10 h-1.5 bg-line rounded-full mx-auto mb-5" />
            <h3 className="font-display text-2xl font-semibold text-ink mb-4">Log a service</h3>

            <label className="block">
              <span className="block text-[15px] font-semibold text-ink mb-1.5">What was done</span>
              <input
                type="text"
                value={taskName}
                onChange={e => setTaskName(e.target.value)}
                placeholder="e.g. Oil change, front brake pads"
                autoFocus
                className="w-full rounded-lg px-4 h-14 text-[17px] bg-surface border border-line-strong text-ink placeholder:text-ink-3 focus:outline-none focus:border-ink focus:ring-4 focus:ring-accent/60"
              />
            </label>

            <label className="block mt-4">
              <span className="block text-[15px] font-semibold text-ink mb-1.5">{taskDone ? 'Date done' : 'Due date'}</span>
              <input
                type="date"
                value={taskDate}
                onChange={e => setTaskDate(e.target.value)}
                className="w-full rounded-lg px-4 h-14 text-[17px] bg-surface border border-line-strong text-ink placeholder:text-ink-3 focus:outline-none focus:border-ink focus:ring-4 focus:ring-accent/60"
              />
            </label>

            <button
              onClick={() => setTaskDone(d => !d)}
              role="checkbox"
              aria-checked={taskDone}
              className="flex items-center gap-3 mt-4 min-h-[44px]"
            >
              <span className={`w-6 h-6 rounded-md flex items-center justify-center border-2 transition-colors ${taskDone ? 'bg-ink border-ink' : 'border-line-strong bg-surface'}`}>
                {taskDone && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 6 9 17l-5-5"/>
                  </svg>
                )}
              </span>
              <span className="text-base text-ink">Already done. Save it to history</span>
            </button>

            {taskDone && (
              <label className="block mt-3">
                <span className="block text-[15px] font-semibold text-ink mb-1.5">Mileage at the time (km), optional</span>
                <input
                  type="number"
                  inputMode="numeric"
                  value={taskOdometer}
                  onChange={e => setTaskOdometer(e.target.value)}
                  placeholder="e.g. 87420"
                  className="w-full rounded-lg px-4 h-14 text-[17px] bg-surface border border-line-strong text-ink placeholder:text-ink-3 focus:outline-none focus:border-ink focus:ring-4 focus:ring-accent/60"
                />
                <span className="block mt-1.5 text-[14px] text-ink-3">This is what lets us work out the next due date.</span>
              </label>
            )}

            <div className="flex gap-3 mt-5">
              <button
                onClick={handleLogTask}
                disabled={!taskName.trim() || saving}
                className="flex-1 h-14 rounded-lg font-semibold text-[17px] bg-accent hover:bg-accent-hover text-ink transition-colors active:scale-[0.98] disabled:opacity-40"
              >
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button
                onClick={() => setLogOpen(false)}
                disabled={saving}
                className="px-6 h-14 rounded-lg font-semibold text-[17px] bg-surface border border-line text-ink transition-colors active:scale-[0.98]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* mark-done sheet: captures the mileage at completion */}
      {doneTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={`Mark ${doneTarget.task} done`}>
          <div className="absolute inset-0 bg-ink/50" onClick={() => { if (!doneSaving) setDoneTarget(null) }} />
          <div className="relative w-full max-w-md bg-surface rounded-t-2xl pt-4 pb-8 px-5 shadow-[0_-8px_24px_rgba(24,22,15,0.12)]">
            <div className="w-10 h-1.5 bg-line rounded-full mx-auto mb-5" />
            <h3 className="font-display text-2xl font-semibold text-ink mb-1">Mark &ldquo;{doneTarget.task}&rdquo; done</h3>
            <p className="text-base text-ink-2 mb-4">What&apos;s the mileage now? It helps us work out the next due date.</p>
            <div className="flex items-center gap-2">
              <input
                type="number"
                inputMode="numeric"
                value={doneOdometer}
                onChange={e => setDoneOdometer(e.target.value)}
                placeholder={vehicle?.mileage_km ? `e.g. ${vehicle.mileage_km.toLocaleString()}` : 'e.g. 87420'}
                autoFocus
                aria-label="Mileage in km"
                className="flex-1 min-w-0 rounded-lg px-4 h-14 text-[17px] bg-surface border border-line-strong text-ink placeholder:text-ink-3 focus:outline-none focus:border-ink focus:ring-4 focus:ring-accent/60"
              />
              <OdometerScanButton
                onReading={km => setDoneOdometer(String(km))}
                className="w-14 h-14 rounded-lg bg-sunken shrink-0"
              />
            </div>
            <div className="flex gap-3 mt-4">
              <button
                onClick={handleMarkDone}
                disabled={doneSaving}
                className="flex-1 h-14 rounded-lg font-semibold text-[17px] bg-accent hover:bg-accent-hover text-ink transition-colors active:scale-[0.98] disabled:opacity-60"
              >
                {doneSaving ? 'Saving…' : doneOdometer.trim() ? 'Mark done' : 'Mark done without mileage'}
              </button>
              <button
                onClick={() => setDoneTarget(null)}
                disabled={doneSaving}
                className="px-6 h-14 rounded-lg font-semibold text-[17px] bg-surface border border-line text-ink transition-colors active:scale-[0.98]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* mileage sheet */}
      <EditSheet
        open={mileageOpen}
        title="Current mileage (km)"
        placeholder="e.g. 87420"
        type="number"
        initial={mileagePrefill ?? (vehicle?.mileage_km ? String(vehicle.mileage_km) : '')}
        saving={mileageSaving}
        onClose={() => { setMileageOpen(false); setMileagePrefill(null) }}
        onSave={handleMileageSave}
      />
    </div>
  )
}
