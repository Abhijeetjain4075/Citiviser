import { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: 'com.citiviser.app',
    name: 'Citiviser: AI-Verified Venues & Stays',
    short_name: 'Citiviser',
    description: 'India’s premier AI-governed marketplace. Talk to Citi AI to find verified event venues and book securely via UPI.',
    start_url: '/',
    scope: '/',
    display: 'standalone', 
    orientation: 'portrait', 
    background_color: '#FFFFFF',
    theme_color: '#0A4D92', 
    lang: 'en-IN', 
    dir: 'ltr',
    categories: ['travel', 'lifestyle', 'events', 'business'], 

    // ── ICONS (Both warnings fixed!) ──────────────────────────────────────────
    icons: [
      {
        src: '/android-chrome-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/android-chrome-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any', // 🎯 PWABuilder requirement met
      },
      {
        src: '/android-chrome-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable', 
      },
    ],

    // ── SCREENSHOTS (Exact Android dimensions applied!) ───────────────────────
    screenshots: [
      {
        src: '/screenshots/home-preview.jpg',
        sizes: '1080x2160', 
        type: 'image/jpeg',
        // @ts-ignore
        form_factor: 'narrow',
        label: 'India’s Most Trusted Venue Platform'
      },
      {
        src: '/screenshots/citi-ai-preview.jpg',
        sizes: '1080x2156', 
        type: 'image/jpeg',
        // @ts-ignore
        form_factor: 'narrow',
        label: 'Chat with Citi AI Assistant'
      },
      {
        src: '/screenshots/venue-preview.jpg',
        sizes: '1080x2160', 
        type: 'image/jpeg',
        // @ts-ignore
        form_factor: 'narrow',
        label: 'Verified Listings & Transparent Pricing'
      },
      {
        src: '/screenshots/blog-preview.jpg',
        sizes: '1080x2308', 
        type: 'image/jpeg',
        // @ts-ignore
        form_factor: 'narrow',
        label: 'Expert Event Planning Guides'
      }
    ]
  };
}
