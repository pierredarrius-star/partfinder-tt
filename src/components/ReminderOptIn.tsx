'use client'

import { useState, useEffect } from 'react'
import { createBrowserSupabaseClient } from '@/lib/supabase'
import { enablePushReminders, needsInstallFirst, pushSupported } from '@/lib/push'

const DISMISS_KEY = 'pf-reminder-optin-dismissed'

// Contextual reminder opt-in — shown on the Maintenance page only, dismissible
// forever with one tap (never-annoying rule). The browser permission prompt
// only fires after the user taps yes.
export default function ReminderOptIn({ remindersEnabled }: { remindersEnabled: boolean }) {
  const supabase = createBrowserSupabaseClient()
  const [state, setState] = useState<'hidden' | 'offer' | 'install' | 'busy' | 'done' | 'blocked'>('hidden')

  useEffect(() => {
    if (remindersEnabled) return
    if (localStorage.getItem(DISMISS_KEY)) return
    if (!pushSupported() && !needsInstallFirst()) return // truly unsupported browser
    if (typeof Notification !== 'undefined' && Notification.permission === 'denied') return
    setState('offer')
  }, [remindersEnabled])

  async function handleEnable() {
    if (needsInstallFirst()) {
      setState('install')
      return
    }
    setState('busy')
    const result = await enablePushReminders(supabase)
    if (result === 'enabled') setState('done')
    else if (result === 'denied') setState('blocked')
    else setState('offer')
  }

  function handleDismiss() {
    localStorage.setItem(DISMISS_KEY, '1')
    setState('hidden')
  }

  if (state === 'hidden') return null

  if (state === 'done') {
    return (
      <div className="mt-4 rounded-xl px-4 py-3.5 bg-ok-bg">
        <p className="text-base text-ok font-semibold">Reminders are on</p>
        <p className="text-[15px] mt-1 text-ink-2">We&apos;ll notify you when a service is coming up. You can turn this off from the Garage menu.</p>
      </div>
    )
  }

  if (state === 'blocked') {
    return (
      <div className="mt-4 rounded-xl px-4 py-3.5 bg-surface border border-line">
        <p className="text-[15px] text-ink-2 leading-snug">
          Notifications are blocked for this site in your browser settings. The Due and Overdue labels here will still keep track for you.
        </p>
      </div>
    )
  }

  if (state === 'install') {
    return (
      <div className="mt-4 rounded-xl px-4 py-4 bg-surface border border-line">
        <p className="text-base font-semibold text-ink">One step first: install PartFinder</p>
        <p className="text-[15px] mt-1.5 leading-relaxed text-ink-2">
          iPhones only allow notifications for installed apps:
        </p>
        <ol className="text-[15px] mt-1.5 leading-relaxed text-ink-2 list-decimal pl-5 space-y-1">
          <li>Tap the <span className="font-semibold text-ink">Share</span> button in Safari (the square with the arrow)</li>
          <li>Scroll down and tap <span className="font-semibold text-ink">Add to Home Screen</span></li>
          <li>Open PartFinder from the new home-screen icon and come back here</li>
        </ol>
        <button onClick={handleDismiss} className="mt-3 h-11 px-1 text-[15px] font-semibold text-ink-2 underline underline-offset-4">
          Maybe later
        </button>
      </div>
    )
  }

  // offer / busy
  return (
    <div className="mt-4 rounded-xl px-4 py-4 bg-surface border border-line">
      <p className="text-base font-semibold text-ink">Want a heads-up when service is due?</p>
      <p className="text-[15px] mt-1 leading-snug text-ink-2">
        One notification when your oil or transmission change is coming up. Nothing else.
      </p>
      <div className="flex gap-2 mt-3">
        <button
          onClick={handleEnable}
          disabled={state === 'busy'}
          className="h-12 px-5 rounded-lg font-semibold text-base bg-accent hover:bg-accent-hover text-ink transition-colors active:scale-[0.98] disabled:opacity-60"
        >
          {state === 'busy' ? 'Setting up…' : 'Yes, remind me'}
        </button>
        <button onClick={handleDismiss} className="h-12 px-5 rounded-lg font-semibold text-base bg-surface border border-line text-ink">
          No thanks
        </button>
      </div>
    </div>
  )
}
