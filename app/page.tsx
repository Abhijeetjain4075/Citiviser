// app/page.tsx — Citiviser | Signature Homepage
// ─────────────────────────────────────────────────────────────────────────────
// Architecture:
//   • Server Component — ISR (revalidate = 60s) for instant loads + fresh data
//   • Unique UI: "Premium Event Concierge" aesthetic (No Airbnb clone layouts)
//   • Semantic HTML5 + AEO/GEO Optimized Architecture
//   • Full dynamic JSON-LD graph for Google SGE, Perplexity, and ChatGPT
// ─────────────────────────────────────────────────────────────────────────────

import type { Metadata }                  from "next";
import Image                              from "next/image";
import Link                               from "next/link";

import { adminDb }                        from "@/lib/firebaseAdmin";
import BottomNav                          from "@/components/BottomNav";
import PersonalizedFeed                   from "@/components/PersonalizedFeed";
import RecentlyViewedBar                  from "@/components/RecentlyViewedBar";
import PWAInstallBanner                   from "@/components/PWAInstallBanner";
import BlogCard                           from "@/components/BlogCard";

// ⚠️ NOTE: You will need to rename your AirbnbVenueCardWrapper component to CitiviserPremiumCard
import { CitiviserPremiumCard }           from "@/components/CitiviserPremiumCard"; 
import type { Venue, Blog }               from "@/types";

export const revalidate = 60; // ISR: Ultra-fast TTFB

// ═══════════════════════════════════════════════════════════════════════════════
// 1. SEO METADATA (AEO / GEO / E-E-A-T)
// ═══════════════════════════════════════════════════════════════════════════════
export const metadata: Metadata = {
  title:       "Citiviser | Premium Event Venues & Stays Across India",
  description: "India's smartest marketplace for verified banquet halls, farmhouses, and event spaces. Zero commission. Direct owner contact. Book with confidence.",
  keywords: ["venue booking india", "banquet hall booking", "farmhouse booking india", "wedding venue india", "event space india"],
  authors: [{ name: "Citiviser Network" }],
  category: "Events & Travel",
  alternates: { canonical: "https://citiviser.com" }, // Update with your real domain
  openGraph: {
    title:       "Citiviser — Discover India's Best Venues",
    description: "AI-verified venues across India. 0% commission.",
    url:         "https://citiviser.com",
    siteName:    "Citiviser",
    type:        "website",
    locale:      "en_IN",
  },
  twitter: { card: "summary_large_image" },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
};

// ═══════════════════════════════════════════════════════════════════════════════
// 2. STATIC ASSETS & TRUST DATA
// ═══════════════════════════════════════════════════════════════════════════════
const STATS = [
  { value: "500+", label: "Premium Venues" },
  { value: "0%",   label: "Platform Fees" },
  { value: "PAN",  label: "India Presence" },
];

const FAQS = [
  { q: "How is Citiviser different from other platforms?", a: "We charge zero commission. You deal directly with verified property owners, ensuring you get the absolute best B2B pricing without middleman markups." },
  { q: "What does AI-Verified mean?", a: "Before listing, our system verifies the property's photos, location, and host reliability to eliminate scams and fake listings." },
  { q: "Do I pay Citiviser to book?", a: "No. You pay the venue directly based on their standard booking policies." },
];

// Fallback Data if Firestore is empty
const DUMMY: Partial<Venue>[] = [
  { id: "d1", slug: "royal-farmhouse", propertyName: "Royal Farmhouse", city: "Jaipur", category: "Farmhouse", capacity: 500, price: 85000, rating: 4.9, aiVerified: true, coverImage: "https://images.unsplash.com/photo-1464146072230-91cabc968266?w=800&q=80&fit=crop", images: [] },
  { id: "d2", slug: "grandeur-banquet", propertyName: "Grandeur Banquet Hall", city: "Lucknow", category: "Banquet Hall", capacity: 1000, price: 120000, rating: 4.8, aiVerified: true, coverImage: "https://images.unsplash.com/photo-1519167758481-83f550bb49b3?w=800&q=80&fit=crop", images: [] },
];

// ═══════════════════════════════════════════════════════════════════════════════
// 3. SECURE DATA FETCHING
// ═══════════════════════════════════════════════════════════════════════════════
async function getFeaturedVenues(): Promise<Venue[]> {
  try {
    const snap = await adminDb.collection("venues").where("status", "==", "active").orderBy("bookingCount", "desc").limit(6).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
  } catch (error) { return []; }
}

async function getLatestBlogs(): Promise<Blog[]> {
  try {
    const snap = await adminDb.collection("blogs").where("status", "==", "published").orderBy("publishedAt", "desc").limit(3).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Blog));
  } catch { return []; }
      }
