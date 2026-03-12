import type { Metadata } from "next";
import Link from "next/link";
import { adminDb } from "@/lib/firebaseAdmin";
import PWAInstallBanner from "@/components/PWAInstallBanner";
import type { Venue } from "@/types";

export const dynamic = "force-dynamic";

// ── 1. NATIONWIDE SEO, AEO & GEO METADATA ───────────────────────────────────
export const metadata: Metadata = {
  title: "Citiviser — Verified Event Spaces & Premium Stays in India",
  description: "Discover and reserve India's finest, AI-verified event venues, farmhouses, and premium stays. Absolute trust, transparent pricing, and zero commission.",
  keywords: ["event spaces India", "book farmhouse", "verified banquet halls", "premium stays", "AI verified venues", "Citiviser"],
  alternates: { canonical: "https://citiviser.vercel.app" },
  openGraph: {
    title: "Citiviser | Verified Event Spaces & Stays",
    description: "Book India's most trusted venues and stays with absolute confidence.",
    url: "https://citiviser.vercel.app",
    siteName: "Citiviser",
    type: "website",
    locale: "en_IN",
    images: [{ url: "https://citiviser.vercel.app/og-home.jpg", width: 1200, height: 630, alt: "Citiviser Venues" }],
  },
};

// ── 2. JSON-LD STRUCTURED DATA (Google Rich Snippets) ───────────────────────
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "ReservationPackage",
  "name": "Citiviser - Verified Venues & Stays",
  "description": "India's premier booking platform for AI-verified event spaces, farmhouses, and premium stays.",
  "provider": {
    "@type": "Organization",
    "name": "Citiviser",
    "logo": "https://citiviser.vercel.app/android-chrome-192x192.png"
  },
  "areaServed": "IN"
};

// ── 3. DATA FETCHING ────────────────────────────────────────────────────────
async function getFeaturedVenues(): Promise<Venue[]> {
  try {
    const snap = await adminDb.collection("venues").where("status", "==", "active").where("aiVerified", "==", true).orderBy("bookingCount", "desc").limit(6).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
  } catch { return []; }
}

