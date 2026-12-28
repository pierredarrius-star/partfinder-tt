'use client'

import Link from 'next/link'
import { useState, useEffect, useRef } from 'react'
import EarlBubble, { BubbleTail } from '@/components/EarlBubble'
import { useRouter } from 'next/navigation'
import { createBrowserSupabaseClient } from '@/lib/supabase'
import EditSheet from '@/components/EditSheet'
import OdometerScanButton from '@/components/OdometerScanButton'
import { type MaintenanceTask, taskStatus, fmtDate } from '@/lib/maintenance'
import { mileageIsStale } from '@/lib/service-tracker'
import { enablePushReminders, needsInstallFirst } from '@/lib/push'

type UserProfile = {
  full_name: string | null
  whatsapp_number: string | null
  reminders_enabled: boolean
}

type Vehicle = {
  id: string
  year: number
  vin: string | null
  brand: string
  name: string
  model_code: string | null
  body: string | null
  engine: string | null
  color_code: string | null
  color_name: string | null
  nickname: string | null
  frame_number: string | null
  manual_url: string | null
  is_primary: boolean
  created_at: string
  transmission: string | null
  wheels_tyres: string | null
  mileage_km: number | null
  mileage_updated_at: string | null
}

type ChatMessage = {
  role: 'user' | 'assistant'
  content: string
}

type EditTarget =
  | 'transmission' | 'wheels_tyres' | 'mileage'
  | 'full_name' | 'whatsapp_number'
  | 'year' | 'brand' | 'name' | 'model_code' | 'body' | 'engine'
  | 'color_code' | 'color_name' | 'vin' | 'frame_number' | 'nickname'
  | null

// DB storage conventions (see CLAUDE.md): lowercase for names/codes, uppercase for VIN/engine.
const VEHICLE_FIELD_NORMALIZE: Partial<Record<Exclude<EditTarget, null>, (v: string) => string | number>> = {
  year: v => parseInt(v.replace(/[^\d]/g, ''), 10) || 0,
  brand: v => v.toLowerCase(),
  name: v => v.toLowerCase(),
  model_code: v => v.toLowerCase(),
  body: v => v.toLowerCase(),
  color_name: v => v.toLowerCase(),
  nickname: v => v.toLowerCase(),
  engine: v => v.toUpperCase(),
  vin: v => v.toUpperCase(),
  frame_number: v => v.toUpperCase(),
}

const titleCase = (s: string | null) => s ? s.replace(/\b\w/g, c => c.toUpperCase()) : s

const XIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
  </svg>
)

const SendIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>
  </svg>
)

const EarlAvatar = ({ size = 'md' }: { size?: 'sm' | 'md' }) => (
  <div
    className={`${size === 'sm' ? 'w-9 h-9 text-base' : 'w-11 h-11 text-lg'} rounded-full flex items-center justify-center bg-ink text-accent font-display font-semibold shrink-0`}
    aria-hidden="true"
  >
    E
  </div>
)

const PILL: Record<string, string> = {
  overdue: 'bg-danger-bg text-danger',
  due: 'bg-due-bg text-due',
  done: 'bg-ok-bg text-ok',
}

const PlateCell = ({ label, value, onClick, missing, mono = true }: {
  label: string; value: string; onClick?: () => void; missing?: boolean; mono?: boolean; wide?: boolean
}) => (
  // A spec row, set like the specs box in a car review: label, dotted leader, value.
  <button
    onClick={onClick}
    className="w-full flex items-baseline gap-2 py-3 min-h-[48px] text-left active:bg-sunken transition-colors"
  >
    <span className="text-[15px] text-ink-2 shrink-0">{label}</span>
    <span className="leader" aria-hidden="true" />
    <span className={`${mono && !missing ? 'font-mono' : ''} text-base font-semibold truncate min-w-0 text-right ${missing ? 'text-accent-ink underline underline-offset-4' : 'text-ink'}`}>
      {value}
    </span>
  </button>
)


