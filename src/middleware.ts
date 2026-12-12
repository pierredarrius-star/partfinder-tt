import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { createMiddlewareSupabaseClient } from '@/lib/supabase-server'

// Full sign-up model: every page requires a session except the front door.
const PUBLIC = ['/login', '/auth']

export async function middleware(request: NextRequest) {
  const response = NextResponse.next({ request })
  const supabase = createMiddlewareSupabaseClient(request, response)

  // Local session check (cookie read; only refreshes over the network when the
  // token has expired). No per-navigation auth-server round trip — every data
  // query is protected by RLS regardless of what this gate lets through.
  //
  // That refresh can hang when the database is slow or down, and then Vercel
  // shows "504 MIDDLEWARE_INVOCATION_TIMEOUT" on every page. So give it 4
  // seconds; if it hasn't answered, let the page load anyway (data is still
  // locked by RLS) instead of freezing the whole app.
  const TIMED_OUT = Symbol('timeout')
  const result = await Promise.race([
    supabase.auth.getSession().catch(() => null),
    new Promise<typeof TIMED_OUT>(resolve => setTimeout(() => resolve(TIMED_OUT), 4000)),
  ])
  if (result === TIMED_OUT) {
    console.error('[middleware] session check timed out — letting request through')
    return response
  }
  const session = result?.data.session ?? null
  const path = request.nextUrl.pathname
  const isPublic = PUBLIC.some(p => path.startsWith(p))

  if (!session && !isPublic) {
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('next', path)
    return NextResponse.redirect(loginUrl)
  }

  // Already signed in — skip the login page.
  if (session && path.startsWith('/login')) {
    return NextResponse.redirect(new URL('/', request.url))
  }

  return response
}

export const config = {
  // manifest.json + sw.js must stay public: browsers fetch them without auth
  // cookies, and a login redirect breaks PWA install + push registration.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api|manifest\\.json|sw\\.js|.*\\.(?:png|jpg|jpeg|svg|ico|webp|webmanifest)).*)'],
}
