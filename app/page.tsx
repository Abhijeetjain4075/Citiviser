// app/page.tsx — Citiviser | Signature Premium Homepage
// ─────────────────────────────────────────────────────────────────────────────
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

// Backend & Types
import { adminDb } from "@/lib/firebaseAdmin";
import type { Venue, Blog } from "@/types";

// UI Components
import BottomNav from "@/components/BottomNav";
import PWAInstallBanner from "@/components/PWAInstallBanner";
import RecentlyViewedBar from "@/components/RecentlyViewedBar";
import PersonalizedFeed from "@/components/PersonalizedFeed";
import VenueCard from "@/components/VenueCard"; 
import BlogCard from "@/components/BlogCard";

// ============================================================================
// 1. GLOBAL CONFIGURATION & PERFORMANCE
// ============================================================================
export const revalidate = 60; // ISR: Edge cache refreshes every 60 seconds
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.com";

// ============================================================================
// 2. EXTREME SEO & E-E-A-T METADATA
// ============================================================================
export const metadata: Metadata = {
  title: "Citiviser | Premium Event Venues & Stays Across India",
  description: "India's smartest AI-governed marketplace for verified banquet halls, farmhouses, and event spaces. Zero commission. Direct owner contact.",
  keywords: ["venue booking india", "banquet hall booking", "farmhouse booking india", "wedding venue india", "zero commission venues"],
  authors: [{ name: "Citiviser Network", url: `${BASE_URL}/about` }],
  creator: "Citiviser Platform",
  publisher: "Citiviser India",
  category: "Events & Travel",
  alternates: { canonical: BASE_URL }, 
  openGraph: {
    title: "Citiviser — Discover India's Best Venues",
    description: "AI-verified venues across India. 0% commission. Direct booking.",
    url: BASE_URL,
    siteName: "Citiviser",
    type: "website",
    locale: "en_IN",
    images: [{ url: `${BASE_URL}/og-home.jpg`, width: 1200, height: 630, alt: "Citiviser — Verified Venues Across India" }],
  },
  twitter: { card: "summary_large_image", creator: "@citiviser" },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
};
    // ============================================================================
// 3. STATIC DATA DICTIONARIES (Fail-safes)
// ============================================================================
const STATS = [
  { value: "500+", label: "Premium Venues" },
  { value: "0%", label: "Platform Fees" },
  { value: "100%", label: "AI Verified" },
];

const FAQS = [
  { q: "How is Citiviser different from other platforms?", a: "We charge zero commission. You deal directly with AI-verified property owners, ensuring you get the absolute best B2B pricing without middleman markups." },
  { q: "What does AI-Verified mean?", a: "Before a listing goes live, our system cross-checks property photos, geolocation, and host reliability to eliminate scams and fake listings." },
  { q: "How does the payment process work?", a: "You pay a secure 20% advance via UPI to lock your date instantly. The remaining 80% is paid directly to the venue owner on the day of your event." },
];

const DUMMY_VENUES: Partial<Venue>[] = [
  { id: "d1", slug: "royal-farmhouse-jaipur", propertyName: "The Royal Farmhouse", city: "Jaipur", state: "Rajasthan", category: "Farmhouse", capacity: 500, price: 85000, priceUnit: "day", rating: 4.9, aiVerified: true, coverImage: "https://images.unsplash.com/photo-1464146072230-91cabc968266?w=800&q=80&fit=crop", amenities: ["Pool", "Lawn"] },
  { id: "d2", slug: "grandeur-banquet-delhi", propertyName: "Grandeur Banquet Hall", city: "New Delhi", state: "Delhi", category: "Banquet Hall", capacity: 1000, price: 120000, priceUnit: "day", rating: 4.8, aiVerified: true, coverImage: "https://images.unsplash.com/photo-1519167758481-83f550bb49b3?w=800&q=80&fit=crop", amenities: ["AC", "Valet"] },
];

// ============================================================================
// 4. DATA FETCHING (Secure Admin DB with Fallbacks)
// ============================================================================
async function getFeaturedVenues(): Promise<Venue[]> {
  try {
    const snap = await adminDb.collection("venues").where("status", "==", "active").orderBy("bookingCount", "desc").limit(6).get();
    if (snap.empty) return [];
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
  } catch (error) { 
    console.error("Firebase Venue Fetch Error:", error); 
    return []; 
  }
}

