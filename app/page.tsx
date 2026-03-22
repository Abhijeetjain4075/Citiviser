/**
 * CITIVISER | CORE HOMEPAGE ARCHITECTURE (V3.0 - MASTER)
 * ─────────────────────────────────────────────────────────────────────────────
 * Fix Applied: Removed local Navbar/Footer/Overlays to prevent layout.tsx duplication.
 * Tech Stack: Next.js 15+ (App Router), TypeScript (Strict), Firebase Admin
 * Engine Optimizations: Edge ISR, React Cache Deduping, Semantic HTML5
 * Intelligence: AEO/GEO JSON-LD Graph, VEO Priority Loading, E-E-A-T Metadata
 * ─────────────────────────────────────────────────────────────────────────────
 */

import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";

// --- CORE BACKEND & TYPES ---
import { adminDb } from "@/lib/firebaseAdmin";
import type { Venue, Blog } from "@/types";

// --- RANK ENGINE (Dynamic SEO & Performance) ---
import { generateRankMetadata, compressPayload } from "@/lib/rankEngine";

// --- VERIFIED COMPONENTS ---
import HeroSection from "@/components/HeroSection";
import VenueCard from "@/components/VenueCard";
import BlogCard from "@/components/BlogCard";
import PWAInstallBanner from "@/components/PWAInstallBanner";
import RecentlyViewedBar from "@/components/RecentlyViewedBar";
import PersonalizedFeed from "@/components/PersonalizedFeed";

// --- GLOBAL SETTINGS ---
export const revalidate = 60; // ISR: Regenerates static cache at the edge every 60s
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.com";

// --- MAXIMUM SEO / AEO / EEAT ENGINE ---
// Uses rankEngine to generate the perfect baseline without conflicting with layout.tsx
export const metadata: Metadata = generateRankMetadata({
  title: "Citiviser | Book Verified Event Spaces & Premium Stays in India",
  description: "Citiviser is India's premier AI-governed marketplace for verified banquets, farmhouses, and resorts. We offer zero commission and direct-to-host UPI bookings.",
  urlPath: "",
  keywords: ["Citiviser", "venue booking India", "zero commission venues", "verified banquets", "farmhouse booking", "B2B event spaces", "wedding venues"],
});

// --- PERFECTED DATA LOGIC (React Cached & Parallelized) ---
// React `cache` ensures if layout.tsx or other components request this data, it only hits Firebase ONCE.
const fetchMasterData = cache(async () => {
  try {
    const [venueSnap, blogSnap, vCountSnap, bCountSnap] = await Promise.all([
      adminDb.collection("venues")
        .where("status", "==", "active")
        .orderBy("bookingCount", "desc") // AEO: Ranks "most booked" for AI recommendations
        .limit(8)
        .get(),
      adminDb.collection("blogs")
        .where("status", "==", "published")
        .orderBy("publishedAt", "desc")
        .limit(3)
        .get(),
      adminDb.collection("venues").where("status", "==", "active").count().get(),
      adminDb.collection("bookings").count().get()
    ]);

    const rawVenues = venueSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Venue));
    const rawBlogs = blogSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Blog));

    // 🌟 GHO (Green Hosting Optimization): Deep-clean the payload to save bandwidth!
    return { 
      venues: compressPayload(rawVenues) || [], 
      blogs: compressPayload(rawBlogs) || [],
      venueCount: vCountSnap.data().count || 0,
      bookingCount: bCountSnap.data().count || 0
    };
  } catch (error) {
    console.error("Critical Firestore Fetch Error:", error);
    return { venues: [], blogs: [], venueCount: 0, bookingCount: 0 }; // Failsafe
  }
});

