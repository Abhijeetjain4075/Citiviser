/**
 * app/page.tsx — Citiviser Enterprise Homepage (100% Dynamic SSR)
 * ARCHITECTURE: Native HTML5 Omni-Search (Unrestricted), Triple JSON-LD, GSC Verification
 */

import { Suspense, cache } from "react";
import type { Metadata }   from "next";
import Link                from "next/link";
import { adminDb }         from "@/lib/firebaseAdmin";
import type { Venue, Blog } from "@/types";

import VenueCard, { VenueCardSkeleton } from "@/components/VenueCard";
import BlogCard      from "@/components/BlogCard";
import PWAInstallBanner from "@/components/PWAInstallBanner";
import SiloRedirector from "@/components/SiloRedirector"; 
import Footer        from "@/components/Footer";

import { MapPin, Calendar, Users, Search, ShieldCheck, Zap, Wallet } from "lucide-react"; 
import { INDIAN_CITIES } from "@/lib/utils";

// 🌟 IMPORTING EVERY ASSET FROM THE RANK ENGINE
import * as RankEngine from "@/lib/rankEngine";

export const dynamic = "force-dynamic";

// ── 1. CORE SEO, TRUST METADATA & GSC VERIFICATION ──────────────────────────
const baseMetadata = RankEngine.generateRankMetadata({
  title:       "Citiviser | Premium Verified Event Venues & Banquet Halls",
  description: "India's premier marketplace for AI-verified banquet halls, premium resorts, and corporate event spaces. Direct owner bookings, zero commission, and secure UPI ledgers.",
  urlPath:     "",
  type:        "website",
  keywords: [
    "premium venue booking", "verified banquet halls", "corporate event spaces", 
    "direct owner venues", "Citiviser", "zero commission venue booking"
  ],
});

export const metadata: Metadata = {
  ...baseMetadata,
  verification: {
    // 🌟 NEW GSC VERIFICATION KEY INJECTED HERE
    google: "4J1IhKHPPOnLCACn4f7X3SXd43Zzy7AIgxXT8WPdOEw",
  },
  other: {
    ...baseMetadata.other,
    "trustpilot-one-time-domain-verification-id": "91395b07-5b77-4012-bfcd-8a39f4e8c9eb",
  },
};

// ── 2. REAL-TIME DATABASE FETCHING (Per-Request Memoization) ────────────────
const fetchHomeData = cache(async () => {
  try {
    const [venuesSnap, blogsSnap] = await Promise.all([
      adminDb.collection("venues").where("status", "==", "active").limit(16).get(),
      adminDb.collection("blogs").where("status", "==", "published").orderBy("publishedAt", "desc").limit(3).get(),
    ]);

    const venues = venuesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Venue));
    const blogs = blogsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Blog));

    return { venues, blogs };
  } catch (err) {
    console.error("[page.tsx] Firestore fetch error:", err);
    return { venues: [] as Venue[], blogs: [] as Blog[] };
  }
});
// ── 3. DYNAMIC VENUE GRID ───────────────────────────────────────────────────
async function VenueGrid() {
  const { venues } = await fetchHomeData();
  if (venues.length === 0) {
    return (
      <div className="col-span-full flex flex-col items-center justify-center py-24 text-center px-4 border border-slate-200 rounded-2xl bg-slate-50 shadow-sm" role="status">
        <h3 className="text-xl font-bold text-slate-900 tracking-tight">Expanding to your region</h3>
        <p className="text-base text-slate-600 mt-2 max-w-md mx-auto">
          We are actively onboarding premium properties in this area. If you manage a high-quality venue, you can list it on Citiviser today.
        </p>
        <Link 
          href="/host" 
          className="mt-6 px-8 py-3 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 transition-colors"
          {...RankEngine.generateVoiceProps("Partner", "List your venue on Citiviser")}
        >
          Partner with Citiviser
        </Link>
      </div>
    );
  }
  return <>{venues.map((venue, i) => <VenueCard key={venue.id} venue={venue} priority={i < 4} />)}</>;
}

