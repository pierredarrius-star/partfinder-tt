'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

// The 3-tab shell: Search / Garage / Inbox. Account lives behind the avatar
// on each screen, not in a tab. Flow screens (results, checkout, onboarding…)
// don't show the bar — only the three tab roots do.
const TABS = [
  {
    href: '/',
    label: 'Search',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
    ),
  },
  {
    href: '/profile',
    label: 'Garage',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 10v10h18V10" />
        <path d="m2 10 10-7 10 7" />
        <path d="M8 14h8" />
      </svg>
    ),
  },
  {
    href: '/orders',
    label: 'Inbox',
    icon: (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    ),
  },
]

export default function TabBar() {
  const pathname = usePathname()

  // Only the tab roots get the bar.
  if (!TABS.some(t => t.href === pathname)) return null

  return (
    <nav className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-30 grid grid-cols-3 px-3 pt-2 pb-[max(env(safe-area-inset-bottom),14px)] bg-surface border-t border-line">
      {TABS.map(tab => {
        const active = pathname === tab.href
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-1 min-h-[56px] text-[13px] ${active ? 'text-ink font-semibold' : 'text-ink-2 font-medium'}`}
          >
            {active && <span className="absolute -top-2 inset-x-5 h-[3px] bg-ink" aria-hidden="true" />}
            <span className="flex items-center justify-center h-8 w-14">
              {tab.icon}
            </span>
            {tab.label}
          </Link>
        )
      })}
    </nav>
  )
}