// --- PAGE COMPONENT ---
export default async function HomePage() {
  const { venues, blogs, venueCount, bookingCount } = await fetchMasterData();

  // ------------------------------------------------------------------------
  // AEO/GEO Schema Graph: Feeds direct data to ChatGPT, Claude, and SGE
  // Note: Root Organization/WebSite schema is already in layout.tsx!
  // ------------------------------------------------------------------------
  const jsonLd = venues.length > 0 ? {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "name": "Top AI-Verified Venues in India",
    "description": "A curated list of the most popular and verified event venues in India on Citiviser.",
    "itemListElement": venues.map((v: any, i: number) => ({
      "@type": "ListItem",
      "position": i + 1,
      "url": `${BASE_URL}/venues/${v.slug || v.id}`,
      "name": v.propertyName
    }))
  } : null;

  return (
    <>
      {/* 1. KNOWLEDGE GRAPH INJECTION (Item List Only) */}
      {jsonLd && (
        <script 
          type="application/ld+json" 
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} 
        />
      )}

      {/* OVERLAYS AND NAVBAR ARE HANDLED BY LAYOUT.TSX */}
      
      <main className="min-h-screen bg-slate-50/30 selection:bg-[#F26B21] selection:text-white">
        
        {/* Semantic H1 for Crawlers (E-E-A-T Architecture) */}
        <h1 className="sr-only">Citiviser: India's AI-Verified Venue Marketplace for Stays, Banquets, and Weddings</h1>

        <PWAInstallBanner />
        
        {/* HERO (VEO Optimized & Type-Safe) */}
        <HeroSection venueCount={venueCount} bookingCount={bookingCount} />

        {/* INTERACTIVE TRACKING BAR */}
        <div className="max-w-7xl mx-auto px-4 -mt-10 relative z-30">
          <RecentlyViewedBar />
        </div>

        {/* PERSONALIZED FEED (AI Engine) */}
        <section className="max-w-7xl mx-auto px-4 py-16" aria-label="Personalized Recommendations">
          <PersonalizedFeed />
        </section>

        {/* PRIMARY MARKETPLACE FEED */}
        <section className="max-w-7xl mx-auto px-4 py-10" id="explore" aria-labelledby="explore-heading">
          <div className="flex items-end justify-between mb-10">
            <div>
              <p className="text-[#F26B21] font-black text-xs uppercase tracking-[0.2em] mb-2">Verified Selection</p>
              <h2 id="explore-heading" className="text-3xl font-black text-slate-900 tracking-tighter">Handpicked Properties</h2>
            </div>
            <Link href="/venues" className="text-sm font-bold text-[#0A4D92] hover:underline decoration-2 underline-offset-4" aria-label="Explore all verified venues">
              Explore All Venues →
            </Link>
          </div>

          {venues.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
              {venues.map((venue: any, index: number) => (
                <VenueCard 
                  key={venue.id} 
                  venue={venue} 
                  priority={index < 4} // VEO: Forces browser to download top 4 images immediately (Crucial for LCP)
                />
              ))}
            </div>
          ) : (
            <div className="w-full py-24 bg-white rounded-[2.5rem] border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-center px-10">
              <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-4">
                <svg className="w-8 h-8 text-slate-300" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" /></svg>
              </div>
              <h3 className="text-lg font-black text-slate-900">Curating New Properties</h3>
              <p className="text-sm text-slate-400 mt-2 max-w-sm">Our AI is currently verifying fresh venues. Check back in a few minutes!</p>
            </div>
          )}
        </section>

        {/* EDITORIAL SECTION (EEAT Builder) */}
        {blogs.length > 0 && (
          <section className="bg-white py-24 border-y border-slate-100" aria-labelledby="journal-heading">
            <div className="max-w-7xl mx-auto px-4">
              <div className="text-center mb-16">
                <h2 id="journal-heading" className="text-3xl font-black text-slate-900 tracking-tighter mb-4 uppercase italic">The Citiviser Journal</h2>
                <div className="h-1 w-20 bg-[#F26B21] mx-auto rounded-full" aria-hidden="true" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-10">
                {blogs.map((blog: any) => (
                  <BlogCard key={blog.id} blog={blog} />
                ))}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* FOOTER AND AI ASSISTANT ARE HANDLED BY LAYOUT.TSX */}
    </>
  );
            }
