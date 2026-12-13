'use client'

import { useState, useEffect } from 'react'

// Minimal bottom-sheet editor for a single field (transmission, wheels, mileage…).
type Props = {
  open: boolean
  title: string
  placeholder?: string
  initial?: string
  type?: 'text' | 'number' | 'tel'
  saving?: boolean
  onClose: () => void
  onSave: (value: string) => void
}

export default function EditSheet({ open, title, placeholder, initial = '', type = 'text', saving, onClose, onSave }: Props) {
  const [value, setValue] = useState(initial)

  useEffect(() => {
    if (open) setValue(initial)
  }, [open, initial])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-ink/50" onClick={() => { if (!saving) onClose() }} />
      <div className="relative w-full max-w-md bg-surface rounded-t-2xl pt-4 pb-8 px-5 shadow-[0_-8px_24px_rgba(24,22,15,0.12)]">
        <div className="w-10 h-1.5 bg-line rounded-full mx-auto mb-5" />
        <h3 className="font-display text-2xl font-semibold text-ink mb-4">{title}</h3>
        <input
          type={type}
          value={value}
          onChange={e => setValue(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && value.trim()) onSave(value.trim()) }}
          placeholder={placeholder}
          autoFocus
          className="w-full h-14 rounded-lg px-4 text-[17px] bg-surface border-2 border-ink text-ink placeholder:text-ink-3 focus:outline-none focus:ring-4 focus:ring-accent/60"
        />
        <div className="flex gap-3 mt-4">
          <button
            onClick={() => onSave(value.trim())}
            disabled={!value.trim() || saving}
            className="flex-1 h-14 rounded-lg font-semibold text-[17px] bg-accent hover:bg-accent-hover text-ink transition-colors active:scale-[0.98] disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button
            onClick={onClose}
            disabled={saving}
            className="px-6 h-14 rounded-lg font-semibold text-[17px] bg-surface border border-line text-ink transition-colors active:scale-[0.98]"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
