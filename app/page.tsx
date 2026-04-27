/**
 * app/page.tsx — Citiviser Homepage
 * FIXES: HeroSection rendered, orderBy removed (no composite index needed),
 * empty state improved, host CTA strip added, real venue/blog counts.
 * SEO:   generateRankMetadata, ISR 60s, structured data via HeroSection.
 */

import { Suspense }      from "react";
import type { Metadata } from "next";
import Link              from "next/link";
import { cache }         from "react";
import { adminDb }       from "@/lib/firebaseAdmin";
import type { Venue, Blog } from "@/types";

import HeroSection   from "@/components/HeroSection";
import CategoryTabs  from "@/components/CategoryTabs";
import VenueCard, { VenueCardSkeleton } from "@/components/VenueCard";
import BlogCard      from "@/components/BlogCard";
import PWAInstallBanner from "@/components/PWAInstallBanner";
import SocialProof     from "@/components/SocialProof";
import Footer        from "@/components/Footer";
import { generateRankMetadata } from "@/lib/rankEngine";

export const revalidate = 60;

// ── SEO & Trustpilot Verification ─────────────────────────────────────────────
const baseMetadata = generateRankMetadata({
  title:       "Citiviser | Book Verified Banquet Halls, Farmhouses & Event Venues Across India",
  description: "India's first AI-governed marketplace for verified banquet halls, farmhouses, resorts & conference rooms in Tier-2 and Tier-3 cities. Zero commission. 20% advance. UPI-native instant booking.",
  urlPath:     "",
  keywords: [
    "venue booking india",
    "banquet hall booking",
    "farmhouse booking",
    "wedding venue",
    "Citiviser",
    "AI verified venues",
    "tier 2 city venues",
    "event venue near me",
    "zero commission venue",
  ],
});

export const metadata: Metadata = {
  ...baseMetadata,
  other: {
    ...baseMetadata.other,
    // Safely injects your Trustpilot domain verification meta tag without breaking Next.js
    "trustpilot-one-time-domain-verification-id": "91395b07-5b77-4012-bfcd-8a39f4e8c9eb",
  },
};
// ── Data fetching ─────────────────────────────────────────────────────────────
const fetchHomeData = cache(async () => {
  try {
    // FIX: Removed orderBy("bookingCount") — requires composite index not yet deployed.
    //      Simple where() query works without any index.
    const [venuesSnap, blogsSnap] = await Promise.all([
      adminDb
        .collection("venues")
        .where("status", "==", "active")
        .limit(16)
        .get(),
      adminDb
        .collection("blogs")
        .where("status", "==", "published")
        .orderBy("publishedAt", "desc")
        .limit(3)
        .get(),
    ]);

    const venues = venuesSnap.docs.map(
      doc => ({ id: doc.id, ...doc.data() } as Venue)
    );
    const blogs = blogsSnap.docs.map(
      doc => ({ id: doc.id, ...doc.data() } as Blog)
    );

    return { venues, blogs };
  } catch (err) {
    console.error("[page.tsx] Firestore fetch error:", err);
    return { venues: [] as Venue[], blogs: [] as Blog[] };
  }
});

