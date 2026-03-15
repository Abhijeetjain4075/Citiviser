import type { Metadata, Viewport } from "next";
import Link from "next/link";
import Image from "next/image";
import { adminDb } from "@/lib/firebaseAdmin";
import PWAInstallBanner from "@/components/PWAInstallBanner";
import type { Venue } from "@/types";

// ── 1. INCREMENTAL STATIC REGENERATION (Maximum Speed & SEO) ────────────────
// Rebuilds the page secretly in the background every 60 seconds.
export const revalidate = 60; 

// ── 2. TECHNICAL VIEWPORT ───────────────────────────────────────────────────
export const viewport: Viewport = {
  themeColor: "#ffffff",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

// ── 3. HYPER-OPTIMIZED METADATA (All Socials, Apple, Android, SEO) ──────────
export const metadata: Metadata = {
  title: "Citiviser — Verified Event Spaces & Premium Stays in India",
  description: "Discover and reserve India's finest, AI-verified event venues, farmhouses, and premium stays. Absolute trust, transparent pricing, and zero commission.",
  keywords: ["event spaces India", "book farmhouse", "verified banquet halls", "premium stays", "AI verified venues", "Citiviser", "UPI booking venues", "party venues near me"],
  authors: [{ name: "Citiviser", url: "https://citiviser.vercel.app" }],
  creator: "Citiviser",
  publisher: "Citiviser",
  metadataBase: new URL("https://citiviser.vercel.app"),
  alternates: { canonical: "/" },
  formatDetection: { telephone: false, date: false, email: false, address: false },
  manifest: "/manifest.json",
  robots: { 
    index: true, 
    follow: true, 
    googleBot: { index: true, follow: true, 'max-video-preview': -1, 'max-image-preview': 'large', 'max-snippet': -1 } 
  },
  openGraph: {
    title: "Citiviser | Verified Event Spaces & Stays",
    description: "Book India's most trusted venues and stays with absolute confidence.",
    url: "https://citiviser.vercel.app",
    siteName: "Citiviser",
    type: "website",
    locale: "en_IN",
    emails: ["hello@citiviser.com"],
    countryName: "India",
    images: [{ url: "/og-home.jpg", width: 1200, height: 630, alt: "Citiviser AI Verified Venues", type: "image/jpeg" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Citiviser | AI-Verified Venues & Stays",
    description: "Book India's most trusted event spaces with 0% listing fees.",
    images: ["/og-home.jpg"],
    creator: "@citiviser",
  },
  appleWebApp: {
    title: "Citiviser",
    statusBarStyle: "black-translucent",
    capable: true,
  },
};

// ── 4. GOD-LEVEL JSON-LD (WebSite + LocalBusiness + FAQ + Breadcrumbs) ──────
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": "https://citiviser.vercel.app/#website",
      "url": "https://citiviser.vercel.app",
      "name": "Citiviser",
      "description": "India's premier booking platform for AI-verified event spaces, farmhouses, and premium stays.",
      "potentialAction": {
        "@type": "SearchAction",
        "target": "https://citiviser.vercel.app/search?q={search_term_string}",
        "query-input": "required name=search_term_string"
      }
    },
    {
      "@type": "LocalBusiness",
      "@id": "https://citiviser.vercel.app/#organization",
      "name": "Citiviser",
      "url": "https://citiviser.vercel.app",
      "logo": "https://citiviser.vercel.app/android-chrome-192x192.png",
      "image": "https://citiviser.vercel.app/og-home.jpg",
      "description": "AI-verified marketplace for booking farmhouses, banquet halls, and premium stays across India.",
      "address": {
        "@type": "PostalAddress",
        "addressLocality": "New Delhi",
        "addressRegion": "DL",
        "addressCountry": "IN"
      },
      "contactPoint": {
        "@type": "ContactPoint",
        "contactType": "customer service",
        "email": "hello@citiviser.com",
        "areaServed": "IN",
        "availableLanguage": ["en", "hi"]
      }
    },
    {
      "@type": "BreadcrumbList",
      "itemListElement": [
        { "@type": "ListItem", "position": 1, "name": "Home", "item": "https://citiviser.vercel.app/" },
        { "@type": "ListItem", "position": 2, "name": "Venues", "item": "https://citiviser.vercel.app/venues" }
      ]
    },
    {
      "@type": "FAQPage",
      "@id": "https://citiviser.vercel.app/#faq",
      "mainEntity": [
        {
          "@type": "Question",
          "name": "What is an AI-verified venue on Citiviser?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "Citiviser uses AI technology to verify the authenticity, amenities, and location of every farmhouse, banquet hall, and resort to prevent fraud and ensure trust before you book."
          }
        },
        {
          "@type": "Question",
          "name": "Can I book a farmhouse using UPI?",
          "acceptedAnswer": {
            "@type": "Answer",
            "text": "Yes, Citiviser allows you to securely book verified event spaces and stays across India by paying just 20% upfront via UPI directly to the host."
          }
        }
      ]
    }
  ]
};

