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
      { protocol: "https", hostname: "image.pollinations.ai" },
    ],
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60, // Caches images longer for better performance
  },
  
  // 4. ENTERPRISE SECURITY HEADERS (Your exact specifications + XSS protection)
  async headers() {
    return [
      {
        // Apply these headers to all routes
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
          // 🎯 Your updated policy: Enables maps/location and camera uploads!
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(self)' },
          { key: "X-XSS-Protection", value: "1; mode=block" }, // Extra layer to stop cross-site scripting
        ],
      },
    ];
  },

  // 5. BACKEND REQUIREMENTS
  // Ensures Firebase Admin works properly on Vercel's serverless environment
  serverExternalPackages: ["firebase-admin"],
};

export default nextConfig;

