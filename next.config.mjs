/** @type {import('next').NextConfig} */
const nextConfig = {
  // 1. Keeps normal Next.js routing clean and Google-friendly
  trailingSlash: true,

  // 2. 🚨 THE GOOGLE FIX: Intercepts the old link and redirects to the working homepage
  async redirects() {
    return [
      {
        source: '/index.html',
        destination: '/',
        permanent: true, // Tells Google's search crawlers to permanently update this link
      },
    ];
  },

  // 3. Allows your external images to load without security blocks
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
    ],
    formats: ["image/avif", "image/webp"],
  },
  
  // 4. Standard security headers to protect your app
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options",        value: "DENY" },
          { key: "X-Content-Type-Options",  value: "nosniff" },
          { key: "Referrer-Policy",         value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy",      value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },

  // 5. Ensures Firebase Admin works properly on Vercel's serverless environment
  serverExternalPackages: ["firebase-admin"],
};

export default nextConfig;
