/** @type {import('next').NextConfig} */
const nextConfig = {
  // 1. Keeps normal Next.js routing clean and Google-friendly
  trailingSlash: true,

  // 2. 🚨 THE UNIVERSAL GOOGLE FIX: 
  // This catches EVERY .html link on your site and redirects to the clean version.
  async redirects() {
    return [
      {
        // This Regex looks for any path that ends with .html
        source: '/:path*.html', 
        destination: '/:path*/',
        permanent: true, // Sends the 301 "Moved Permanently" signal to Google
      },
      // Special check for index.html specifically just in case
      {
        source: '/index.html',
        destination: '/',
        permanent: true,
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
