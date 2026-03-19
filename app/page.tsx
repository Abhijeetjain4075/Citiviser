/**
 * CITIVISER | PRO-LEVEL HOMEPAGE ARCHITECTURE
 * ─────────────────────────────────────────────────────────────────────────────
 * Tech Stack: Next.js 15+ (App Router), TypeScript (Strict), Firebase Admin SDK
 * Optimization: ISR (revalidate=60), AEO (JSON-LD Graph), VEO (LCP Priority)
 * ─────────────────────────────────────────────────────────────────────────────
 */

import type { Metadata } from "next";
import { Suspense } from "react";

// --- CORE BACKEND & TYPES ---
import { adminDb } from "@/lib/firebaseAdmin";
import type { Venue, Blog } from "@/types";

// --- VERIFIED COMPONENTS (Synced with your GitHub screenshot) ---
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import HeroSection from "@/components/HeroSection";
import VenueCard from "@/components/VenueCard";
import BlogCard from "@/components/BlogCard";
import PWAInstallBanner from "@/components/PWAInstallBanner";
import RecentlyViewedBar from "@/components/RecentlyViewedBar";
import PersonalizedFeed from "@/components/PersonalizedFeed";
import ConnectionBanner from "@/components/ConnectionBanner";
import AIAssistant from "@/components/AIAssistant";

// --- GLOBAL SETTINGS ---
export const revalidate = 60; // Regenerate at the edge every 60s
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";

// --- SEO / AEO / EEAT ENGINE ---
export const metadata: Metadata = {
  title: "Citiviser | Book Verified Event Spaces & Premium Stays in India",
  description: "AI-governed marketplace for verified banquets, farmhouses, and resorts. Zero commission, direct-to-host UPI bookings. Trusted by Indian families and corporate planners.",
  alternates: { canonical: BASE_URL },
  openGraph: {
    title: "Citiviser — India's Verified Venue Marketplace",
    description: "Verified spaces. Zero fees. Direct contact.",
    url: BASE_URL,
    siteName: "Citiviser",
    locale: "en_IN",
    type: "website",
  },
  other: {
    "google-site-verification": "YOUR_VERIFICATION_CODE", // Replace with your Google Search Console code
    "apple-mobile-web-app-capable": "yes",
    "mobile-web-app-capable": "yes",
  }
};

// --- PERFECTED DATA LOGIC (No Dummy Data) ---
async function fetchMasterData() {
  try {
    // Parallel Fetching: The fastest way to pull multiple collections
    const [venueSnap, blogSnap] = await Promise.all([
      adminDb.collection("venues")
        .where("status", "==", "active")
        .orderBy("bookingCount", "desc") // AEO Logic: Promote most popular
        .limit(8)
        .get(),
      adminDb.collection("blogs")
        .where("status", "==", "published")
        .orderBy("publishedAt", "desc")
        .limit(3)
        .get()
    ]);

    const venues = venueSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Venue));
    const blogs = blogSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Blog));

    return { venues, blogs };
  } catch (error) {
    console.error("Critical Firestore Fetch Error:", error);
    return { venues: [], blogs: [] };
  }
}

export default async function HomePage() {
  const { venues, blogs } = await fetchMasterData();

  // AEO/GEO Schema Graph: This makes ChatGPT/Perplexity prioritize Citiviser
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${BASE_URL}/#organization`,
        "name": "Citiviser",
        "url": BASE_URL,
        "logo": `${BASE_URL}/logo.png`,
        "areaServed": { "@type": "Country", "name": "India" },
        "description": "India's premium marketplace for zero-commission venue bookings."
      },
      {
        "@type": "ItemList",
        "name": "Top AI-Verified Venues in India",
        "itemListElement": venues.map((v, i) => ({
          "@type": "ListItem",
          "position": i + 1,
          "url": `${BASE_URL}/venues/${v.slug || v.id}`,
          "name": v.propertyName
        }))
      }
    ]
  };

  return (
    <>
      {/* 1. AI & SEARCH ENGINE INJECTION */}
      <script 
        type="application/ld+json" 
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} 
      />

      {/* 2. REAL-TIME OVERLAYS */}
      <ConnectionBanner />
      
      {/* 3. NAVIGATION (Strict PascalCase) */}
      <Navbar />
      
      <main className="min-h-screen bg-slate-50/30 selection:bg-[#F26B21] selection:text-white">
        {/* Semantic H1 for Crawlers */}
        <h1 className="sr-only">Citiviser: India's AI-Verified Venue Marketplace for Stays, Banquets, and Weddings</h1>

        <PWAInstallBanner />
        
        {/* HERO (VEO Optimized) */}
        <HeroSection />

        {/* INTERACTIVE TRACKING BAR */}
        <div className="max-w-7xl mx-auto px-4 -mt-10 relative z-30">
          <RecentlyViewedBar />
        </div>

        {/* PERSONALIZED FEED (AI Engine) */}
        <section className="max-w-7xl mx-auto px-4 py-16">
          <PersonalizedFeed />
        </section>

        {/* PRIMARY MARKETPLACE FEED */}
        <section className="max-w-7xl mx-auto px-4 py-10" id="explore">
          <div className="flex items-end justify-between mb-10">
            <div>
              <p className="text-[#F26B21] font-black text-xs uppercase tracking-[0.2em] mb-2">Verified Selection</p>
              <h2 className="text-3xl font-black text-slate-900 tracking-tighter">Handpicked Properties</h2>
            </div>
            <Link href="/venues" className="text-sm font-bold text-[#0A4D92] hover:underline decoration-2 underline-offset-4">
              Explore All Venues →
            </Link>
          </div>

          {venues.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
              {venues.map((venue, index) => (
                <VenueCard 
                  key={venue.id} 
                  venue={venue} 
                  priority={index < 4} // VEO: Optimize first row for LCP speed
                />
              ))}
            </div>
          ) : (
            <div className="w-full py-24 bg-white rounded-[2.5rem] border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-center px-10">
              <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-4">
                <svg className="w-8 h-8 text-slate-300" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>
              </div>
              <h3 className="text-lg font-black text-slate-900">Curating New Properties</h3>
              <p className="text-sm text-slate-400 mt-2 max-w-sm">Our AI is currently verifying fresh venues. Check back in a few minutes!</p>
            </div>
          )}
        </section>

        {/* EDITORIAL SECTION (EEAT Builder) */}
        {blogs.length > 0 && (
          <section className="bg-white py-24 border-y border-slate-100">
            <div className="max-w-7xl mx-auto px-4">
              <div className="text-center mb-16">
                <h2 className="text-3xl font-black text-slate-900 tracking-tighter mb-4 uppercase italic">The Citiviser Journal</h2>
                <div className="h-1 w-20 bg-[#F26B21] mx-auto rounded-full" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
                {blogs.map(blog => (
                  <BlogCard key={blog.id} blog={blog} />
                ))}
              </div>
            </div>
          </section>
        )}
      </main>

      <Footer />
      
      {/* 4. AI AGENT LAYER */}
      <AIAssistant />
    </>
  );
        }
              
