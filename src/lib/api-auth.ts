import type { NextRequest } from 'next/server'
import type { User } from '@supabase/supabase-js'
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