// ── 5. LIVE DATABASE FETCHING ───────────────────────────────────────────────
async function getHomepageVenues() {
  try {
    const venuesRef = adminDb.collection("venues").where("status", "==", "active").where("aiVerified", "==", true);
    const [farmhouseSnap, premiumSnap] = await Promise.all([
      venuesRef.where("category", "==", "farmhouse").limit(6).get(),
      venuesRef.where("category", "==", "stays").limit(6).get()
    ]);
    const farmhouses = farmhouseSnap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
    const premiumStays = premiumSnap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
    return { farmhouses, premiumStays };
  } catch (error) {
    console.error("Error fetching venues:", error);
    return { farmhouses: [], premiumStays: [] };
  }
}

// ── 6. ACCESSIBLE CAROUSEL COMPONENT ────────────────────────────────────────
function VenueCarousel({ title, venues }: { title: string, venues: Venue[] }) {
  if (!venues || venues.length === 0) return null;
  return (
    <section className="mt-8 mb-4" aria-labelledby={`carousel-${title.replace(/\s+/g, '-').toLowerCase()}`}>
      <div className="flex justify-between items-center px-4 sm:px-6 mb-4">
        <h2 id={`carousel-${title.replace(/\s+/g, '-').toLowerCase()}`} className="text-xl font-semibold text-gray-900">{title}</h2>
      </div>
      <div className="flex overflow-x-auto gap-4 px-4 sm:px-6 pb-4 snap-x snap-mandatory no-scrollbar" role="list">
        {venues.map((venue) => (
          <div key={venue.id} role="listitem" className="min-w-[85vw] sm:min-w-[320px] snap-center group block flex-shrink-0">
            <Link href={`/venues/${venue.id}`} className="block cursor-pointer" aria-label={`View details for ${venue.propertyName} in ${venue.city}`}>
              <article className="relative aspect-square w-full rounded-2xl overflow-hidden bg-gray-200 mb-3">
                <Image 
                  // 🔴 FIXED: Using venue.coverImage instead of venue.imageUrl
                  src={venue.coverImage || "https://images.unsplash.com/photo-1510798831971-661eb04b3739?w=800&q=80"}
                  alt={`AI Verified ${venue.category} in ${venue.city}: ${venue.propertyName}`} 
                  fill
                  sizes="(max-width: 640px) 85vw, 320px"
                  className="object-cover group-hover:scale-105 transition-transform duration-500" 
                />
                <div className="absolute top-3 left-3 bg-white/95 backdrop-blur-md px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 shadow-md">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#F26B21] animate-pulse"></span>
                  <span className="text-[10px] font-black tracking-wide text-gray-900 uppercase">AI Verified</span>
                </div>
              </article>
              <div className="flex justify-between items-start">
                <div className="pr-2">
                  {/* 🔴 FIXED: Using venue.propertyName instead of venue.title */}
                  <h3 className="font-semibold text-gray-900 text-[15px] line-clamp-1">{venue.propertyName}</h3>
                  <p className="text-gray-500 text-[14px] mt-0.5 line-clamp-1">{venue.city}, {venue.state}</p>
                </div>
                <span className="text-[14px] font-semibold text-gray-900 flex-shrink-0" aria-label={`Rating: ${venue.rating || "New"}`}>
                  ★ {venue.rating || "New"}
                </span>
              </div>
              {/* 🔴 FIXED: Using venue.priceUnit instead of venue.priceType */}
              <p className="mt-1.5 text-[15px]"><span className="font-semibold text-gray-900">₹{venue.price}</span> <span className="text-gray-900">per {venue.priceUnit || "event"}</span></p>
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}

// ── 7. MAIN PAGE ────────────────────────────────────────────────────────────
export default async function HomePage() {
  const { farmhouses, premiumStays } = await getHomepageVenues();

  return (
    <main className="min-h-screen bg-white pb-28">
      <PWAInstallBanner />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* HEADER: Search */}
      <header className="sticky top-0 z-40 bg-white px-4 pt-4 pb-3 shadow-sm">
        <Link href="/search" aria-label="Search for venues and stays" className="w-full flex items-center gap-4 bg-white border border-gray-200 rounded-full px-5 py-3 shadow-[0_3px_10px_rgb(0,0,0,0.08)]">
          <svg className="w-5 h-5 text-gray-800" aria-hidden="true" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <div className="flex flex-col items-start">
            <span className="text-sm font-bold text-gray-900">Find venues or stays...</span>
            <span className="text-[11px] text-gray-500 font-medium">Any dates • Add guests</span>
          </div>
        </Link>
      </header>

      {/* CATEGORIES */}
      <nav aria-label="Property Categories" className="bg-white border-b border-gray-100 px-4 py-3">
        <div className="flex gap-6 overflow-x-auto no-scrollbar pb-2 snap-x" role="tablist">
          <Link href="/venues?category=farmhouse" role="tab" aria-selected="true" className="flex flex-col items-center gap-2 min-w-max snap-start group pb-2 border-b-2 border-[#0A4D92]">
            <span className="text-xs font-semibold text-[#0A4D92]">Farmhouses</span>
          </Link>
          <Link href="/venues?category=stays" role="tab" aria-selected="false" className="flex flex-col items-center gap-2 min-w-max snap-start group pb-2 border-b-2 border-transparent">
            <span className="text-xs font-medium text-gray-500">Premium Stays</span>
          </Link>
          <Link href="/venues?category=banquet" role="tab" aria-selected="false" className="flex flex-col items-center gap-2 min-w-max snap-start group pb-2 border-b-2 border-transparent">
            <span className="text-xs font-medium text-gray-500">Banquet Halls</span>
          </Link>
        </div>
      </nav>

      {/* LIVE DATA CAROUSELS */}
      {farmhouses.length === 0 && premiumStays.length === 0 ? (
        <div className="flex flex-col items-center justify-center pt-20 px-6 text-center min-h-[40vh]" role="status" aria-live="polite">
          <h3 className="text-lg font-semibold text-gray-900">No venues available yet</h3>
          <p className="text-gray-500 mt-2">We are currently verifying exclusive properties.</p>
        </div>
      ) : (
        <>
          <VenueCarousel title="Popular Farmhouses" venues={farmhouses} />
          <VenueCarousel title="Verified Premium Stays" venues={premiumStays} />
        </>
      )}

      {/* ── AEO, VEO & E-E-A-T CONTENT SECTION ── */}
      <footer className="px-6 pt-12 pb-8 bg-gray-50 mt-8 border-t border-gray-100">
        <div className="max-w-7xl mx-auto">
          <h2 className="text-xl font-bold text-gray-900 mb-3">Book Verified Event Spaces Across India</h2>
          <p className="text-sm text-gray-600 mb-6 leading-relaxed">
            Citiviser is India's first AI-governed marketplace for event venues. Whether you are searching for a private farmhouse in Jaipur, a corporate retreat in Indore, or a premium banquet hall, every property is strictly AI-verified to prevent fraud. Book safely with our UPI-first payment system and zero hidden platform fees.
          </p>
          
          <div className="grid grid-cols-2 gap-4 border-t border-gray-200 pt-6">
            <div>
              <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider mb-2">Company</h3>
              <ul className="space-y-2 text-xs text-gray-500">
                <li><Link href="/about" aria-label="About Citiviser">About Citiviser</Link></li>
                <li><Link href="/trust" aria-label="Trust and Verification">Trust & AI Verification</Link></li>
                <li><Link href="/host" aria-label="List your property">List Your Property</Link></li>
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-bold text-gray-900 uppercase tracking-wider mb-2">Support</h3>
              <ul className="space-y-2 text-xs text-gray-500">
                <li><a href="mailto:hello@citiviser.com" aria-label="Email support">hello@citiviser.com</a></li>
                <li>New Delhi, DL, India</li>
                <li><Link href="/terms" aria-label="Terms and Privacy Policy">Terms & Privacy</Link></li>
              </ul>
            </div>
          </div>
          <p className="text-[10px] text-gray-400 mt-8 text-center">© {new Date().getFullYear()} Citiviser Technologies. All rights reserved.</p>
        </div>
      </footer>

      {/* BOTTOM NAV */}
      <nav aria-label="Mobile Navigation" className="fixed bottom-0 w-full bg-white border-t border-gray-200 px-6 py-3 flex justify-between items-center z-50 pb-safe">
        <Link href="/" aria-label="Explore Home" className="flex flex-col items-center gap-1">
          <span className="text-[10px] font-semibold text-[#F26B21]">Explore</span>
        </Link>
        <Link href="/saved" aria-label="View Saved Venues" className="flex flex-col items-center gap-1">
          <span className="text-[10px] font-medium text-gray-500">Saved</span>
        </Link>
        <Link href="/bookings" aria-label="View Your Bookings" className="flex flex-col items-center gap-1">
          <span className="text-[10px] font-medium text-gray-500">Bookings</span>
        </Link>
        <Link href="/profile" aria-label="View Profile" className="flex flex-col items-center gap-1">
          <span className="text-[10px] font-medium text-gray-500">Profile</span>
        </Link>
      </nav>
    </main>
  );
}

