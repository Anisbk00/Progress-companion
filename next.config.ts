import type { NextConfig } from "next";

// Never use static export on Vercel — API routes require a Node.js server.
// Mobile builds (Capacitor) are run locally with `bun run mobile:build`.
const isVercel = process.env.VERCEL === '1';
const isMobileBuild = process.env.NEXT_PUBLIC_MOBILE_BUILD === 'true' && !isVercel;
const isDev = process.env.NODE_ENV === 'development';

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: false,
  },
  reactStrictMode: true,
  allowedDevOrigins: [
    'localhost',
    '127.0.0.1',
    '*.space.z.ai',
  ],

  // Fix turbopack workspace root issue
  turbopack: {
    root: process.cwd(),
  },

  // Standalone output for production web builds; static export for Capacitor mobile build.
  // Mobile builds require 'export' to produce the static out/ directory that Capacitor wraps.
  output: undefined,
  trailingSlash: isMobileBuild ? true : undefined,
  images: isMobileBuild ? {
    unoptimized: true,
  } : undefined,

  env: {
    // For mobile builds, use the deployed backend API
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || '',
    NEXT_PUBLIC_MOBILE_BUILD: process.env.NEXT_PUBLIC_MOBILE_BUILD || 'false',
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || '',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
  },
  serverExternalPackages: ['@supabase/ssr', 'pdf-lib'],

  // Force pdf-lib to be loaded at runtime, not bundled by webpack/turbopack.
  // Without this, Vercel's build pipeline mangles pdf-lib's internal methods,
  // causing 'X(...) is not a function' errors at runtime.
  webpack: (config, { isServer }) => {
    if (isServer) {
      // Ensure pdf-lib is treated as external (not bundled) on server
      const ext = config.externals as Array<string | Record<string, string>>;
      if (Array.isArray(ext)) {
        ext.push('pdf-lib');
      } else if (typeof ext === 'object' && ext !== null) {
        (ext as Record<string, string>)['pdf-lib'] = 'commonjs pdf-lib';
      } else {
        config.externals = ['pdf-lib'];
      }
    }
    return config;
  },

  experimental: {
    optimizePackageImports: [
      'lucide-react',
      'date-fns',
    ],
  },
  // Disable source maps to prevent 403 errors on __nextjs_original-stack-frames in preview
  productionBrowserSourceMaps: false,

  // ═══════════════════════════════════════════════════════════════
  // SECURITY HEADERS — Applied to all responses
  // ═══════════════════════════════════════════════════════════════
  async headers() {
    return [
      {
        // Static HTML pages — prevent CDN from caching stale CSP headers
        source: '/((?!api|_next|_vercel|favicon|logo|manifest|sw|icon).*)',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=0, s-maxage=0, must-revalidate',
          },
        ],
      },
      {
        source: '/(.*)',
        headers: [
          // Content Security Policy — defense against XSS, clickjacking, code injection
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              `script-src 'self' 'unsafe-inline' 'unsafe-eval' https://vercel.live`,
              "worker-src 'self' blob:",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "img-src 'self' blob: data: https://*.supabase.co https://*.supabase.in https://*.basemaps.cartocdn.com https://tile.openstreetmap.org https://tiles.openfreemap.org",
              "font-src 'self' https://fonts.gstatic.com",
              `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.supabase.in wss://*.supabase.in https://api.groq.com https://groq.com https://fonts.gstatic.com https://fonts.googleapis.com https://*.basemaps.cartocdn.com https://tile.openstreetmap.org https://tiles.openfreemap.org https://vercel.live wss://vercel.live`,
              `frame-src 'self' https://vercel.live`,
              "frame-ancestors 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "object-src 'none'",
              "media-src 'self' blob:",
            ].join('; '),
          },
          // Strict Transport Security — enforce HTTPS for 1 year
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains; preload',
          },
          // Referrer Policy — limit referrer info on cross-origin navigation
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          // Permissions Policy — restrict browser features
          {
            key: 'Permissions-Policy',
            value: 'camera=(self "https://*.supabase.co"), microphone=(), geolocation=(self)',
          },
          // X-Frame-Options — prevent clickjacking
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          // X-Content-Type-Options — prevent MIME sniffing
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          // X-XSS-Protection — legacy XSS filter (still useful for older browsers)
          {
            key: 'X-XSS-Protection',
            value: '1; mode=block',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
