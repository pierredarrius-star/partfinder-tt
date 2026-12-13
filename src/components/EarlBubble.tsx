import Link from 'next/link'

// Earl, the car helper, speaks in a speech bubble next to his face.
// Darrius asked for this on Dec 13 2026: Earl should read like a person
// talking to you, not like a menu button.

export function EarlFace({ size = 'md' }: { size?: 'sm' | 'md' }) {
  return (
    <div
      className={`${size === 'sm' ? 'w-9 h-9 text-base' : 'w-11 h-11 text-lg'} rounded-full flex items-center justify-center bg-ink text-accent font-display font-semibold shrink-0`}
      aria-hidden="true"
    >
      E
    </div>
  )
}

// The little point on the bubble's left side that aims at Earl's face.
export function BubbleTail({ tone = 'surface' }: { tone?: 'surface' | 'sunken' }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute -left-[6px] bottom-3 w-3 h-3 rotate-45 border-l border-b border-line-strong ${
        tone === 'surface' ? 'bg-surface' : 'bg-sunken'
      }`}
    />
  )
}

type Props = {
  /** What Earl says, in his own words. */
  line: string
  /** The words on the tap target inside the bubble. */
  action?: string
  /** Opens Earl's chat on this screen. */
  onClick?: () => void
  /** Or takes you to the screen where the chat opens. */
  href?: string
}

export default function EarlBubble({ line, action = 'Ask Earl', onClick, href }: Props) {
  const body = (
    <>
      <BubbleTail />
      <span className="block text-[14px] font-semibold text-ink-2">Earl</span>
      <span className="block mt-0.5 text-[17px] leading-snug text-ink">{line}</span>
      <span className="mt-2 inline-flex items-center gap-1.5 text-[15px] font-semibold text-ink underline underline-offset-4 decoration-2 decoration-accent">
        {action}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m9 18 6-6-6-6" />
        </svg>
      </span>
    </>
  )
  const bubble =
    'relative flex-1 min-w-0 text-left bg-surface border border-line-strong rounded-xl rounded-bl-sm px-4 py-3 transition-colors hover:border-ink active:scale-[0.99]'

  return (
    <div className="flex items-end gap-3">
      <EarlFace />
      {href ? (
        <Link href={href} className={bubble}>
          {body}
        </Link>
      ) : (
        <button type="button" onClick={onClick} className={bubble}>
          {body}
        </button>
      )}
    </div>
  )
}
