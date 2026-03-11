import { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    // ── 1. CORE IDENTITY ──────────────────────────────────────────────────────
    id: 'com.citiviser.app',
    name: 'Citiviser: AI-Verified Venues & Stays',
    short_name: 'Citiviser',
    description: 'India’s premier AI-governed marketplace. Talk to Citi AI to find verified event venues, negotiate prices, and book securely via UPI.',
    
    // ── 2. APP BEHAVIOR & UI ──────────────────────────────────────────────────
    start_url: '/',
    scope: '/',
    display: 'standalone', 
    display_override: ['window-controls-overlay', 'minimal-ui'],
    orientation: 'portrait-primary', 
    background_color: '#FFFFFF',
    theme_color: '#0A4D92', // Citiviser Blue
    lang: 'en-IN', 
    dir: 'ltr',
    categories: ['travel', 'lifestyle', 'events', 'business', 'news', 'productivity'], 

    // ── 3. ICONS (Matching your newly uploaded files perfectly!) ──────────────
    icons: [
      {
        src: '/favicon-16x16.png',
        sizes: '16x16',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/favicon-32x32.png',
        sizes: '32x32',
        type: 'image/png',
        purpose: 'any',
      },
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
        purpose: 'any',
      },
      {
        // Using the 512 image for Android's maskable icon requirement
        src: '/android-chrome-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],

    // ── 4. QUICK SHORTCUTS (Long-press the app icon) ──────────────────────────
    shortcuts: [
      {
        name: 'Ask Citi AI',
        short_name: 'Citi AI',
        description: 'Chat with our smart event expert',
        url: '/', 
      },
      {
        name: 'Browse Venues',
        short_name: 'Venues',
        description: 'Find AI-verified banquets and stays',
        url: '/venues',
      },
      {
        name: 'Event Guides & Blogs',
        short_name: 'Blog',
        description: 'Read the latest AI-verified event tips',
        url: '/blog',
      },
      {
        name: 'Edit Preferences',
        short_name: 'Prefs',
        description: 'Update your city and venue type',
        url: '/preferences',
      },
      {
        name: 'List Your Property',
        short_name: 'Host',
        description: 'Become a verified Citiviser partner',
        url: '/host',
      }
    ],

    // ── 5. INSTALLATION SCREENSHOTS (App preview carousel) ────────────────────
    screenshots: [
      {
        src: '/screenshots/citi-ai-preview.jpg',
        sizes: '1080x1920',
        type: 'image/jpeg',
      },
      {
        src: '/screenshots/home-preview.jpg',
        sizes: '1080x1920',
        type: 'image/jpeg',
      },
      {
        src: '/screenshots/venue-preview.jpg',
        sizes: '1080x1920',
        type: 'image/jpeg',
      },
      {
        src: '/screenshots/blog-preview.jpg',
        sizes: '1080x1920',
        type: 'image/jpeg',
      }
    ],
  }
}

