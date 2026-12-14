/** @type {import('next').NextConfig} */
const nextConfig = {
  // 1. ROUTING & CORE OPTIMIZATIONS
  trailingSlash: false,
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,

  // 2. UNIVERSAL REDIRECTS
  async redirects() {
    // CANONICAL HOST PINNING (production only).
    //
    // Sign-in broke when the browser ran on a Vercel deployment host such as
    // citiviser-abhijeet-jains-projects-6ef9200f.vercel.app:
    //   • the PKCE code verifier cookie was written on that host;
    //   • the OAuth callback then ran on a different host, so the code could
    //     not be exchanged and the visitor was signed out again;
    //   • a session written on one host is invisible to the other, so the
    //     visitor had to sign in again on every visit.
    // One host for the whole site removes all three failures. Query strings
    // are preserved, so an auth ?code= survives the jump to the canonical
    // origin and can be exchanged there.
    const hostPinning = process.env.VERCEL_ENV === 'production'
      ? [{
          source: '/:path*',
          has: [{ type: 'host', value: '(?!citiviser\\.vercel\\.app$).*\\.vercel\\.app' }],
          destination: 'https://citiviser.vercel.app/:path*',
          permanent: false,
        }]
      : [];

    return [
      ...hostPinning,
      { source: '/index.html', destination: '/', permanent: true },
      { source: '/:path*/:file.html', destination: '/:path*/:file', permanent: true },
      { source: '/:file.html', destination: '/:file', permanent: true },
      // Legacy URL still circulating in the wild — the login experience is
      // the site-wide modal, reached via any page's "Sign In" button.
      { source: '/auth/login', destination: '/?auth=required', permanent: false },
    ];
  },

  // 3. IMAGE HOSTING PERMISSIONS
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "firebasestorage.googleapis.com" },
      { protocol: "https", hostname: "storage.googleapis.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "lh4.googleusercontent.com" },
      { protocol: "https", hostname: "lh5.googleusercontent.com" },
      { protocol: "https", hostname: "lh6.googleusercontent.com" },
      { protocol: "https", hostname: "res.cloudinary.com" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "www.gstatic.com" },
      { protocol: "https", hostname: "gen.pollinations.ai" },
    ],
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60,
  },

  // 4. ENTERPRISE SECURITY HEADERS
  async headers() {
    // CSP is the primary browser-enforced defense layer against XSS attacks.
    // Post-Supabase-migration notes:
    //   • Removed `*.firebaseio.com` (Firestore WebSocket) and the Firebase
    //     Auth endpoints (identitytoolkit/securetoken) — the app no longer
    //     talks to Firebase Auth or Firestore. Firebase Storage image hosts
    //     remain in img-src/remotePatterns ONLY because historic DB rows may
    //     still reference those URLs; remove once data is re-hosted.
    //   • 'unsafe-eval' is retained for Turbopack/Next.js dev + React refresh
    //     in development; 'unsafe-inline' is required by Next.js's inline
    //     bootstrap scripts and Tailwind inline styles until nonce-based
    //     CSP is adopted (documented in docs/TRD.md).
    const isDev = process.env.NODE_ENV !== "production";
    const cspDirectives = [
      "default-src 'self'",
      // API endpoints: Supabase Auth/DB, Groq, Sentry, Cloudinary, Google APIs.
      "connect-src 'self' https://*.supabase.co https://*.supabase.in https://*.googleapis.com https://api.cloudinary.com https://api.groq.com https://*.sentry.io https://*.clarity.ms wss://*.supabase.co",
      // Scripts: self + Clarity analytics. (Firebase SDK script hosts removed.)
      // 'unsafe-eval' is development-only: it is needed by Turbopack/React
      // refresh, is not required by the production bundle, and together with
      // 'unsafe-inline' it would nullify CSP as an injected-script defense.
      // 'unsafe-inline' remains required by Next.js's inline bootstrap scripts
      // for statically-rendered pages (a per-request nonce would deopt every
      // page to dynamic rendering). `script-src-attr 'none'` closes the other
      // half of that gap: no inline event handler (onerror=, onclick=) can run,
      // which is the vector 'unsafe-inline' would otherwise re-enable.
      isDev
        ? "script-src 'self' 'unsafe-eval' 'unsafe-inline' https://*.clarity.ms"
        : "script-src 'self' 'unsafe-inline' https://*.clarity.ms",
      "script-src-attr 'none'",
      // Styles: self + Google Fonts + inline (Tailwind).
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      // Fonts: Google Fonts.
      "font-src 'self' https://fonts.gstatic.com data:",
      // Images: Firebase Storage (legacy rows) + Google profile photos + Unsplash + Cloudinary + Pollinations
      // QR is rendered locally (components/UpiQr.tsx) — no third-party QR host.
      "img-src 'self' data: blob: https://*.googleapis.com https://*.googleusercontent.com https://images.unsplash.com https://res.cloudinary.com https://gen.pollinations.ai https://www.gstatic.com https://c.clarity.ms https://c.bing.com",
      // Frames: Google OAuth popup + Microsoft Clarity.
      "frame-src 'self' https://accounts.google.com https://*.clarity.ms",
      // Media: PWA assets.
      "media-src 'self' blob:",
      // Manifest: PWA manifest.
      "manifest-src 'self'",
      // Defense-in-depth.
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "object-src 'none'",
      "worker-src 'self' blob:",
      "form-action 'self'",
      "upgrade-insecure-requests",
    ].join("; ");

    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy",  value: cspDirectives },
          { key: "X-Frame-Options",          value: "DENY" },
          { key: "X-Content-Type-Options",   value: "nosniff" },
          { key: "Referrer-Policy",          value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          // Permissions-Policy: disable features we don't need; opt-in per origin.
          { key: "Permissions-Policy",       value: "camera=(self), microphone=(), geolocation=(self), interest-cohort=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()" },
          { key: "Cross-Origin-Opener-Policy",   value: "same-origin-allow-popups" },
          // COEP `credentialless` instead of `require-corp`: third-party
          // subresources that don't serve CORP headers (Microsoft Clarity
          // analytics script, direct Cloudinary blog covers) were being
          // blocked outright under require-corp, silently killing all
          // analytics and blog imagery. credentialless keeps the same-origin
          // isolation guarantee for our own documents while allowing
          // credentialed-less cross-origin loads, so both are restored.
          { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
          // `same-site` instead of `cross-origin`: nothing outside this site is
          // meant to embed our responses, and the loosest value allowed any
          // origin to load them. Subdomains (previews, CDN) still qualify.
          { key: "Cross-Origin-Resource-Policy", value: "same-site" },
          { key: "X-DNS-Prefetch-Control",   value: "off" },
          { key: "X-Download-Options",       value: "noopen" },
        ],
      },
      {
        // API routes get a stricter CSP — no inline scripts possible.
        source: "/api/:path*",
        headers: [
          { key: "Content-Security-Policy",   value: "default-src 'none'; frame-ancestors 'none'" },
          { key: "X-Content-Type-Options",    value: "nosniff" },
          { key: "Cache-Control",             value: "no-store, max-age=0" },
          { key: "Pragma",                    value: "no-cache" },
        ],
      },
    ];
  },

  // 5. BACKEND REQUIREMENTS — these packages are loaded at runtime via
  // `require()` rather than being bundled by Turbopack. @neondatabase/
  // serverless has native bindings that the bundler mishandles;
  // @sentry/nextjs is an optional dependency that the app loads dynamically
  // when SENTRY_DSN is set.
  serverExternalPackages: [
    "@neondatabase/serverless",
    "@sentry/nextjs",
  ],

  // 6. TURBOPACK — Next.js 16 ships Turbopack as the default bundler.
  // We need an explicit empty `turbopack: {}` config so the build
  // doesn't error with "using Turbopack with a webpack config and
  // no turbopack config". Turbopack supports `?raw` imports
  // natively, so no per-loader rule is needed.
  turbopack: {},
};

export default nextConfig;