// ── 4. AUTHORITY JOURNAL ────────────────────────────────────────
async function BlogTeaser() {
  const { blogs } = await fetchHomeData();
  if (blogs.length === 0) return null;
  return (
    <section className="page-container py-16 border-t border-slate-200 bg-white" aria-labelledby="journal-heading">
      <div className="flex items-end justify-between mb-10">
        <div>
          <h2 id="journal-heading" className="text-2xl font-bold text-slate-900 tracking-tight">Industry Insights</h2>
          <p className="text-slate-600 mt-1">Expert guidance on venue selection and event planning.</p>
        </div>
        <Link 
          href="/blog" 
          className="text-sm font-semibold text-slate-900 hover:text-[#0A4D92] transition-colors"
          {...RankEngine.generateVoiceProps("View all", "Citiviser industry insight articles")}
        >
          View all articles &rarr;
        </Link>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {blogs.map(blog => <BlogCard key={blog.id} blog={blog} />)}
      </div>
    </section>
  );
}

// ── 5. SPIDERWEB INTERNAL LINKING DIRECTORY ─────────────────────────────────
function SpiderwebDirectory() {
  const topCities = (RankEngine.TARGET_CITIES || INDIAN_CITIES).slice(0, 6);
  const primaryCategory = RankEngine.VENUE_CATEGORIES_SEO?.[0] || "Banquet Hall";
  
  return (
    <section className="bg-slate-50 border-t border-slate-200 py-16" aria-labelledby="directory-heading">
      <div className="page-container">
        <h2 id="directory-heading" className="text-xl font-bold text-slate-900 mb-8">Explore Popular Destinations</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-6">
          {topCities.map(city => {
            const primaryLink = RankEngine.getSpiderwebLinks(city, primaryCategory)[0]; 
            return (
              <Link 
                key={city} 
                href={primaryLink.href} 
                className="text-sm font-medium text-slate-600 hover:text-[#0A4D92] transition-colors" 
                {...RankEngine.generateVoiceProps("Explore", `${primaryCategory}s in ${city}`)}
              >
                {primaryLink.label}
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
// ── 6. OMNI-PAGE HOMEPAGE ASSEMBLY ──────────────────────────────────────────
export default async function HomePage() {
  const websiteSchema = RankEngine.generateGodLevelSchema("website");
  const orgSchema = RankEngine.generateOrganizationSchema ? RankEngine.generateOrganizationSchema() : RankEngine.generateGodLevelSchema({ type: "Organization", title: "Citiviser", urlPath: "/" });
  
  const faqData = [
    { question: "Does Citiviser charge a commission fee?", answer: "No. Citiviser is a zero-commission marketplace. You communicate and book directly with the venue owners." },
    { question: "How do I secure a venue booking?", answer: "Once you select a verified venue, you can secure your dates by paying a 20% advance directly via secure UPI. The balance is paid at the venue." },
    { question: "Are the venue prices on Citiviser verified?", answer: "Yes. Every venue listed undergoes a strict physical audit and pricing verification process to prevent fraud and hidden charges." }
  ];
  const faqSchema = RankEngine.generateGodLevelSchema({ type: "FAQ", title: "Citiviser Booking FAQs", urlPath: "/", faqs: faqData });

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(orgSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />

      <SiloRedirector /> 
      <PWAInstallBanner />

      <main id="main-content">
        <h1 className="sr-only">Citiviser — Premium Event Venues and Banquet Halls Marketplace</h1>

        <section className="relative pt-24 pb-32 px-5 bg-[#0b1120] overflow-hidden">
          <div className="absolute inset-0 bg-[url('/noise.png')] opacity-10 mix-blend-overlay"></div>
          <div className="absolute inset-0 bg-gradient-to-b from-[#0A4D92]/20 to-transparent"></div>
          
          <div className="container mx-auto max-w-5xl relative z-10">
            <div className="text-center mb-12 animate-fade-in">
              <h2 className="font-display font-black text-5xl md:text-7xl text-white tracking-tight mb-6 leading-tight">
                Find the perfect venue.<br />
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-[#F26B21]">
                  Zero commission.
                </span>
              </h2>
              <p className="text-lg text-slate-300 max-w-2xl mx-auto font-medium">
                India's first AI-governed marketplace for verified banquet halls, farmhouses, and resorts. Pay just 20% advance via UPI to lock your date instantly.
              </p>
            </div>

            {/* 🌟 NATIVE HTML UNRESTRICTED SEARCH */}
            <form action="/venues" method="GET" className="bg-white p-2 rounded-2xl md:rounded-full shadow-2xl flex flex-col md:flex-row items-center gap-2 max-w-4xl mx-auto border-4 border-white/20">
              
              <div className="flex-1 w-full flex items-center gap-3 px-6 py-3 md:py-4 hover:bg-slate-50 rounded-full transition-colors border-b md:border-b-0 md:border-r border-slate-100">
                <MapPin className="w-5 h-5 text-[#0A4D92] flex-shrink-0" />
                <div className="flex flex-col w-full">
                  <label htmlFor="search-city" className="text-[10px] font-black uppercase tracking-widest text-slate-400">Where</label>
                  <input 
                    id="search-city" 
                    type="text" 
                    name="city" 
                    placeholder="Enter city or state..."
                    list="city-suggestions"
                    className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none placeholder:font-medium placeholder:text-slate-300" 
                  />
                  <datalist id="city-suggestions">
                    {(INDIAN_CITIES || []).map(city => <option key={city} value={city} />)}
                  </datalist>
                </div>
              </div>

              <div className="flex-1 w-full flex items-center gap-3 px-6 py-3 md:py-4 hover:bg-slate-50 rounded-full transition-colors border-b md:border-b-0 md:border-r border-slate-100">
                <Calendar className="w-5 h-5 text-[#0A4D92] flex-shrink-0" />
                <div className="flex flex-col w-full">
                  <label htmlFor="search-date" className="text-[10px] font-black uppercase tracking-widest text-slate-400">When</label>
                  <input id="search-date" type="date" name="date" className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none cursor-pointer" />
                </div>
              </div>

              <div className="flex-1 w-full flex items-center gap-3 px-6 py-3 md:py-4 hover:bg-slate-50 rounded-full transition-colors">
                <Users className="w-5 h-5 text-[#0A4D92] flex-shrink-0" />
                <div className="flex flex-col w-full">
                  <label htmlFor="search-guests" className="text-[10px] font-black uppercase tracking-widest text-slate-400">Who</label>
                  <input id="search-guests" type="number" name="guests" placeholder="Guest Count" min="1" className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none placeholder:font-medium placeholder:text-slate-300" />
                </div>
              </div>

              <button 
                type="submit" 
                className="w-full md:w-auto h-14 md:h-16 px-10 bg-[#F26B21] hover:bg-[#d95a18] text-white rounded-xl md:rounded-full font-black text-lg shadow-[0_8px_16px_-6px_rgba(242,107,33,0.5)] transition-all hover:-translate-y-0.5 flex items-center justify-center gap-2 flex-shrink-0"
                {...RankEngine.generateVoiceProps("Search", "Find available venues")}
              >
                <Search className="w-5 h-5" /> Search
              </button>
            </form>
          </div>
        </section>
                {/* 🌟 VALUE PROPOSITION SECTION */}
        <section className="py-24 px-5 bg-white">
          <div className="container mx-auto max-w-6xl">
            <div className="text-center mb-16">
              <h2 className="font-display font-black text-3xl md:text-4xl text-slate-900 mb-4">Why book on Citiviser?</h2>
              <p className="text-slate-500 font-medium">We rebuilt the venue booking process from the ground up to protect your money.</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="p-8 rounded-3xl bg-slate-50 border border-slate-100 hover:border-[#0A4D92]/20 hover:shadow-xl transition-all group">
                <div className="w-14 h-14 bg-white rounded-2xl flex items-center justify-center shadow-sm mb-6 group-hover:scale-110 transition-transform">
                  <ShieldCheck className="w-6 h-6 text-[#0A4D92]" />
                </div>
                <h3 className="font-black text-xl text-slate-900 mb-3">AI-Verified Listings</h3>
                <p className="text-slate-500 text-sm leading-relaxed">Every property undergoes strict AI screening and identity verification. No fake venues. No fake photos.</p>
              </div>
              <div className="p-8 rounded-3xl bg-slate-50 border border-slate-100 hover:border-[#0A4D92]/20 hover:shadow-xl transition-all group">
                <div className="w-14 h-14 bg-white rounded-2xl flex items-center justify-center shadow-sm mb-6 group-hover:scale-110 transition-transform">
                  <Zap className="w-6 h-6 text-[#0A4D92]" />
                </div>
                <h3 className="font-black text-xl text-slate-900 mb-3">Instant Confirmation</h3>
                <p className="text-slate-500 text-sm leading-relaxed">Stop waiting days for a callback. Pay a secure 20% advance via UPI and your date is instantly locked.</p>
              </div>
              <div className="p-8 rounded-3xl bg-slate-50 border border-slate-100 hover:border-[#0A4D92]/20 hover:shadow-xl transition-all group">
                <div className="w-14 h-14 bg-white rounded-2xl flex items-center justify-center shadow-sm mb-6 group-hover:scale-110 transition-transform">
                  <Wallet className="w-6 h-6 text-[#0A4D92]" />
                </div>
                <h3 className="font-black text-xl text-slate-900 mb-3">Zero Hidden Fees</h3>
                <p className="text-slate-500 text-sm leading-relaxed">What you see is what you pay. We charge absolutely zero commission. The remaining 80% is paid directly to the host.</p>
              </div>
            </div>
          </div>
        </section>

        <section aria-label="Verified Venue Listings" className="page-container py-12 md:py-16">
          <div className="grid gap-8 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            <Suspense fallback={<>{Array.from({ length: 8 }).map((_, i) => <VenueCardSkeleton key={i} />)}</>}>
              <VenueGrid />
            </Suspense>
          </div>
        </section>

        <section className="bg-slate-50 border-y border-slate-200" aria-labelledby="methodology-heading">
          <div className="page-container py-16 md:py-24">
            <div className="text-center max-w-2xl mx-auto mb-16">
              <h2 id="methodology-heading" className="text-3xl font-bold text-slate-900 tracking-tight mb-4">A Transparent Booking Standard</h2>
              <p className="text-lg text-slate-600">We eliminated broker commissions and opaque pricing. Experience a direct, secure, and fully verified booking process.</p>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-12 max-w-5xl mx-auto">
              {[
                { step: "01", title: "Empirical Discovery", body: "Access an aggregated ledger of properties. Every venue undergoes strict physical audits and cryptographic price verification." },
                { step: "02", title: "Direct Contracting", body: "Bypass third-party brokers entirely. Communicate and finalize terms directly with the authorized property management." },
                { step: "03", title: "Secure Settlement", body: "Execute a verified 20% advance payment via standard UPI rails. The remaining balance is settled transparently at the venue." },
              ].map(s => (
                <article key={s.step} className="flex flex-col items-center md:items-start text-center md:text-left">
                  <span className="text-sm font-bold text-[#0A4D92] tracking-widest mb-3">STEP {s.step}</span>
                  <h3 className="text-xl font-bold text-slate-900 mb-3">{s.title}</h3>
                  <p className="text-base text-slate-600 leading-relaxed">{s.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="page-container py-16" aria-labelledby="faq-heading">
          <div className="max-w-3xl mx-auto">
            <h2 id="faq-heading" className="text-2xl font-bold text-slate-900 mb-8 text-center">Frequently Asked Questions</h2>
            <dl className="space-y-6">
              {faqData.map((faq, index) => (
                <div key={index} className="bg-white border border-slate-200 rounded-lg p-6 shadow-sm">
                  <dt className="text-lg font-bold text-slate-900 mb-2">{faq.question}</dt>
                  <dd className="text-base text-slate-600">{faq.answer}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <SpiderwebDirectory />

        <Suspense fallback={null}>
          <BlogTeaser />
        </Suspense>
      </main>

      {/* 🌟 FOOTER INTEGRATION SECURED */}
      <Footer />
    </>
  );
}
