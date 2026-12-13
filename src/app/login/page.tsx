'use client'

import { useState } from 'react'
import { createBrowserSupabaseClient } from '@/lib/supabase'

// Welcome screen: the app's front door (no guest access).
export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)
  const supabase = createBrowserSupabaseClient()

  const handleGoogleSignIn = async () => {
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    })
  }

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    })
    setLoading(false)
    setSent(true)
  }

  return (
    <div className="min-h-screen flex flex-col bg-ground">
      <div className="flex-1 flex flex-col justify-center px-6 py-12">
        <div className="w-full max-w-sm mx-auto">

          {/* brand */}
          <div className="mb-10">
            <div className="flex items-center gap-3 mb-8">
              <span className="w-12 h-12 rounded-lg bg-ink flex items-center justify-center" aria-hidden="true">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#FFC20E" strokeWidth="2" strokeLinecap="round">
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="m20 20-4-4" />
                </svg>
              </span>
              <span className="font-display text-[28px] font-semibold text-ink">PartFinder</span>
            </div>
            <h1 className="font-display text-[34px] font-semibold leading-[1.1] text-ink">
              The right part for your car, without driving all over.
            </h1>
            <p className="text-[17px] mt-4 leading-relaxed text-ink-2">
              Tell us the part. We check with parts shops in Trinidad and Tobago and send their prices back to you.
            </p>
          </div>

          {/* sign in */}
          <div className="space-y-3">
            <button
              onClick={handleGoogleSignIn}
              className="w-full h-14 flex items-center justify-center gap-3 rounded-lg text-[17px] font-semibold bg-surface border-2 border-ink text-ink transition-colors active:scale-[0.98]"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
              Continue with Google
            </button>

            <div className="flex items-center gap-3 py-1">
              <div className="flex-1 h-px bg-line" />
              <span className="text-[15px] text-ink-3">or</span>
              <div className="flex-1 h-px bg-line" />
            </div>

            {sent ? (
              <div className="p-4 rounded-xl bg-ok-bg" role="status">
                <p className="text-[17px] font-semibold text-ok">Check your email</p>
                <p className="text-[15px] text-ink-2 mt-1">We sent a sign-in link to {email}. Open it on this phone.</p>
              </div>
            ) : (
              <form onSubmit={handleMagicLink} className="space-y-3">
                <label className="block">
                  <span className="block text-[15px] font-semibold text-ink mb-1.5">Email</span>
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                    className="w-full h-14 rounded-lg px-4 text-[17px] bg-surface border border-line-strong text-ink placeholder:text-ink-3 focus:outline-none focus:border-ink focus:ring-4 focus:ring-accent/60"
                  />
                </label>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-14 rounded-lg text-[17px] font-semibold bg-accent hover:bg-accent-hover text-ink transition-colors active:scale-[0.98] disabled:opacity-60"
                >
                  {loading ? 'Sending…' : 'Email me a sign-in link'}
                </button>
              </form>
            )}

            <p className="text-[13px] pt-2 leading-relaxed text-ink-3">
              By continuing you agree to the Terms and Privacy Policy.
            </p>
          </div>

          {/* Trinidad mark */}
          <div className="mt-10 flex items-center gap-3 text-[13px] text-ink-3">
            <span className="flex h-2 w-10 rounded-full overflow-hidden" aria-hidden="true">
              <span className="flex-1 bg-flag" /><span className="w-1 bg-surface" /><span className="flex-1 bg-ink" /><span className="w-1 bg-surface" /><span className="flex-1 bg-flag" />
            </span>
            Made in Trinidad and Tobago
          </div>
        </div>
      </div>
    </div>
  )
}