async function getLatestBlogs(): Promise<Blog[]> {
  try {
    const snap = await adminDb.collection("blogs").where("status", "==", "published").orderBy("publishedAt", "desc").limit(3).get();
    if (snap.empty) return [];
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Blog));
  } catch (error) { 
    console.error("Firebase Blog Fetch Error:", error);
    return []; 
  }
}
// ============================================================================
// 5. MAIN PAGE COMPONENT
// ============================================================================
export default async function HomePage() {
  // Parallel fetching for maximum speed
  const [venues, blogs] = await Promise.all([getFeaturedVenues(), getLatestBlogs()]);
  
  // Logic: Use real data if we have at least 2 venues, otherwise inject beautiful dummy data
  const displayVenues = venues.length >= 2 ? venues : (DUMMY_VENUES as unknown as Venue[]);

  // ------------------------------------------------------------------------
  // AEO/GEO BRAIN: Dynamic JSON-LD injection for Google SGE & ChatGPT
  // ------------------------------------------------------------------------
  const JSON_LD = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${BASE_URL}/#organization`,
        "name": "Citiviser",
        "url": BASE_URL,
        "logo": `${BASE_URL}/logo.png`,
        "description": "India's premium zero-commission venue booking marketplace."
      },
      {
        "@type": "WebSite",
        "@id": `${BASE_URL}/#website`,
        "url": BASE_URL,
        "name": "Citiviser",
        "potentialAction": {
          "@type": "SearchAction",
          "target": `${BASE_URL}/venues?q={search_term_string}`,
          "query-input": "required name=search_term_string"
        }
      },
      {
        "@type": "ItemList",
        "name": "Top Rated AI-Verified Event Venues in India",
        "itemListElement": displayVenues.map((v, index) => ({
          "@type": "ListItem",
          "position": index + 1,
          "url": `${BASE_URL}/venues/${v.slug || v.id}`,
          "name": v.propertyName
        }))
      },
      {
        "@type": "FAQPage",
        "mainEntity": FAQS.map(faq => ({
          "@type": "Question",
          "name": faq.q,
          "acceptedAnswer": { "@type": "Answer", "text": faq.a }
        }))
      }
    ]
  };
    return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />

      <main className="bg-[#FAFAFA] min-h-screen pb-28 font-sans selection:bg-[#F26B21] selection:text-white">
        
        {/* Extreme SEO: Mandatory Invisible H1 */}
        <h1 className="sr-only">Citiviser: Book verified banquets, farmhouses, and stays across India with zero commission.</h1>
        <PWAInstallBanner />

        {/* 1. BESPOKE HERO SECTION */}
        <header className="px-5 pt-12 pb-8 bg-white rounded-b-[2.5rem] shadow-[0_4px_20px_rgba(0,0,0,0.03)] border-b border-gray-100">
          <p className="text-[13px] font-bold text-gray-500 tracking-wide uppercase mb-2">Premium Event Concierge</p>
          <h2 className="text-[32px] font-black text-[#0A4D92] tracking-tight leading-[1.15] mb-6">
            Where are we <br /> <span className="text-[#F26B21]">celebrating</span> today?
          </h2>
          
          <Link href="/search" className="flex items-center gap-3 bg-[#FAFAFA] border border-gray-200 p-4 rounded-2xl w-full hover:border-[#0A4D92]/30 hover:shadow-md transition-all duration-300 group" aria-label="Search for venues">
            <svg className="w-5 h-5 text-gray-400 group-hover:text-[#0A4D92] transition-colors" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>
            <div className="flex flex-col">
              <span className="text-[15px] font-black text-gray-900 leading-tight">Find a venue</span>
              <span className="text-[12px] font-semibold text-gray-500">Search by city, name, or style...</span>
            </div>
          </Link>
        </header>

        <RecentlyViewedBar />
        <PersonalizedFeed />

        {/* 2. BENTO BOX CATEGORIES */}
        <section className="px-5 mt-8" aria-labelledby="collections-heading">
          <div className="flex items-end justify-between mb-4">
            <h3 id="collections-heading" className="text-[20px] font-black text-gray-900 tracking-tight">Curated Collections</h3>
            <Link href="/venues" className="text-[13px] font-bold text-[#0A4D92] hover:underline mb-1">View all</Link>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Link href="/venues?category=Wedding" className="col-span-2 relative h-[140px] rounded-[1.25rem] overflow-hidden group">
              <Image src="https://images.unsplash.com/photo-1519167758481-83f550bb49b3?w=800&q=80&fit=crop" alt="Weddings" fill sizes="(max-width: 768px) 100vw, 800px" className="object-cover group-hover:scale-105 transition-transform duration-700" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0A4D92]/90 via-black/20 to-transparent" />
              <div className="absolute bottom-4 left-4">
                <p className="text-white font-black text-[22px] leading-tight">Grand Weddings</p>
                <p className="text-white/80 text-[12px] font-bold tracking-wide">Top Rated Venues</p>
              </div>
            </Link>
            <Link href="/venues?category=Corporate" className="relative h-[110px] rounded-[1.25rem] overflow-hidden group">
              <Image src="https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=400&q=80&fit=crop" alt="Corporate" fill sizes="50vw" className="object-cover group-hover:scale-105 transition-transform duration-700" />
              <div className="absolute inset-0 bg-black/40 group-hover:bg-black/30 transition-colors" />
              <p className="absolute bottom-3 left-3 text-white font-black text-[15px]">Corporate</p>
            </Link>
            <Link href="/venues?category=Rooftop" className="relative h-[110px] rounded-[1.25rem] overflow-hidden group">
              <Image src="https://images.unsplash.com/photo-1519741497674-611481863552?w=400&q=80&fit=crop" alt="Rooftops" fill sizes="50vw" className="object-cover group-hover:scale-105 transition-transform duration-700" />
              <div className="absolute inset-0 bg-black/40 group-hover:bg-black/30 transition-colors" />
              <p className="absolute bottom-3 left-3 text-white font-black text-[15px]">Rooftops</p>
            </Link>
          </div>
        </section>

        {/* 3. PREMIUM VENUE FEED */}
        <section className="px-5 mt-10" aria-labelledby="trending-heading">
          <h3 id="trending-heading" className="text-[20px] font-black text-gray-900 tracking-tight mb-5">Trending Properties</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {displayVenues.map((v, i) => (
              <VenueCard key={v.id} venue={v} priority={i < 2} />
            ))}
          </div>
        </section>

        {/* 4. TRUST BLOCK */}
        <section className="mx-5 mt-14 bg-[#0A4D92] rounded-[2rem] p-8 text-white relative overflow-hidden shadow-2xl shadow-[#0A4D92]/20">
          <div className="absolute -top-16 -right-16 w-64 h-64 bg-white/5 rounded-full blur-3xl" aria-hidden="true" />
          <div className="relative z-10">
            <h3 className="text-[36px] font-black mb-8 leading-[1.1] tracking-tight">Zero <br/> Commission. <br/> <span className="text-[#F26B21]">Full Control.</span></h3>
            <div className="space-y-5">
              {STATS.map(s => (
                <div key={s.label} className="border-t border-white/20 pt-3">
                  <p className="text-[28px] font-black leading-none mb-1">{s.value}</p>
                  <p className="text-[11px] font-bold text-white/70 uppercase tracking-widest">{s.label}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. FAQ (AEO OPTIMIZED) */}
        <section className="px-5 mt-14 mb-10" aria-labelledby="faq-heading">
          <h3 id="faq-heading" className="text-[20px] font-black text-gray-900 tracking-tight mb-5">How it works</h3>
          <div className="space-y-3">
            {FAQS.map(faq => (
              <details key={faq.q} className="bg-white border border-gray-100 p-5 rounded-[1.25rem] group cursor-pointer hover:border-[#0A4D92]/20">
                <summary className="font-black text-[14px] text-gray-900 list-none flex justify-between items-center outline-none">
                  {faq.q}
                  <span className="text-[#F26B21] font-black text-lg group-open:rotate-45 transition-transform duration-300">+</span>
                </summary>
                <p className="text-[13px] font-semibold text-gray-500 mt-3 border-t border-gray-50 pt-3">{faq.a}</p>
              </details>
            ))}
          </div>
        </section>

      </main>
      <BottomNav />
    </>
  );
        }
