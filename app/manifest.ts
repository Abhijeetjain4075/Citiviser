import { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    // ── 1. CORE IDENTITY ──────────────────────────────────────────────────────
    id: 'com.citiviser.app',
    name: 'Citiviser: AI-Verified Venues & Stays',
    short_name: 'Citiviser',
    // 🔥 UPDATED: Highlighted Citi AI in the official app description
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
    // 🔥 UPDATED: Added 'productivity' because Citi AI acts as a personal assistant
    categories: ['travel', 'lifestyle', 'events', 'business', 'news', 'productivity'], 

    // ── 3. ICONS (For Android, iOS, and Windows) ──────────────────────────────
    icons: [
      {
        src: '/icon-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],

    // ── 4. QUICK SHORTCUTS (Long-press the app icon) ──────────────────────────
    shortcuts: [
      // 🔥 NEW: Instant access shortcut directly to Citi AI!
      {
        name: 'Ask Citi AI',
        short_name: 'Citi AI',
        description: 'Chat with our smart event expert',
        url: '/', // Points to home where your AI Assistant lives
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
      // 🔥 NEW: Show off your AI interface in the app installation prompt!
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