export default function Garage() {
  const router = useRouter()
  const supabase = createBrowserSupabaseClient()

  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [vehicles, setVehicles] = useState<Vehicle[]>([])
  const [tasks, setTasks] = useState<MaintenanceTask[]>([])
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [userId, setUserId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const [reminderBusy, setReminderBusy] = useState(false)
  const [accessToken, setAccessToken] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  // single-field edit sheet (car details + profile fields)
  const [editTarget, setEditTarget] = useState<EditTarget>(null)
  const [editSaving, setEditSaving] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [mileagePrefill, setMileagePrefill] = useState<string | null>(null)

  // Earl chat state
  const [chatOpen, setChatOpen] = useState(false)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [chatInput, setChatInput] = useState('')
  const [chatLoading, setChatLoading] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    async function load() {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        window.location.href = '/login'
        return
      }

      setUserEmail(session.user.email ?? null)
      setUserId(session.user.id)
      setAccessToken(session.access_token)

      const [profileRes, vehiclesRes] = await Promise.all([
        supabase
          .from('user_profiles')
          .select('full_name, whatsapp_number, reminders_enabled')
          .eq('user_id', session.user.id)
          .single(),
        // tasks ride along with the vehicles — one network wait instead of two
        supabase
          .from('user_vehicles')
          .select('*, maintenance_tasks(*)')
          .eq('user_id', session.user.id)
          .order('is_primary', { ascending: false })
          .order('created_at', { ascending: true }),
      ])

      if (!profileRes.data) {
        router.push('/onboarding')
        return
      }

      setProfile(profileRes.data)
      const list = (vehiclesRes.data ?? []) as (Vehicle & { maintenance_tasks: MaintenanceTask[] })[]
      setVehicles(list.map(({ maintenance_tasks: _tasks, ...v }) => v))
      setTasks(list[0]?.maintenance_tasks ?? [])

      setLoading(false)
    }

    load()
  }, [])

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    if (menuOpen) document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [menuOpen])

  // Auto-scroll chat to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages, chatLoading])

  // Focus input when chat opens
  useEffect(() => {
    if (chatOpen) setTimeout(() => inputRef.current?.focus(), 300)
  }, [chatOpen])

  // Other screens link here with ?earl=1 to open Earl's chat straight away.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('earl') === '1') setChatOpen(true)
  }, [])

  const handleSignOut = async () => {
    await supabase.auth.signOut()
    window.location.href = '/login'
  }

  // Reminders on/off (avatar menu). Push is the only channel (no WhatsApp
  // fallback — user decision), so ON only sticks when notifications actually
  // work on this device; otherwise we say why and leave it off. The in-app
  // DUE / OVERDUE pills keep tracking either way.
  const handleToggleReminders = async () => {
    if (!profile || !userId || reminderBusy) return
    setReminderBusy(true)
    if (profile.reminders_enabled) {
      await supabase.from('user_profiles').update({ reminders_enabled: false }).eq('user_id', userId)
      setProfile({ ...profile, reminders_enabled: false })
    } else {
      const result = await enablePushReminders(supabase) // sets the flag itself on success
      if (result === 'enabled') {
        setProfile({ ...profile, reminders_enabled: true })
      } else {
        alert(
          needsInstallFirst()
            ? 'iPhones only allow notifications for installed apps — in Safari tap Share → Add to Home Screen, then turn reminders on from the installed app.'
            : result === 'denied'
              ? 'Notifications are blocked for this site in your browser settings. The DUE / OVERDUE pills still keep track for you.'
              : result === 'unsupported'
                ? "This browser can't do notifications. The DUE / OVERDUE pills still keep track for you."
                : "Couldn't turn notifications on — try again."
        )
      }
    }
    setReminderBusy(false)
  }

  const handleRemove = async (v: Vehicle) => {
    if (!confirm(`Remove this ${v.year} ${titleCase(v.brand)} ${titleCase(v.name)}? This cannot be undone.`)) return

    const { error } = await supabase.from('user_vehicles').delete().eq('id', v.id)
    if (error) {
      alert(error.message)
      return
    }
    setVehicles(vehicles.filter(x => x.id !== v.id))
    setTasks([])
  }

  const handleCopyFrame = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {}
  }

  const openCatalog = async (v: Vehicle, site: 'partsouq' | 'amayama') => {
    const idText = v.vin || v.frame_number
    if (idText) { try { await navigator.clipboard.writeText(idText) } catch {} }
    const url = site === 'partsouq'
      ? 'https://partsouq.com/en/search/vin'
      : `https://www.amayama.com/en${v.vin ? `/search/?q=${encodeURIComponent(v.vin)}` : ''}`
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const handleEditSave = async (value: string) => {
    if (!editTarget) return

    // profile fields save to user_profiles; the rest to the vehicle
    if (editTarget === 'full_name' || editTarget === 'whatsapp_number') {
      if (!userId) return
      setEditSaving(true)
      const patch = { [editTarget]: value }
      const { error } = await supabase.from('user_profiles').upsert(
        { user_id: userId, ...patch, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' }
      )
      setEditSaving(false)
      if (error) {
        alert(error.message)
        return
      }
      setProfile(p => ({ full_name: p?.full_name ?? null, whatsapp_number: p?.whatsapp_number ?? null, reminders_enabled: p?.reminders_enabled ?? false, ...patch }))
      setEditTarget(null)
      return
    }

    const v = vehicles[0]
    if (!v) return
    setEditSaving(true)

    const normalize = VEHICLE_FIELD_NORMALIZE[editTarget]
    const patch =
      editTarget === 'mileage'
        ? { mileage_km: parseInt(value.replace(/[^\d]/g, ''), 10) || 0, mileage_updated_at: new Date().toISOString() }
        : { [editTarget]: normalize ? normalize(value) : value }

    const { error } = await supabase.from('user_vehicles').update(patch).eq('id', v.id)
    setEditSaving(false)

    if (error) {
      alert(error.message)
      return
    }
    setVehicles([{ ...v, ...patch } as Vehicle, ...vehicles.slice(1)])
    setEditTarget(null)
  }

  async function sendMessage(content: string) {
    const text = content.trim()
    if (!text || chatLoading) return

    const newMsg: ChatMessage = { role: 'user', content: text }
    const snapshot = [...chatMessages, newMsg]
    setChatMessages(prev => [...prev, newMsg])
    setChatInput('')
    setChatLoading(true)

    try {
      const res = await fetch('/api/chat-earl', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ messages: snapshot, vehicles }),
      })

      const data = await res.json()

      if (res.ok) {
        setChatMessages(prev => [...prev, { role: 'assistant', content: data.reply }])
      } else {
        setChatMessages(prev => [...prev, { role: 'assistant', content: data.error ?? 'Something went wrong. Try again.' }])
      }
    } catch {
      setChatMessages(prev => [...prev, { role: 'assistant', content: 'Connection error. Please try again.' }])
    } finally {
      setChatLoading(false)
    }
  }

  const v = vehicles[0]
  const carLabel = v
    ? [v.year, titleCase(v.brand), titleCase(v.name)].filter(Boolean).join(' ')
    : null
  const frameText = v ? (v.frame_number || v.vin) : null

  // up to 3 nearest-attention tasks: overdue first, then due (by date), then latest done
  const pending = tasks
    .filter(t => !t.done_at)
    .sort((a, b) => (a.due_date ?? '9999') < (b.due_date ?? '9999') ? -1 : 1)
  const doneRecent = tasks
    .filter(t => t.done_at)
    .sort((a, b) => (a.done_at! > b.done_at! ? -1 : 1))
  const stripTasks = [...pending, ...doneRecent].slice(0, 3)

  const starterChips = [
    carLabel ? `What brake pads does my ${carLabel} need?` : 'What brake pads do I need?',
    'What engine oil grade should I use?',
    'How often should I change my oil?',
  ]

  const editConfig: Record<Exclude<EditTarget, null>, { title: string; placeholder: string; type: 'text' | 'number' | 'tel'; initial: string }> = {
    transmission: { title: 'Transmission', placeholder: 'e.g. CVT, 5-speed manual', type: 'text', initial: v?.transmission ?? '' },
    wheels_tyres: { title: 'Wheels & tyres', placeholder: 'e.g. 15" · 185/65R15 Dunlop', type: 'text', initial: v?.wheels_tyres ?? '' },
    mileage: { title: 'Current mileage (km)', placeholder: 'e.g. 87420', type: 'number', initial: mileagePrefill ?? (v?.mileage_km ? String(v.mileage_km) : '') },
    full_name: { title: 'Your name', placeholder: 'e.g. John Smith', type: 'text', initial: profile?.full_name ?? '' },
    whatsapp_number: { title: 'WhatsApp number', placeholder: '868-XXX-XXXX', type: 'tel', initial: profile?.whatsapp_number ?? '' },
    year: { title: 'Year', placeholder: 'e.g. 2014', type: 'number', initial: v?.year ? String(v.year) : '' },
    brand: { title: 'Brand', placeholder: 'e.g. Toyota', type: 'text', initial: titleCase(v?.brand ?? null) ?? '' },
    name: { title: 'Model name', placeholder: 'e.g. Corolla Fielder', type: 'text', initial: titleCase(v?.name ?? null) ?? '' },
    model_code: { title: 'Model / chassis code', placeholder: 'e.g. NZE161', type: 'text', initial: v?.model_code?.toUpperCase() ?? '' },
    body: { title: 'Body', placeholder: 'e.g. Wagon', type: 'text', initial: titleCase(v?.body ?? null) ?? '' },
    engine: { title: 'Engine', placeholder: 'e.g. 1NZ-FE', type: 'text', initial: v?.engine ?? '' },
    color_code: { title: 'Color code', placeholder: 'e.g. 1F7', type: 'text', initial: v?.color_code ?? '' },
    color_name: { title: 'Color name', placeholder: 'e.g. Classic Silver', type: 'text', initial: titleCase(v?.color_name ?? null) ?? '' },
    vin: { title: 'VIN', placeholder: 'e.g. JT2AE09W9J0123456', type: 'text', initial: v?.vin ?? '' },
    frame_number: { title: 'Frame number', placeholder: 'e.g. NZE161-7134982', type: 'text', initial: v?.frame_number ?? '' },
    nickname: { title: 'Nickname', placeholder: 'e.g. My Corolla', type: 'text', initial: titleCase(v?.nickname ?? null) ?? '' },
  }

  // rows for the edit-details sheet: label, current display value, target
  const detailRows: { target: Exclude<EditTarget, null>; label: string; value: string }[] = v ? [
    { target: 'year', label: 'Year', value: v.year ? String(v.year) : '—' },
    { target: 'brand', label: 'Brand', value: titleCase(v.brand) ?? '—' },
    { target: 'name', label: 'Model name', value: titleCase(v.name) ?? '—' },
    { target: 'model_code', label: 'Model / chassis code', value: v.model_code?.toUpperCase() ?? '—' },
    { target: 'body', label: 'Body', value: titleCase(v.body) ?? '—' },
    { target: 'engine', label: 'Engine', value: v.engine ?? '—' },
    { target: 'color_code', label: 'Color code', value: v.color_code ?? '—' },
    { target: 'color_name', label: 'Color name', value: titleCase(v.color_name) ?? '—' },
    { target: 'vin', label: 'VIN', value: v.vin ?? '—' },
    { target: 'frame_number', label: 'Frame number', value: v.frame_number ?? '—' },
    { target: 'nickname', label: 'Nickname', value: titleCase(v.nickname) ?? '—' },
  ] : []

  if (loading) return <div className="min-h-screen bg-ground" aria-busy="true" />

  return (
    <div className="flex flex-col min-h-screen bg-ground relative">

      {/* header: account behind the avatar */}
      <header className="mast pt-safe px-5 pt-4 pb-4 flex items-center justify-between">
        <h1 className="font-display text-[30px] font-semibold text-mast-ink">Garage</h1>
        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setMenuOpen(o => !o)}
            className="w-11 h-11 rounded-full flex items-center justify-center border border-mast-line text-mast-ink"
            aria-label="Account menu"
            aria-expanded={menuOpen}
          >
            <span className="text-base font-semibold text-mast-ink">
              {(profile?.full_name || userEmail || '?').charAt(0).toUpperCase()}
            </span>
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-14 w-72 bg-surface rounded-xl  border border-line overflow-hidden z-50">
              <div className="px-4 py-3.5 border-b border-line">
                <p className="text-[17px] font-semibold text-mast-ink truncate">{profile?.full_name ?? 'No name yet'}</p>
                <p className="text-[15px] text-mast-ink-2 mt-0.5">{profile?.whatsapp_number ?? 'No WhatsApp number'}</p>
                <p className="text-[14px] text-ink-3 truncate mt-0.5">{userEmail ?? ''}</p>
              </div>
              <button
                onClick={() => { setMenuOpen(false); setEditTarget('full_name') }}
                className="w-full text-left px-4 min-h-[52px] text-base font-medium text-mast-ink hover:bg-sunken transition-colors"
              >
                Edit name
              </button>
              <button
                onClick={() => { setMenuOpen(false); setEditTarget('whatsapp_number') }}
                className="w-full text-left px-4 min-h-[52px] text-base font-medium text-mast-ink hover:bg-sunken transition-colors border-t border-line"
              >
                Edit WhatsApp number
              </button>
              <button
                onClick={handleToggleReminders}
                disabled={reminderBusy}
                role="switch"
                aria-checked={!!profile?.reminders_enabled}
                className="w-full text-left px-4 min-h-[52px] text-base font-medium text-mast-ink hover:bg-sunken transition-colors flex items-center justify-between disabled:opacity-60 border-t border-line"
              >
                Service reminders
                <span className={`text-[14px] font-semibold px-2.5 py-1 rounded-lg ${profile?.reminders_enabled ? 'bg-ok-bg text-ok' : 'bg-sunken text-mast-ink-2'}`}>
                  {reminderBusy ? '…' : profile?.reminders_enabled ? 'On' : 'Off'}
                </span>
              </button>
              <button
                onClick={handleSignOut}
                className="w-full text-left px-4 min-h-[52px] text-base font-semibold text-danger hover:bg-sunken transition-colors border-t border-line"
              >
                Log out
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 px-5 pt-2 pb-28">

        {/* empty garage */}
        {!v && (
          <Link
            href="/onboarding"
            className="mt-2 flex flex-col items-center gap-3 py-10 px-6 rounded-xl bg-surface border-2 border-dashed border-line-strong text-center"
          >
            <span className="w-14 h-14 rounded-xl bg-accent flex items-center justify-center" aria-hidden="true">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#18160F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>
              </svg>
            </span>
            <div>
              <p className="text-[19px] font-semibold text-ink">Add your car</p>
              <p className="text-base mt-1 text-ink-2">Take a photo of the plate under the bonnet. We fill in the rest for you.</p>
            </div>
          </Link>
        )}

        {/* THE car: styled like its metal ID plate */}
        {v && (
          <section className="relative rounded-xl px-4 pt-4 pb-4 bg-surface border border-line">

            <div>
              <div className="text-[15px] font-semibold text-ink-2">My car</div>
              <h2 className="font-display text-[28px] font-semibold leading-tight text-ink">
                {[v.year, titleCase(v.brand), titleCase(v.name)].filter(Boolean).join(' ') || 'Your car'}
              </h2>
              {v.nickname && (
                <p className="text-base text-ink-2 mt-0.5">&ldquo;{titleCase(v.nickname)}&rdquo;</p>
              )}
            </div>

            {/* stamped details */}
            <div className="mt-3 border-t-2 border-ink divide-y divide-line">
              <PlateCell label="Model code" value={v.model_code?.toUpperCase() || 'Add'} missing={!v.model_code} onClick={() => setEditTarget('model_code')} />
              <PlateCell label="Engine" value={v.engine || 'Add'} missing={!v.engine} onClick={() => setEditTarget('engine')} />
              <PlateCell
                label="Colour"
                value={[v.color_code, titleCase(v.color_name)].filter(Boolean).join(' ') || 'Add'}
                missing={!v.color_code && !v.color_name}
                onClick={() => setDetailsOpen(true)}
              />
              <PlateCell label="Gearbox" value={v.transmission || 'Add'} missing={!v.transmission} mono={false} onClick={() => setEditTarget('transmission')} />
              <PlateCell label="Wheels and tyres" value={v.wheels_tyres || 'Add size and brand'} missing={!v.wheels_tyres} mono={false} wide onClick={() => setEditTarget('wheels_tyres')} />
            </div>

            {/* frame / VIN */}
            {frameText && (
              <div className="flex items-center justify-between gap-2 mt-2.5 pl-3 pr-2 py-2 rounded-lg bg-sunken border border-line">
                <div className="min-w-0">
                  <div className="text-[13px] text-ink-2">{v.frame_number ? 'Frame number' : 'VIN'}</div>
                  <div className="font-mono text-base font-semibold text-ink truncate">{frameText}</div>
                </div>
                <button
                  onClick={() => handleCopyFrame(frameText)}
                  className="h-11 px-4 rounded-lg bg-surface border border-line-strong text-[15px] font-semibold text-ink shrink-0"
                >
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            )}
          </section>
        )}

        {/* mileage: updated by hand, the date keeps old numbers honest */}
        {v && (
          <section className="mt-3 flex items-center gap-3 px-4 py-3.5 rounded-xl bg-surface border border-line">
            <div className="flex-1 min-w-0">
              <div className="text-[15px] text-ink-2">Mileage</div>
              <div className="text-[22px] font-semibold text-ink tabular-nums">
                {v.mileage_km != null ? `${v.mileage_km.toLocaleString()} km` : 'Not added yet'}
              </div>
              {v.mileage_updated_at && (
                <div className={`text-[14px] ${mileageIsStale(v.mileage_updated_at) ? 'text-due font-medium' : 'text-ink-3'}`}>
                  Updated {fmtDate(v.mileage_updated_at.slice(0, 10))}
                  {mileageIsStale(v.mileage_updated_at) ? '. Time for a new reading.' : ''}
                </div>
              )}
            </div>
            <OdometerScanButton
              className="w-12 h-12 rounded-lg bg-sunken shrink-0"
              onReading={km => { setMileagePrefill(String(km)); setEditTarget('mileage') }}
            />
            <button
              onClick={() => { setMileagePrefill(null); setEditTarget('mileage') }}
              className="h-12 px-4 rounded-lg bg-ink text-ground text-base font-semibold shrink-0"
            >
              Update
            </button>
          </section>
        )}

        {/* maintenance */}
        {v && (
          <section className="mt-3 rounded-xl overflow-hidden bg-surface border border-line">
            <h3 className="px-4 pt-3.5 pb-2 text-[18px] font-semibold text-ink">Maintenance</h3>
            {stripTasks.length === 0 && (
              <p className="px-4 pb-3 text-base text-ink-2">Nothing logged yet. Start with your last oil change.</p>
            )}
            {stripTasks.map(t => {
              const s = taskStatus(t)
              return (
                <div key={t.id} className="flex items-center justify-between gap-2 px-4 py-3 border-t border-line">
                  <span className="text-base text-ink truncate">{t.task}</span>
                  <span className={`text-[14px] font-semibold px-2.5 py-1 rounded-lg shrink-0 ${PILL[s]}`}>
                    {s === 'done' ? `Done ${fmtDate(t.done_at)}` : s === 'overdue' ? `Overdue since ${fmtDate(t.due_date)}` : `Due${t.due_date ? ` ${fmtDate(t.due_date)}` : ''}`}
                  </span>
                </div>
              )
            })}
            <Link href="/maintenance" className="flex items-center justify-between px-4 min-h-[52px] border-t border-line text-base font-semibold text-ink">
              See full history
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
            </Link>
          </section>
        )}

        {/* actions */}
        <div className="mt-4 flex flex-col gap-2.5">
          {v && (
            <Link
              href="/"
              className="h-14 rounded-lg font-semibold text-[17px] flex items-center justify-center bg-accent hover:bg-accent-hover text-ink transition-colors active:scale-[0.98]"
            >
              Find parts for this car
            </Link>
          )}
          {v && (
            <Link
              href="/car"
              className="h-14 rounded-lg font-semibold text-[17px] flex items-center justify-center bg-surface border border-line-strong text-ink transition-colors active:scale-[0.98]"
            >
              Part numbers and service guide
            </Link>
          )}
          <div className="mt-2">
            <EarlBubble
              line="Got a question about your car? Warning lights, oil, what a part is called. Ask me."
              action="Ask Earl"
              onClick={() => setChatOpen(true)}
            />
          </div>
        </div>

        {v && (
          <div className="mt-4 grid grid-cols-3 gap-2">
            <button onClick={() => openCatalog(v, 'partsouq')} className="min-h-[48px] rounded-lg bg-surface border border-line text-[15px] font-semibold text-ink">
              PartSouq
            </button>
            <button onClick={() => openCatalog(v, 'amayama')} className="min-h-[48px] rounded-lg bg-surface border border-line text-[15px] font-semibold text-ink">
              Amayama
            </button>
            <button onClick={() => setDetailsOpen(true)} className="min-h-[48px] rounded-lg bg-surface border border-line text-[15px] font-semibold text-ink">
              Edit details
            </button>
          </div>
        )}
        {v && (
          <p className="mt-2 text-[14px] text-ink-3 text-center">PartSouq and Amayama open with your frame number copied, ready to paste.</p>
        )}

        {/* remove: quiet, at the bottom */}
        {v && (
          <button
            onClick={() => handleRemove(v)}
            className="mt-6 mx-auto flex items-center h-11 px-3 text-[15px] font-medium text-danger"
          >
            Remove this car
          </button>
        )}
      </main>

      {/* edit-details sheet: pick a field, fix just that one */}
      {detailsOpen && !editTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label="Edit car details">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setDetailsOpen(false)} />
          <div className="relative w-full max-w-md bg-surface rounded-t-2xl pt-4 pb-8 shadow-[0_-8px_24px_rgba(24,22,15,0.12)] max-h-[85vh] flex flex-col">
            <div className="w-10 h-1.5 bg-line rounded-full mx-auto mb-4 shrink-0" />
            <div className="flex items-center justify-between px-5 mb-3 shrink-0">
              <h3 className="font-display text-2xl font-semibold text-ink">Edit car details</h3>
              <button onClick={() => setDetailsOpen(false)} aria-label="Close" className="w-11 h-11 rounded-full flex items-center justify-center text-ink hover:bg-sunken">
                <XIcon />
              </button>
            </div>
            <div className="overflow-y-auto px-5">
              <div className="rounded-xl overflow-hidden border border-line">
                {detailRows.map((row, i) => (
                  <button
                    key={row.target}
                    onClick={() => setEditTarget(row.target)}
                    className={`w-full flex items-center justify-between gap-3 px-4 min-h-[56px] text-left ${i > 0 ? 'border-t border-line' : ''}`}
                  >
                    <span className="text-[15px] text-ink-2 shrink-0">{row.label}</span>
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="text-base font-medium text-ink truncate">{row.value}</span>
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#655F51" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
                        <path d="m9 18 6-6-6-6" />
                      </svg>
                    </span>
                  </button>
                ))}
              </div>
              <p className="mt-3 text-[14px] text-ink-3 text-center">Tap a field to fix just that one. Nothing else changes.</p>
            </div>
          </div>
        </div>
      )}

      {/* single-field edit sheet */}
      {editTarget && (
        <EditSheet
          open
          title={editConfig[editTarget].title}
          placeholder={editConfig[editTarget].placeholder}
          type={editConfig[editTarget].type}
          initial={editConfig[editTarget].initial}
          saving={editSaving}
          onClose={() => { setEditTarget(null); setMileagePrefill(null) }}
          onSave={handleEditSave}
        />
      )}

      {/* Earl chat backdrop */}
      {chatOpen && (
        <div className="fixed inset-0 bg-ink/50 z-40" onClick={() => setChatOpen(false)} />
      )}

      {/* Earl chat panel */}
      {chatOpen && (
        <div className="fixed inset-x-0 bottom-0 z-50 max-w-md mx-auto flex flex-col bg-surface rounded-t-2xl shadow-[0_-8px_24px_rgba(24,22,15,0.12)]" style={{ height: '80vh' }} role="dialog" aria-modal="true" aria-label="Chat with Earl">
          {/* Panel header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-line shrink-0">
            <div className="flex items-center gap-3">
              <div className="relative">
                <EarlAvatar />
              </div>
              <div>
                <p className="font-semibold text-ink text-[17px] leading-tight">Earl</p>
                <p className="text-[15px] text-ink-2">Your car helper. Ask anything about your car.</p>
              </div>
            </div>
            <button
              onClick={() => setChatOpen(false)}
              className="w-11 h-11 flex items-center justify-center rounded-full text-ink hover:bg-sunken transition-colors"
              aria-label="Close chat"
            >
              <XIcon />
            </button>
          </div>

          {/* Messages area */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
            {chatMessages.length === 0 ? (
              <>
                <div className="flex items-end gap-3">
                  <EarlAvatar size="sm" />
                  <div className="relative bg-sunken border border-line-strong rounded-xl rounded-bl-sm px-4 py-3 max-w-[80%]">
                    <BubbleTail tone="sunken" />
                    <p className="text-base text-ink">Hey, I&apos;m Earl. What can I help you with today?</p>
                  </div>
                </div>
                <div className="ml-12 flex flex-col items-start gap-2">
                  {starterChips.map((chip) => (
                    <button
                      key={chip}
                      onClick={() => sendMessage(chip)}
                      className="text-[15px] bg-surface border border-line rounded-lg px-3.5 py-2.5 min-h-[44px] text-ink hover:border-ink transition-colors text-left"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              chatMessages.map((msg, i) => (
                <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'items-end gap-3'}`}>
                  {msg.role === 'assistant' && <EarlAvatar size="sm" />}
                  <div className={`relative rounded-xl px-4 py-3 max-w-[80%] text-base leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-ink text-ground rounded-br-sm'
                      : 'bg-sunken border border-line-strong text-ink rounded-bl-sm'
                  }`}>
                    {msg.role === 'assistant' && <BubbleTail tone="sunken" />}
                    {msg.content}
                  </div>
                </div>
              ))
            )}

            {/* Loading dots */}
            {chatLoading && (
              <div className="flex items-end gap-3">
                <EarlAvatar size="sm" />
                <div className="relative bg-sunken border border-line-strong rounded-xl rounded-bl-sm px-4 py-3" role="status">
                  <BubbleTail tone="sunken" />
                  <p className="text-base text-ink-2">Earl is thinking…</p>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input area */}
          <div className="px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] border-t border-line flex gap-2 shrink-0">
            <input
              ref={inputRef}
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  sendMessage(chatInput)
                }
              }}
              placeholder="Ask Earl anything…"
              className="flex-1 min-w-0 h-12 bg-surface border border-line-strong rounded-lg px-4 text-[17px] text-ink placeholder:text-ink-3 focus:outline-none focus:border-ink focus:ring-4 focus:ring-accent/60"
            />
            <button
              onClick={() => sendMessage(chatInput)}
              disabled={!chatInput.trim() || chatLoading}
              className="w-12 h-12 bg-accent hover:bg-accent-hover disabled:opacity-40 rounded-lg flex items-center justify-center text-ink transition-colors shrink-0 active:scale-95"
              aria-label="Send"
            >
              <SendIcon />
            </button>
          </div>
        </div>
      )}

    </div>
  )
}
