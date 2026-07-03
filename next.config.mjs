/** @type {import('next').NextConfig} */
const nextConfig = {
  // 1. ROUTING & CORE OPTIMIZATIONS
  trailingSlash: false, // Prevents the Google Redirect Error
  reactStrictMode: true,
  poweredByHeader: false, // Security: Hides Next.js signature from bots
  compress: true, // Forces faster load times

  // 2. UNIVERSAL REDIRECTS (Handling old .html links cleanly)
  async redirects() {
    return [
      { source: '/index.html', destination: '/', permanent: true },
      { source: '/:path*/:file.html', destination: '/:path*/:file', permanent: true },
      { source: '/:file.html', destination: '/:file', permanent: true },
    ];
  },

  // 3. IMAGE HOSTING PERMISSIONS (Firebase, Cloudinary & AI Generators)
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
      // 🔥 FIXED: Added Pollinations AI so your blog cover photos actually load!
      { protocol: "https", hostname: "gen.pollinations.ai" },
    ],
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60, // Caches images longer for better performance
  },
  
  // 4. ENTERPRISE SECURITY HEADERS (Your exact specifications + XSS protection)
  async headers() {
    // FIX P2-1: Added Content-Security-Policy — previously missing entirely.
    // Without CSP, any XSS vulnerability (like P0-3) could execute arbitrary JS,
    // load external scripts, or exfiltrate data without browser-level blocking.
    // CSP is the primary browser-enforced defense layer against XSS attacks.
    const cspDirectives = [
      "default-src 'self'",
      // Firebase Auth + Firestore + Storage
      "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebasestorage.googleapis.com wss://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com",
      // Scripts: self + Firebase client SDK (loaded from CDN in some configs)
      "script-src 'self' 'unsafe-eval' 'unsafe-inline' https://www.gstatic.com https://www.google.com https://apis.google.com",
      // Styles: self + Google Fonts + inline (Tailwind needs this)
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      // Fonts: Google Fonts
      "font-src 'self' https://fonts.gstatic.com",
      // Images: self + Firebase Storage + Google profile photos + Unsplash + Pollinations
      "img-src 'self' data: blob: https://*.googleapis.com https://*.googleusercontent.com https://*.firebasestorage.googleapis.com https://images.unsplash.com https://image.pollinations.ai https://lh3.googleusercontent.com",
      // Frames: Google reCAPTCHA (used by Firebase Phone Auth)
      "frame-src 'self' https://www.google.com https://accounts.google.com",
      // Forms: self only
      "form-action 'self'",
      // Prevents loading any resources over HTTP when on HTTPS
      "upgrade-insecure-requests",
    ].join("; ");

    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: cspDirectives },
          { key: "X-Frame-Options",          value: "DENY" },
          { key: "X-Content-Type-Options",   value: "nosniff" },
          { key: "Referrer-Policy",          value: "strict-origin-when-cross-origin" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "Permissions-Policy",       value: "camera=(self), microphone=(), geolocation=(self)" },
          { key: "X-XSS-Protection",         value: "1; mode=block" },
        ],
      },
    ];
  },

  // 5. BACKEND REQUIREMENTS
  // Ensures Firebase Admin works properly on Vercel's serverless environment
  serverExternalPackages: ["firebase-admin"],
};

export default nextConfig;

