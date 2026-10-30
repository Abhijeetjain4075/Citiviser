/**
 * app/page.tsx — Citiviser Homepage
 * ARCHITECTURE: ISR (60s revalidate), Triple JSON-LD Injection, React cache()
 * Memoization, Voice Search Optimization (VSO), Spiderweb Internal Linking,
 * Semantic HTML5.
 *
 * FIX (Speed Insights investigation): was force-dynamic, meaning every
 * single visitor triggered a fresh Firestore round-trip (venues + blogs +
 * stat counts) before any HTML could be sent -- this directly inflates
 * TTFB, which LCP is built on top of. The original "100% Dynamic SSR"
 * framing treated always-fresh as an inherent virtue; it isn't, for this
 * content shape. With effectively one active venue and a handful of blog
 * posts (see docs/PRD.md's honest inventory baseline), a guest landing on
 * the homepage does not need data that's fresher than 60 seconds old --
 * ISR serves the cached page instantly and regenerates in the background,
 * so the cost of a Firestore round-trip is paid once per revalidation
 * window, not once per visitor. host/quote's Google-auth-vs-Phone-OTP
 * branching and per-guest booking flows remain untouched and fully
 * request-time-dynamic elsewhere -- this change is scoped to the
 * homepage's own read-heavy, low-churn content only.
 */

import { Suspense, cache } from "react";
import type { Metadata, Viewport } from "next";
import Link                from "next/link";
import { listVenues } from "@/db/repo/venues";
import { listPublishedBlogs } from "@/db/repo/blogs";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import type { Blog } from "@/types";
import { toPublicVenueCard, type PublicVenueCard } from "@/lib/publicVenue";

// 🌟 YOUR MODULAR COMPONENTS
import HeroSection   from "@/components/HeroSection";
import CategoryTabs  from "@/components/CategoryTabs";
import VenueCard, { VenueCardSkeleton } from "@/components/VenueCard";
import BlogCard      from "@/components/BlogCard";
import PWAInstallBanner from "@/components/PWAInstallBanner";
import AuthExpiredHandler from "@/components/AuthExpiredHandler";
import SocialProof     from "@/components/SocialProof";
import RecentlyViewedBar from "@/components/RecentlyViewedBar";
import Footer        from "@/components/Footer";

// 🌟 RANK ENGINE INTEGRATION
import {
  generateRankMetadata,
  generateGodLevelSchema,
  getSpiderwebLinks,
  TARGET_CITIES,
  VENUE_CATEGORIES_SEO,
  generateVoiceProps 
} from "@/lib/rankEngine";

// Public homepage data is low-churn; revalidate the generated page every minute.
export const revalidate = 60;

// ── 1. NATIVE ANDROID PWA & SEO METADATA ──────────────────────────────────────────────
export const viewport: Viewport = {
  themeColor: "#0A4D92", 
  width: "device-width",
  initialScale: 1,
  maximumScale: 5, 
};

const baseMetadata = generateRankMetadata({
  title:       "Citiviser | Venues & Stays — Request a Host Quote",
  description: "Discover published venue and stay listings, request a quote from the host, and coordinate booking details directly. Availability depends on live listings.",
  urlPath:     "",
  type:        "website",
  // Extremely targeted keywords, not stuffed or spammy.
  keywords: [
    "venue booking Delhi NCR", "banquet halls Delhi", "event venues India", "direct owner venues", 
    "Citiviser", "zero commission venue booking"
  ],
});

export const metadata: Metadata = {
  ...baseMetadata,
  manifest: "/manifest.json", 
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Citiviser",
  },
  verification: {
    // 🌟 PERFECTLY FORMATTED GSC VERIFICATION KEY
    google: "4J1IhKHPPOnLCACn4f7X3SXd43Zzy7AIgxXT8WPdOEw",
  },
  other: {
    ...baseMetadata.other,
    "trustpilot-one-time-domain-verification-id": "91395b07-5b77-4012-bfcd-8a39f4e8c9eb",
  },
};
// ── 2. REAL-TIME DATABASE FETCHING (Per-Request Memoization) ──────────────────
type HomeData = { venues: PublicVenueCard[]; blogs: Blog[]; venuesUnavailable: boolean; blogsUnavailable: boolean };

const fetchHomeData = cache(async (): Promise<HomeData> => {
  const [venuesResult, blogsResult] = await Promise.allSettled([
    listVenues({ status: "published" as const, limit: 16 }),
    listPublishedBlogs({ limit: 3 }),
  ]);

  if (venuesResult.status === "rejected") console.error("[homepage] Public venue query failed:", venuesResult.reason);
  if (blogsResult.status === "rejected") console.error("[homepage] Published article query failed:", blogsResult.reason);

  return {
    // Never serialize ORM rows: allowlist public card fields before crossing the RSC boundary.
    venues: venuesResult.status === "fulfilled" ? venuesResult.value.map(toPublicVenueCard) : [],
    blogs: blogsResult.status === "fulfilled" ? blogsResult.value.map((blog) => ({ ...blog, id: blog.id } as Blog)) : [],
    venuesUnavailable: venuesResult.status === "rejected",
    blogsUnavailable: blogsResult.status === "rejected",
  };
});

