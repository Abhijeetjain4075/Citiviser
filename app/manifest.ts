import { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    // ── 1. CORE IDENTITY ──────────────────────────────────────────────────────
    id: 'com.citiviser.app',
    name: 'Citiviser: AI-Verified Venues & Stays',
    short_name: 'Citiviser',
    description: 'India’s premier AI-governed marketplace. Talk to Citi AI to find verified event venues and book securely via UPI.',
    
    // ── 2. APP BEHAVIOR (The "Native" Fix) ───────────────────────────────────
    start_url: '/',
    scope: '/',
    display: 'standalone', 
    orientation: 'portrait', 
    background_color: '#FFFFFF',
    theme_color: '#0A4D92', 
    lang: 'en-IN', 
    dir: 'ltr',
    categories: ['travel', 'lifestyle', 'events', 'business', 'productivity'], 

    // ── 3. ICONS (Fixed for WebAPK) ──────────────────────────────────────────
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
        purpose: 'maskable', 
      },
    ],

    // ── 4. QUICK SHORTCUTS ──────────────────────────────────────────────────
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
        url: '/venues',
      },
      {
        name: 'Read Blog',
        short_name: 'Blog',
        url: '/blog',
      }
    ],

        // ── 5. INSTALLATION SCREENSHOTS (Full 4-Photo Carousel Fix) ──────────────
    screenshots: [
      {
        src: '/screenshots/home-preview.jpg',
        sizes: '1080x1920',
        type: 'image/jpeg',
        // @ts-ignore
        form_factor: 'narrow',
        label: 'India’s Most Trusted Venue Platform',
        platform: 'android'
      },
      {
        src: '/screenshots/citi-ai-preview.jpg',
        sizes: '1080x1920',
        type: 'image/jpeg',
        // @ts-ignore
        form_factor: 'narrow',
        label: 'Chat with Citi AI Assistant',
        platform: 'android'
      },
      {
        src: '/screenshots/venue-preview.jpg',
        sizes: '1080x1920',
        type: 'image/jpeg',
        // @ts-ignore
        form_factor: 'narrow',
        label: 'Verified Listings & Transparent Pricing',
        platform: 'android'
      },
      {
        src: '/screenshots/blog-preview.jpg',
        sizes: '1080x1920',
        type: 'image/jpeg',
        // @ts-ignore
        form_factor: 'narrow',
        label: 'Expert Event Planning Guides',
        platform: 'android'
      }
    ],
