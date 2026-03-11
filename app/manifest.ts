import { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    // ── 1. CORE IDENTITY ──────────────────────────────────────────────────────
    id: 'com.citiviser.app',
    name: 'Citiviser: AI-Verified Venues & Stays',
    short_name: 'Citiviser',
    description: 'India’s premier AI-governed marketplace. Talk to Citi AI to find verified event venues and book securely via UPI.',
    
    // ── 2. APP BEHAVIOR (Forcing Real App Mode) ───────────────────────────────
    start_url: '/',
    scope: '/',
    display: 'standalone', 
    orientation: 'portrait', 
    background_color: '#FFFFFF',
    theme_color: '#0A4D92', 
    lang: 'en-IN', 
    dir: 'ltr',
    categories: ['travel', 'lifestyle', 'events', 'business', 'productivity'], 

    // ── 3. ICONS (Must be perfect for WebAPK) ─────────────────────────────────
        icons: [
      {
        src: '/android-chrome-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      // 👇 This is the new one PWABuilder is asking for
      {
        src: '/android-chrome-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any', 
      },
      // 👇 This is the one you already had
      {
        src: '/android-chrome-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable', 
      },
    ],


    // ── 4. QUICK SHORTCUTS ────────────────────────────────────────────────────
    shortcuts: [
      {
        name: 'Ask Citi AI',
        short_name: 'Citi AI',
        url: '/', 
      },
      {
        name: 'Browse Venues',
        short_name: 'Venues',
        url: '/venues',
      },
    ],

    // ── 5. SCREENSHOTS (Universal Carousel Fix) ────────────────────────────────
    // NOTE: Ensure your .jpg files are EXACTLY 1080x1920 or 1080x2160
    screenshots: [
      {
        src: '/screenshots/home-preview.jpg',
        sizes: '1080x1920',
        type: 'image/jpeg',
        // @ts-ignore
        form_factor: 'narrow',
        label: 'India’s Most Trusted Venue Platform'
      },
      {
        src: '/screenshots/citi-ai-preview.jpg',
        sizes: '1080x1920',
        type: 'image/jpeg',
        // @ts-ignore
        form_factor: 'narrow',
        label: 'Chat with Citi AI Assistant'
      },
      {
        src: '/screenshots/venue-preview.jpg',
        sizes: '1080x1920',
        type: 'image/jpeg',
        // @ts-ignore
        form_factor: 'narrow',
        label: 'Verified Listings & Transparent Pricing'
      },
      {
        src: '/screenshots/blog-preview.jpg',
        sizes: '1080x1920',
        type: 'image/jpeg',
        // @ts-ignore
        form_factor: 'narrow',
        label: 'Expert Event Planning Guides'
      }
    ]
  };
}