type LiveStats = { venueCount: number; bookingCount: number; available: boolean };

const getLiveStats = cache(async (): Promise<LiveStats> => {
  try {
    const db = getDb();
    const [venueRows, bookingRows] = await Promise.all([
      db.execute(sql`SELECT count(*)::int AS c FROM venues WHERE status = 'published' AND deleted_at IS NULL AND owner_uid IS NOT NULL`),
      db.execute(sql`SELECT count(*)::int AS c FROM bookings WHERE status = 'confirmed' AND deleted_at IS NULL`),
    ]);

    return {
      venueCount: Number((venueRows as any)[0]?.c ?? 0),
      bookingCount: Number((bookingRows as any)[0]?.c ?? 0),
      available: true,
    };
  } catch (error) {
    // A failed count is not a zero count; do not report a false empty catalogue.
    console.error("[homepage] Live statistics query failed:", error);
    return { venueCount: 0, bookingCount: 0, available: false };
  }
});

// ── 3. DYNAMIC VENUE GRID ─────────────────────────────────────────────────────
async function VenueGrid() {
  const { venues, venuesUnavailable } = await fetchHomeData();

  if (venuesUnavailable) {
    return (
      <div className="col-span-full flex flex-col items-center justify-center py-16 text-center px-4 border border-amber-200 rounded-2xl bg-amber-50" role="alert">
        <h3 className="text-xl font-bold text-slate-900 tracking-tight">Listings are temporarily unavailable</h3>
        <p className="text-base text-slate-700 mt-2 max-w-md mx-auto">We could not load the live catalogue. No booking availability is being implied; please retry the directory shortly.</p>
        <Link href="/venues" className="mt-6 px-8 py-3 bg-[#0A4D92] text-white text-sm font-semibold rounded-lg hover:bg-[#083d75] transition-colors">Open venue directory</Link>
      </div>
    );
  }

  if (venues.length === 0) {
    return (
      <div className="col-span-full flex flex-col items-center justify-center py-20 text-center px-4 border border-slate-200 rounded-2xl bg-slate-50 shadow-sm" role="status">
        <h3 className="text-xl font-bold text-slate-900 tracking-tight">No live host listings yet</h3>
        <p className="text-base text-slate-600 mt-2 max-w-xl mx-auto">The public catalogue currently has no host-claimed listings available to request a quote from. Listings appear after a host submits the property and it passes review.</p>
        <Link href="/host" className="mt-6 inline-flex items-center justify-center px-8 py-3 bg-[#0A4D92] text-white text-sm font-semibold rounded-lg hover:bg-[#083d75] transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F26B21]" {...generateVoiceProps("List a", "venue or stay on Citiviser")}>List a venue or stay</Link>
      </div>
    );
  }

  return (
    <>
      {venues.map((venue, index) => (
        <VenueCard key={venue.id} venue={venue} priority={index < 4} />
      ))}
    </>
  );
}
// ── 4. AUTHORITY JOURNAL COMPONENT ────────────────────────────────────────────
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
          className="text-sm font-semibold text-slate-900 hover:text-blue-600 transition-colors"
          {...generateVoiceProps("View all", "Citiviser industry insight articles")}
        >
          View all articles &rarr;
        </Link>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {blogs.map((blog: any) => (
          <BlogCard key={blog.id} blog={blog} />
        ))}
      </div>
    </section>
  );
}

