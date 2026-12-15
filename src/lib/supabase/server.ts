/**
 * Supabase Server Client
 * 
 * Used for server-side operations with elevated privileges.
 * NEVER import this in client-side code.
 * 
 * @module lib/supabase/server
 */

import { createServerClient as createSupabaseServerClient } from '@supabase/ssr'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { cookies, headers } from 'next/headers'
import type { Database } from './database.types'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config'
import { getServiceRoleKey } from './server-config'

// ═══════════════════════════════════════════════════════════════
// SECURITY: Test mode removed - all auth goes through Supabase
// ═══════════════════════════════════════════════════════════════

/**
 * Create a Supabase client for server-side operations
 * Uses cookie-based auth for user context
 */
export async function createServerClient() {
  const cookieStore = await cookies()

  // The Database type includes a catch-all index signature for undefined tables,
  // so all table names are now accepted without `as any` casts.
  return createSupabaseServerClient<Database>(
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing
            // user sessions.
          }
        },
      },
    }
  )
}

// Backward compatibility alias
export const createClient = createServerClient;

/**
 * Create a Supabase admin client with service role privileges
 */
export function createAdminClient() {
  const serviceRoleKey = getServiceRoleKey();
  if (!SUPABASE_URL || !serviceRoleKey) {
    throw new Error('Missing Supabase URL or Service Role Key for admin client')
  }
  
  return createSupabaseClient(SUPABASE_URL, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}

/**
 * Get the current authenticated user on the server
 */
export async function getServerUser() {
  const supabase = await createServerClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  
  if (error) {
    return null
  }
  
  return user
}

// An explicit credential must never silently select a different cookie account.
export async function verifyAuthorization(header: string | null) {
  if (header === null) return null
  const token = /^Bearer +([^\s,]+)$/i.exec(header)?.[1]
  if (!token) throw new Error('UNAUTHORIZED')

  const supabase = createSupabaseClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: 'Bearer ' + token } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data: { user }, error } = await supabase.auth.getUser(token)
  if (error || !user) throw new Error('UNAUTHORIZED')
  return { supabase, user }
}

export async function requireAuth(request?: Request) {
  const source = request ? request.headers : await headers()
  const verified = await verifyAuthorization(source.get('Authorization'))
  if (verified) return verified.user

  // Fallback to cookie-based auth for web clients
  const user = await getServerUser()
  
  if (!user) {
    throw new Error('UNAUTHORIZED')
  }
  
  return user
}
