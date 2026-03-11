import { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    // ── CORE IDENTITY ────────────────────────────────────────────────────────
    id: 'com.citiviser.app',
    name: 'Citiviser: AI-Verified Venues & Stays',
    short_name: 'Citiviser',
    description: 'India’s premier AI-governed marketplace. Talk to Citi AI to find verified event venues and book securely via UPI.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    // @ts-ignore
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'portrait',
    background_color: '#FFFFFF',
    theme_color: '#0A4D92',
    lang: 'en-IN',
    dir: 'ltr',
    categories: ['travel', 'lifestyle', 'events', 'business'],

    // ── 100% PERFECT SCORE FLAGS (PWABuilder specific) ───────────────────────
    // @ts-ignore
    iarc_rating_id: 'e', 
    // @ts-ignore
    prefer_related_applications: false,
    // @ts-ignore
    related_applications: [],
    // @ts-ignore
    launch_handler: { client_mode: ['navigate-existing', 'auto'] },

    // ── ICONS (Fixes the 512x512 warning) ────────────────────────────────────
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
        purpose: 'any', // Required by PWABuilder
      },
      {
        src: '/android-chrome-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable', 
      },
    ],

    // ── SHORTCUTS (With icons for perfect score) ─────────────────────────────
    shortcuts: [
      {
        name: 'Ask Citi AI',
        short_name: 'Citi AI',
        description: 'Chat with our smart event expert',
        url: '/',
        // @ts-ignore
        icons: [{ src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' }]
      }
    ],

    // ── SCREENSHOTS (Matched to your perfectly resized files) ────────────────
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
      },
      {
        src: '/screenshots/desktop-preview.jpg',
        sizes: '1920x1080',
        type: 'image/jpeg',
        // @ts-ignore
        form_factor: 'wide',
        label: 'Book effortlessly on Desktop'
      }
    ]
  };
}