// ── 5. SPIDERWEB INTERNAL LINKING DIRECTORY (SEO Booster) ─────────────────────
// Clean, non-spammy navigation that funnels PageRank to city/category pages.
function SpiderwebDirectory() {
  const topCities = [...(TARGET_CITIES || []).slice(0, 6), ...["Jaipur", "Lucknow", "Indore", "Chandigarh", "Varanasi", "Bhopal"]];
  const primaryCategory = (VENUE_CATEGORIES_SEO || ["Banquet Hall"])[0];

  return (
    <section className="bg-slate-50 border-t border-slate-200 py-16" aria-labelledby="directory-heading">
      <div className="page-container">
        <h2 id="directory-heading" className="text-xl font-bold text-slate-900 mb-8">Explore Popular Destinations</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-6">
          {topCities.map((city: any) => {
            const links = getSpiderwebLinks(city, primaryCategory);
            const primaryLink = links[0]; 
            return (
              <Link 
                key={city} 
                href={primaryLink.href}
                className="text-sm font-medium text-slate-600 hover:text-blue-600 transition-colors"
                {...generateVoiceProps("Explore", `${primaryCategory}s in ${city}`)}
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
// ── 6. OMNI-PAGE HOMEPAGE ASSEMBLY ────────────────────────────────────────────
export default async function HomePage() {
  const stats = await getLiveStats();

  // SCHEMA STRATEGY (de-duplicated): the root layout (app/layout.tsx)
  // already emits the Organization + WebSite entities ONCE per page. The
  // homepage therefore injects ONLY its unique entity — the FAQPage — and
  // references flow via @id. Duplicating brand entities here produced
  // 2-3 conflicting definitions per page (measured live).
  const faqData = [
    { question: "Does Citiviser charge a commission fee?", answer: "No. Citiviser is a zero-commission marketplace. You communicate and book directly with the venue owners." },
    { question: "How is a venue booking confirmed?", answer: "Submit a date inquiry and wait for a host quote. If you accept it, checkout calculates the current 20% advance; pay it directly to the host by UPI and submit the payment reference. The host checks their bank statement and confirms the booking in Citiviser; the request itself does not reserve a date. Citiviser does not process or hold the payment." },
    { question: "Are the venue prices on Citiviser verified?", answer: "No. Prices are supplied by hosts and are not independently verified. Ask the host to confirm the current price, included services, and availability before paying." }
  ];
  
  const faqSchema = generateGodLevelSchema({
    type: "FAQ",
    title: "Citiviser Booking FAQs",
    urlPath: "/",
    faqs: faqData
  });

  return (
    <>
      {/* FAQPage — the page-unique entity (brand entities come from layout) */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />

      <PWAInstallBanner />
      <Suspense fallback={null}>
        <AuthExpiredHandler />
      </Suspense>

      <main id="main-content">
        {/* Single H1 policy: HeroSection owns the page's only H1. The previous
            sr-only H1 here created a duplicate-heading violation. */}

        <HeroSection
          venueCount={stats.venueCount}
          bookingCount={stats.bookingCount}
          statsAvailable={stats.available}
        />

        <SocialProof
          venueCount={stats.venueCount}
          bookingCount={stats.bookingCount}
        />

        <RecentlyViewedBar />

        {/* Professional Host Acquisition Banner with Voice Props */}
        <section className="bg-slate-900 text-white text-center py-4 px-4" aria-label="Partner Acquisition">
          <span className="text-sm font-medium text-slate-300">List your venue. Featured placement and leads are how we get paid. Guests stay zero-commission. </span>
          <Link
            href="/host"
            className="text-sm font-bold text-white hover:text-blue-400 underline underline-offset-4 ml-1 transition-colors"
            {...generateVoiceProps("Become a", "Citiviser Partner")}
          >
            Become a Citiviser Partner &rarr;
          </Link>
        </section>

        <Suspense fallback={
          <nav className="sticky top-16 z-40 h-[56px] bg-white border-b border-slate-200" aria-label="Venue Categories Placeholder" />
        }>
          <CategoryTabs />
        </Suspense>

        <section
          aria-label="Venue listings"
          className="mx-auto w-full max-w-7xl px-5 py-12 md:py-16"
        >
          <div className="grid gap-8 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            <Suspense fallback={
              <>
                {Array.from({ length: 8 }).map((_, i) => (
                  <VenueCardSkeleton key={i} />
                ))}
              </>
            }>
              <VenueGrid />
            </Suspense>
          </div>
        </section>

        <section className="bg-slate-50 border-y border-slate-200" aria-labelledby="methodology-heading">
          <div className="page-container py-16 md:py-24">
            <div className="text-center max-w-2xl mx-auto mb-16">
              <h2 id="methodology-heading" className="text-3xl font-bold text-slate-900 tracking-tight mb-4">A Transparent Booking Standard</h2>
              <p className="text-lg text-slate-600">
                Direct with owners. Zero guest commission. No fake verification badges.
              </p>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-12 max-w-5xl mx-auto">
              {[
                { step: "01", title: "Find a space", body: "Browse the venues and stays currently published on Citiviser. Coverage is limited and changes over time; a listing is not a certificate of ownership or availability." },
                { step: "02", title: "Agree details with the host", body: "Ask the host to confirm availability, event time, price, inclusions, and terms before you decide." },
                { step: "03", title: "Pay the host directly", body: "If you accept the quote, any advance is paid directly to the host via UPI. The host checks the transfer and confirms the booking; Citiviser does not hold funds." },
              ].map((s: any) => (
                <article key={s.step} className="flex flex-col items-center md:items-start text-center md:text-left">
                  <span className="text-sm font-bold text-blue-600 tracking-widest mb-3">STEP {s.step}</span>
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

      <Footer />
    </>
  );
}
