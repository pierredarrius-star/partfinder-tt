import type { NextRequest } from 'next/server'
import type { User } from '@supabase/supabase-js'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { createServerSupabaseClient, getServiceClient } from '@/lib/supabase-server'

// Who is calling this API route? Accepts either a Bearer token (what the
// app's own fetches send) or the normal sign-in cookie. Returns null when
// nobody is signed in, so routes that cost money (Firecrawl, Gemini) or
// write to the database can turn strangers away.
export async function getRequestUser(req: NextRequest | Request): Promise<User | null> {
  const authHeader = req.headers.get('authorization')
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7)
    try {
      const { data, error } = await getServiceClient().auth.getUser(token)
      if (!error && data.user) return data.user
      console.error('[api-auth] bearer token rejected:', error?.message)
    } catch (e) {
      console.error('[api-auth] bearer check failed:', e)
    }
    // The token can be stale when a phone wakes the app from the background.
    // The sign-in cookie comes with the same request, so try it before
    // telling the person to sign in again.
  }

  try {
    const supabase = await createServerSupabaseClient()
    const { data } = await supabase.auth.getUser()
    return data.user ?? null
  } catch {
    return null
  }
}

// True when the car belongs to the signed-in user.
export async function ownsVehicle(userId: string, vehicleId: string): Promise<boolean> {
  const { data } = await getServiceClient()
    .from('user_vehicles')
    .select('id')
    .eq('id', vehicleId)
    .eq('user_id', userId)
    .maybeSingle()
  return !!data
}

// A database client that acts as the signed-in person (their own rows only,
// under the normal row rules), the same way the app's own pages read data.
// Used as a backup when the server's admin client can't read a row.
export async function getUserDb(req: NextRequest | Request): Promise<SupabaseClient> {
  const authHeader = req.headers.get('authorization')
  if (authHeader?.startsWith('Bearer ')) {
    return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
  }
  return (await createServerSupabaseClient()) as unknown as SupabaseClient
}

// The person's own car, with a database client that can read it. The admin
// client normally does; when it can't (a wrong or expired server key), the car
// is read as the signed-in owner, so the page still works. Null: not their car.
export async function openCar<T>(
  req: NextRequest | Request,
  userId: string,
  vehicleId: unknown,
): Promise<{ car: T; db: SupabaseClient } | null> {
  if ((typeof vehicleId !== 'string' && typeof vehicleId !== 'number') || vehicleId === '') return null
  const clients: [string, () => SupabaseClient | Promise<SupabaseClient>][] = [
    ['admin', getServiceClient],
    ['owner', () => getUserDb(req)],
  ]
  for (const [label, open] of clients) {
    try {
      const db = await open()
      const { data, error } = await db
        .from('user_vehicles')
        .select('*')
        .eq('id', vehicleId)
        .eq('user_id', userId)
        .maybeSingle()
      if (data) return { car: data as T, db }
      console.error(`[open-car] ${label} client found no car`, error?.message ?? 'no row')
    } catch (err) {
      console.error(`[open-car] ${label} client failed`, err)
    }
  }
  return null
}
