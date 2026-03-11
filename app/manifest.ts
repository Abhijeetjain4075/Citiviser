import { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    // ── 1. CORE IDENTITY ──────────────────────────────────────────────────────
    id: 'com.citiviser.app',
    name: 'Citiviser: AI-Verified Venues & Stays',
    short_name: 'Citiviser',
    description: 'India’s premier AI-governed marketplace. Talk to Citi AI to find verified event venues, negotiate prices, and book securely via UPI.',
    
    // ── 2. APP BEHAVIOR (Forcing the "Real App" Look) ──────────────────────────
    start_url: '/',
    scope: '/',
    display: 'standalone', 
    // Removed display_override because sometimes it causes Android to fallback to a browser tab
    orientation: 'portrait', 
    background_color: '#FFFFFF',
    theme_color: '#0A4D92', 
    lang: 'en-IN', 
    dir: 'ltr',
    categories: ['travel', 'lifestyle', 'events', 'business', 'productivity'], 

    // ── 3. ICONS (WebAPK Compatible) ──────────────────────────────────────────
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
        src: '/android-chrome-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable', // 🎯 Required for Android to show a beautiful icon
      },
    ],

    // ── 4. QUICK SHORTCUTS (Long-press power) ─────────────────────────────────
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
      }
    ],

    // ── 5. INSTALLATION SCREENSHOTS (Fixed for Android Carousel) ──────────────
    // Added 'form_factor' and 'label' to ensure all 4 show up in the prompt
    screenshots: [
      {
        src: '/screenshots/home-preview.jpg',
        sizes: '1080x1920',
        type: 'image/jpeg',
        // @ts-ignore - Next.js types might not have form_factor yet, but browsers use it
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
    ],
  }
}