// ═══════════════════════════════════════════════════════════════════════════════
// 4. MAIN PAGE COMPONENT
// ═══════════════════════════════════════════════════════════════════════════════
export default async function HomePage() {
  const [venues, blogs] = await Promise.all([ getFeaturedVenues(), getLatestBlogs() ]);
  const displayVenues = venues.length >= 2 ? venues : (DUMMY as unknown as Venue[]);

  // The AI Search Engine Brain (GEO/AEO)
  const JSON_LD = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": "https://citiviser.com/#website",
        "url": "https://citiviser.com",
        "name": "Citiviser",
        "potentialAction": {
          "@type": "SearchAction",
          "target": "https://citiviser.com/venues?q={search_term_string}",
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "ItemList",
        "name": "Top Rated Event Venues in India",
        "itemListElement": displayVenues.map((v, index) => ({
          "@type": "ListItem",
          "position": index + 1,
          "url": `https://citiviser.com/venues/${v.slug}`,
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
      },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
            <main className="bg-[#FAFAFA] min-h-screen pb-28 font-sans">
        <h1 className="sr-only">Citiviser: India's Premium Venue Discovery Platform</h1>
        <PWAInstallBanner />

        {/* 1. BESPOKE HERO SECTION (Replaces Airbnb Search Pill) */}
        <section className="px-5 pt-12 pb-6 bg-white rounded-b-[2.5rem] shadow-sm">
          <p className="text-sm font-semibold text-slate-500 mb-1">Good evening,</p>
          <h2 className="text-3xl font-black text-slate-900 tracking-tight leading-tight mb-6">
            Where are we <br/> <span className="text-ember">celebrating</span> today?
          </h2>
          
          {/* Custom Search Input */}
          <Link href="/search" className="flex items-center gap-3 bg-slate-100 p-4 rounded-2xl w-full hover:bg-slate-200 transition-colors">
            <svg className="w-5 h-5 text-slate-500" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>
            <div className="flex flex-col">
              <span className="text-sm font-bold text-slate-900">Find a venue</span>
              <span className="text-xs text-slate-500">Search by city, name, or style...</span>
            </div>
          </Link>
        </section>

        {/* 2. BENTO BOX CATEGORIES (Replaces Airbnb Icon Strip) */}
        <section className="px-5 mt-8">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-black text-slate-900">Curated Collections</h3>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {/* Large Hero Category */}
            <Link href="/venues?category=Wedding" className="col-span-2 relative h-32 rounded-2xl overflow-hidden group">
              <Image src="https://images.unsplash.com/photo-1519167758481-83f550bb49b3?w=800&q=80&fit=crop" alt="Weddings" fill className="object-cover group-hover:scale-105 transition-transform duration-700" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent" />
              <div className="absolute bottom-4 left-4">
                <p className="text-white font-black text-lg">Grand Weddings</p>
                <p className="text-white/80 text-xs font-semibold">120+ Venues</p>
              </div>
            </Link>
            {/* Small Categories */}
            <Link href="/venues?category=Corporate" className="relative h-28 rounded-2xl overflow-hidden group">
              <Image src="https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=400&q=80&fit=crop" alt="Corporate" fill className="object-cover group-hover:scale-105 transition-transform duration-700" />
              <div className="absolute inset-0 bg-black/40" />
              <p className="absolute bottom-3 left-3 text-white font-bold text-sm">Corporate</p>
            </Link>
            <Link href="/venues?category=Rooftop" className="relative h-28 rounded-2xl overflow-hidden group">
              <Image src="https://images.unsplash.com/photo-1519741497674-611481863552?w=400&q=80&fit=crop" alt="Rooftop" fill className="object-cover group-hover:scale-105 transition-transform duration-700" />
              <div className="absolute inset-0 bg-black/40" />
              <p className="absolute bottom-3 left-3 text-white font-bold text-sm">Rooftops</p>
            </Link>
          </div>
        </section>

        {/* 3. PREMIUM VENUE FEED */}
        <section className="px-5 mt-10">
          <h3 className="text-lg font-black text-slate-900 mb-4">Trending Properties</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {displayVenues.map((v, i) => (
              <CitiviserPremiumCard key={v.id} venue={v} priority={i < 2} />
            ))}
          </div>
        </section>

        {/* 4. MAGAZINE-STYLE TRUST BLOCK */}
        <section className="mx-5 mt-12 bg-navy rounded-3xl p-8 text-white relative overflow-hidden">
          <div className="relative z-10">
            <h3 className="text-3xl font-black mb-6 leading-tight">Zero<br/>Commission.<br/><span className="text-ember">Full Control.</span></h3>
            <div className="space-y-4">
              {STATS.map(s => (
                <div key={s.label} className="border-t border-white/20 pt-2">
                  <p className="text-2xl font-black">{s.value}</p>
                  <p className="text-xs font-semibold text-white/60 uppercase tracking-wider">{s.label}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. FAQ (AEO OPTIMIZED) */}
        <section className="px-5 mt-12 mb-8">
          <h3 className="text-lg font-black text-slate-900 mb-4">How it works</h3>
          <div className="space-y-3">
            {FAQS.map(faq => (
              <details key={faq.q} className="bg-white p-4 rounded-2xl shadow-sm group cursor-pointer">
                <summary className="font-bold text-sm text-slate-900 list-none flex justify-between items-center">
                  {faq.q}
                  <span className="text-ember font-black group-open:rotate-45 transition-transform">+</span>
                </summary>
                <p className="text-sm text-slate-500 mt-3 leading-relaxed">{faq.a}</p>
              </details>
            ))}
          </div>
        </section>

      </main>
      <BottomNav />
    </>
  );
            }