// ── Venue grid ────────────────────────────────────────────────────────────────
async function VenueGrid() {
  const { venues } = await fetchHomeData();

  if (venues.length === 0) {
    return (
      <div className="col-span-full flex flex-col items-center justify-center py-24 text-center gap-5 px-4">
        <div className="w-20 h-20 rounded-full bg-blue-soft flex items-center justify-center" aria-hidden="true">
          <span className="text-4xl">🏛️</span>
        </div>
        <div>
          <p className="text-lg font-bold text-slate-900">We're launching in your city soon.</p>
          <p className="text-sm text-slate-500 mt-1 max-w-xs mx-auto">
            Be the first venue on Citiviser — it's 100% free to list. No commission until you earn.
          </p>
        </div>
        <Link
          href="/host"
          className="mt-1 px-6 py-3 bg-gradient-to-r from-blue to-blue-light text-white text-sm font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all"
        >
          List Your Venue Free →
        </Link>
      </div>
    );
  }

  return (
    <>
      {venues.map((venue, i) => (
        <VenueCard
          key={venue.id}
          venue={venue}
          priority={i < 4}
        />
      ))}
    </>
  );
}
// ── Blog teaser ───────────────────────────────────────────────────────────────
async function BlogTeaser() {
  const { blogs } = await fetchHomeData();

  if (blogs.length === 0) return null;

  return (
    <section
      className="page-container py-12 md:py-16 border-t border-citi-border"
      aria-labelledby="blog-heading"
    >
      <div className="flex items-center justify-between mb-8">
        <h2 id="blog-heading" className="text-xl font-bold text-citi-text">
          From the Citiviser Journal
        </h2>
        <Link
          href="/blog"
          className="text-sm font-semibold text-blue hover:underline underline-offset-2"
          aria-label="View all blog posts"
        >
          View all →
        </Link>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {blogs.map(blog => (
          <BlogCard key={blog.id} blog={blog} />
        ))}
      </div>
    </section>
  );
}

// ── Stats for hero ────────────────────────────────────────────────────────────
async function getStats() {
  try {
    const [vSnap, bSnap] = await Promise.all([
      adminDb.collection("venues").where("status", "==", "active").count().get(),
      adminDb.collection("bookings").where("status", "==", "confirmed").count().get(),
    ]);

    return {
      venueCount:   vSnap.data().count   ?? 0,
      bookingCount: bSnap.data().count   ?? 0,
    };
  } catch {
    return { venueCount: 0, bookingCount: 0 };
  }
}
// ── Page ──────────────────────────────────────────────────────────────────────
export default async function HomePage() {
  const stats = await getStats();

  return (
    <>
      <h1 className="sr-only">
        Citiviser — Book Verified Event Venues and Stays Across India
      </h1>

      <PWAInstallBanner />

      {/* HeroSection is now actually rendered */}
      <HeroSection
        venueCount={stats.venueCount}
        bookingCount={stats.bookingCount}
      />

      {/* Social proof counters — only shown when real data exists */}
      <SocialProof
        venueCount={stats.venueCount}
        bookingCount={stats.bookingCount}
      />

      {/* Host acquisition CTA strip */}
      <div className="bg-navy text-white text-center py-3 px-4">
        <span className="text-sm font-semibold text-slate-300">Own a banquet hall, farmhouse, or resort? </span>
        <Link
          href="/host"
          className="text-sm font-bold text-ember hover:text-ember-light underline underline-offset-2 ml-1"
        >
          List it free — zero commission →
        </Link>
      </div>

      {/* Category filter tabs */}
      <Suspense fallback={
        <div className="sticky top-[64px] md:top-[80px] z-40 h-[56px] bg-white border-b border-citi-border" aria-hidden="true" />
      }>
        <CategoryTabs />
      </Suspense>

      {/* Main venue grid */}
      <section
        aria-label="Venue listings"
        className="page-container py-8 md:py-10"
      >
        <div className="grid gap-6 grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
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

      {/* Trust / How it works strip */}
      <section className="page-container py-12 border-t border-citi-border" aria-label="How Citiviser works">
        <h2 className="text-xl font-bold text-center text-slate-900 mb-8">How Citiviser Works</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-3xl mx-auto">
          {[
            { icon: "🔍", title: "Discover", body: "Browse AI-verified venues in your city. Filter by type, capacity, and budget." },
            { icon: "📅", title: "Book", body: "Pick a date, fill event details, and lock your slot in under 2 minutes." },
            { icon: "💳", title: "Pay via UPI", body: "Send just 20% advance via UPI. Pay the rest at the venue. Zero hidden fees." },
          ].map(s => (
            <div key={s.title} className="text-center">
              <div className="text-4xl mb-3" aria-hidden="true">{s.icon}</div>
              <h3 className="font-bold text-slate-900 mb-2">{s.title}</h3>
              <p className="text-sm text-slate-500 leading-relaxed">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Blog teaser */}
      <Suspense fallback={null}>
        <BlogTeaser />
      </Suspense>

      <Footer />
    </>
  );
}
