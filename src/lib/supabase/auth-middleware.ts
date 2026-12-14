/**
 * Supabase Middleware
 * 
 * Handles session refresh and auth state management.
 * For API routes, sets an `x-auth-status` header instead of redirecting,
 * so downstream handlers can enforce auth without creating their own
 * Supabase client.
 * 
 * @module lib/supabase/middleware
 */

import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config'

/**
 * Public API routes that do NOT require authentication.
 * These are matched by exact pathname prefix.
 */
const PUBLIC_API_ROUTES = [
  '/api/auth/callback',
  '/api/auth/signin',
  '/api/auth/signup',
  '/api/auth/reset',
  '/api/auth/reset-password',
  '/api/health',
] as const

function isPublicApiRoute(pathname: string): boolean {
  return PUBLIC_API_ROUTES.some((route) => pathname === route || pathname.startsWith(route + '/'))
}

function isApiRoute(pathname: string): boolean {
  return pathname.startsWith('/api/')
}

/**
 * Apply security headers to a NextResponse to mitigate XSS, clickjacking,
 * MIME-type sniffing, and other common web vulnerabilities.
 */
function applySecurityHeaders(response: NextResponse): NextResponse {
  // Prevent clickjacking — the app must never be framed
  response.headers.set('X-Frame-Options', 'DENY')

  // Prevent MIME-type sniffing
  response.headers.set('X-Content-Type-Options', 'nosniff')

  // Control referrer information leakage
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')

  // Enable browser XSS filter (legacy, but defense-in-depth)
  response.headers.set('X-XSS-Protection', '1; mode=block')

  // Revoke access to sensitive browser APIs unless explicitly needed
  response.headers.set(
    'Permissions-Policy',
    'camera=(self "https://*.supabase.co"), microphone=(), geolocation=(self)'
  )

  // Content Security Policy — allows Supabase, Google Fonts, Groq, Vercel Live, inline styles
  // NOTE: https://vercel.live is included unconditionally to match the CSP
  // defined in next.config.ts headers(). The middleware's CSP overwrites
  // the one from next.config.ts, so they must stay in sync. Vercel Live
  // scripts only load when the page is actually served by Vercel, so
  // including this domain in production CSP is harmless.
  const cspHeader = `
    default-src 'self';
    script-src 'self' 'unsafe-inline' 'unsafe-eval' https://vercel.live;
    worker-src 'self' blob:;
    style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
    img-src 'self' blob: data: https://*.supabase.co https://*.supabase.in https://*.basemaps.cartocdn.com https://tile.openstreetmap.org https://tiles.openfreemap.org;
    font-src 'self' https://fonts.gstatic.com;
    connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.supabase.in wss://*.supabase.in https://api.groq.com https://groq.com https://fonts.gstatic.com https://fonts.googleapis.com https://*.basemaps.cartocdn.com https://tile.openstreetmap.org https://tiles.openfreemap.org https://vercel.live wss://vercel.live;
    frame-src 'self' https://vercel.live;
    frame-ancestors 'none';
    base-uri 'self';
    form-action 'self';
    object-src 'none';
    media-src 'self' blob:;
  `.replace(/\n/g, ' ').trim()
  response.headers.set('Content-Security-Policy', cspHeader)

  // Force HTTPS for all future requests (2-year max-age, include subdomains, allow preloading)
  response.headers.set(
    'Strict-Transport-Security',
    'max-age=63072000; includeSubDomains; preload'
  )

  return response
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabase = createServerClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  // IMPORTANT: Avoid writing any logic between createServerClient and
  // supabase.auth.getUser(). A simple mistake could make it very hard to debug
  // issues with users being randomly logged out.

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const pathname = request.nextUrl.pathname
  const isAuthenticated = !!user

  // ── API routes: set auth-status header, never redirect ──────────
  // Session cookie refresh already happened via createServerClient.
  // Add x-auth-status so downstream handlers can check auth without
  // creating their own Supabase client.
  if (isApiRoute(pathname)) {
    supabaseResponse.headers.set(
      'x-auth-status',
      isAuthenticated ? 'authenticated' : 'unauthenticated',
    )

    return applySecurityHeaders(supabaseResponse)
  }

  // ── Page routes: redirect to home if not authenticated ──────────
  if (
    !isAuthenticated &&
    !pathname.startsWith('/auth') &&
    pathname !== '/'
  ) {
    const url = request.nextUrl.clone()
    url.pathname = '/'
    return applySecurityHeaders(NextResponse.redirect(url))
  }

  // IMPORTANT: You *must* return the supabaseResponse object as it is.
  // If you're creating a new response object with NextResponse.next() make sure to:
  // 1. Pass the request in the NextResponse.next({ request }) method call
  // 2. Copy any cookies from the supabaseResponse to your new response

  return applySecurityHeaders(supabaseResponse)
}