// ── 4. MAIN PAGE COMPONENT ──────────────────────────────────────────────────
export default async function HomePage() {
  const venues = await getFeaturedVenues();

  return (
    <main className="min-h-screen bg-white pb-28">
      <PWAInstallBanner />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* ── HEADER: Floating Search Pill ── */}
      <div className="sticky top-0 z-40 bg-white px-4 pt-4 pb-3 shadow-sm">
        <Link href="/venues" className="w-full flex items-center gap-4 bg-white border border-gray-200 rounded-full px-5 py-3 shadow-[0_3px_10px_rgb(0,0,0,0.08)] hover:shadow-md transition-shadow">
          <svg className="w-5 h-5 text-gray-800" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <div className="flex flex-col items-start">
            <span className="text-sm font-bold text-gray-900">Find venues or stays...</span>
            <span className="text-[11px] text-gray-500 font-medium">Any dates • Add guests</span>
          </div>
        </Link>
      </div>

      {/* ── CATEGORIES: Horizontal Scroll ── */}
      <div className="bg-white border-b border-gray-100 px-4 py-3">
        <div className="flex gap-6 overflow-x-auto no-scrollbar pb-2 snap-x">
          {/* Active Category */}
          <Link href="/venues?category=farmhouse" className="flex flex-col items-center gap-2 min-w-max snap-start group pb-2 border-b-2 border-[#0A4D92]">
            <svg className="w-6 h-6 text-[#0A4D92]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
            </svg>
            <span className="text-xs font-semibold text-[#0A4D92]">Farmhouses</span>
          </Link>
          
          {/* Inactive Categories */}
          {[
            { name: "Premium Stays", query: "stays", icon: "M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" },
            { name: "Banquet Halls", query: "banquet", icon: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" },
            { name: "Corporate", query: "corporate", icon: "M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" },
            { name: "Rooftops", query: "rooftop", icon: "M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z" }
          ].map((cat) => (
            <Link key={cat.name} href={`/venues?category=${cat.query}`} className="flex flex-col items-center gap-2 min-w-max snap-start group pb-2 border-b-2 border-transparent hover:border-gray-300 transition-colors">
              <svg className="w-6 h-6 text-gray-400 group-hover:text-gray-900 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={cat.icon} />
              </svg>
              <span className="text-xs font-medium text-gray-500 group-hover:text-gray-900 transition-colors">{cat.name}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* ── MAIN FEED: Edge-to-Edge Venue Cards ── */}
      <div className="px-5 pt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
        
        {/* Dummy Card 1 - Always shows so UI doesn't look empty */}
        <Link href="/venues/demo-1" className="group block cursor-pointer">
          <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-gray-200 mb-3">
            <img src="https://images.unsplash.com/photo-1510798831971-661eb04b3739?w=800&q=80" alt="Royal Heritage Villa" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
            
            <div className="absolute top-3 left-3 bg-white/95 backdrop-blur-md px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 shadow-md">
              <span className="w-1.5 h-1.5 rounded-full bg-[#F26B21] animate-pulse shadow-[0_0_8px_rgba(242,107,33,0.8)]"></span>
              <span className="text-[10px] font-black tracking-wide text-gray-900 uppercase">AI Verified</span>
            </div>

            <button className="absolute top-3 right-3 p-1.5 rounded-full hover:bg-white/20 transition-colors">
              <svg className="w-6 h-6 text-white drop-shadow-md" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
              </svg>
            </button>
          </div>
          <div className="flex justify-between items-start">
            <div>
              <h3 className="font-semibold text-gray-900 text-[15px]">Royal Heritage Villa</h3>
              <p className="text-gray-500 text-[14px] mt-0.5">Jaipur, Rajasthan</p>
              <p className="text-gray-500 text-[14px]">Up to 150 guests</p>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-[14px] font-semibold text-gray-900">★ 4.96</span>
            </div>
          </div>
          <p className="mt-1.5 text-[15px]"><span className="font-semibold text-gray-900">₹45,000</span> <span className="text-gray-900">event</span></p>
        </Link>

        {/* Dummy Card 2 */}
        <Link href="/venues/demo-2" className="group block cursor-pointer">
          <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-gray-200 mb-3">
            <img src="https://images.unsplash.com/photo-1519167758481-83f550bb49b3?w=800&q=80" alt="The Glasshouse Retreat" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
            <div className="absolute top-3 left-3 bg-white/95 backdrop-blur-md px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 shadow-md">
              <span className="w-1.5 h-1.5 rounded-full bg-[#F26B21] animate-pulse shadow-[0_0_8px_rgba(242,107,33,0.8)]"></span>
              <span className="text-[10px] font-black tracking-wide text-gray-900 uppercase">AI Verified</span>
            </div>
            <button className="absolute top-3 right-3 p-1.5 rounded-full hover:bg-white/20 transition-colors">
              <svg className="w-6 h-6 text-white drop-shadow-md" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
              </svg>
            </button>
          </div>
          <div className="flex justify-between items-start">
            <div>
              <h3 className="font-semibold text-gray-900 text-[15px]">The Glasshouse Retreat</h3>
              <p className="text-gray-500 text-[14px] mt-0.5">Pune, Maharashtra</p>
              <p className="text-gray-500 text-[14px]">Premium Stay</p>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-[14px] font-semibold text-gray-900">★ 4.85</span>
            </div>
          </div>
          <p className="mt-1.5 text-[15px]"><span className="font-semibold text-gray-900">₹12,500</span> <span className="text-gray-900">night</span></p>
        </Link>
      </div>

      {/* ── FIXED BOTTOM NAVIGATION BAR ── */}
      <div className="fixed bottom-0 w-full bg-white border-t border-gray-200 px-6 py-3 flex justify-between items-center z-50 pb-safe">
        <Link href="/" className="flex flex-col items-center gap-1">
          <svg className="w-6 h-6 text-[#F26B21]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <span className="text-[10px] font-semibold text-[#F26B21]">Explore</span>
        </Link>
        <Link href="/saved" className="flex flex-col items-center gap-1">
          <svg className="w-6 h-6 text-gray-400 hover:text-gray-900 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
          </svg>
          <span className="text-[10px] font-medium text-gray-500">Saved</span>
        </Link>
        <Link href="/bookings" className="flex flex-col items-center gap-1">
          <svg className="w-6 h-6 text-gray-400 hover:text-gray-900 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
          <span className="text-[10px] font-medium text-gray-500">Bookings</span>
        </Link>
        <Link href="/profile" className="flex flex-col items-center gap-1">
          <svg className="w-6 h-6 text-gray-400 hover:text-gray-900 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
          <span className="text-[10px] font-medium text-gray-500">Profile</span>
        </Link>
      </div>
    </main>
  );
}

