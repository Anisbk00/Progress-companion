/**
 * Supabase Data Helper
 *
 * Provides an authenticated server-side typed Supabase client.
 * Primary data access layer — all API routes use this for Supabase queries.
 * 
 * Supports both cookie-based auth (web) and Authorization header auth (mobile).
 *
 * @module lib/supabase/supabase-data
 */

import { createServerClient, verifyAuthorization } from '@/lib/supabase/server'
import { headers } from 'next/headers'
import type { Database } from '@/lib/supabase/database.types'
import type { SupabaseClient } from '@supabase/supabase-js'

// Using 'any' for the Database generic because 30+ tables are missing from
// database.types.ts, causing all .from() calls to resolve to `never`.
// The Database type is still exported for use in type annotations where needed.
export type TypedSupabase = SupabaseClient<any>

/**
 * Get an authenticated typed Supabase client + current user.
 * Throws 'UNAUTHORIZED' if the user is not signed in.
 * 
 * Supports both cookie-based auth (web) and Bearer token auth (mobile).
 * On mobile, the Authorization header is used since cookies don't work cross-origin.
 */
export async function getSupabaseUser() {
  const verified = await verifyAuthorization((await headers()).get('Authorization'))
  if (verified) return { supabase: verified.supabase as TypedSupabase, user: verified.user }

  // Fallback to cookie-based auth (for web clients)
  const supabase = (await createServerClient()) as TypedSupabase
  const { data: { user }, error } = await supabase.auth.getUser()

  if (error || !user) {
    throw new Error('UNAUTHORIZED')
  }

  return { supabase, user }
}

/**
 * Get an unauthenticated typed Supabase client.
 * Useful for public data (global_foods, barcode lookups).
 */
export async function getSupabase(): Promise<TypedSupabase> {
  return (await createServerClient()) as TypedSupabase
}
