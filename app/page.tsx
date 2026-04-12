/**
 * app/page.tsx  (Server Component)
 * Clean Airbnb-style homepage:
 *  - Hidden h1 for SEO (screen-reader accessible)
 *  - CategoryTabs row (Suspense-wrapped because it reads searchParams)
 *  - Venue grid (ISR, revalidates every 60s)
 *  - Blog teaser section
 *  - Footer
 *  - Zero console errors — all Firestore calls have catch fallbacks
 */

import { Suspense }      from "react";
import type { Metadata } from "next";
import Link              from "next/link";
import { cache }         from "react";
import { adminDb }       from "@/lib/firebaseAdmin";
import type { Venue, Blog } from "@/types";

import CategoryTabs  from "@/components/CategoryTabs";
import VenueCard, { VenueCardSkeleton } from "@/components/VenueCard";
import BlogCard      from "@/components/BlogCard";
import PWAInstallBanner from "@/components/PWAInstallBanner";
import Footer        from "@/components/Footer";
import { generateRankMetadata } from "@/lib/rankEngine";

// ── ISR: rebuild the page at most once per minute ─────────────────────────────
export const revalidate = 60;

// ── SEO Metadata ──────────────────────────────────────────────────────────────
export const metadata: Metadata = generateRankMetadata({
  title:       "Citiviser | Book Verified Event Venues & Stays Across India",
  description: "India's first AI-governed marketplace for verified banquet halls, farmhouses, and resorts. Zero commission, 20% advance, UPI-native bookings.",
  urlPath:     "",
  keywords:    [
    "venue booking india",
    "banquet hall near me",
    "farmhouse booking",
    "wedding venues",
    "Citiviser",
    "AI verified venues",
  ],
});

// ── Data fetching — memoised per request via React cache ──────────────────────
const fetchHomeData = cache(async () => {
  try {
    const [venuesSnap, blogsSnap] = await Promise.all([
      adminDb
        .collection("venues")
        .where("status", "==", "active")
        .orderBy("bookingCount", "desc")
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
    // Non-fatal: render empty state rather than crash
    console.error("[page.tsx] Firestore fetch error:", err);
    return { venues: [] as Venue[], blogs: [] as Blog[] };
  }
});

// ── Venue grid section ────────────────────────────────────────────────────────
async function VenueGrid() {
  const { venues } = await fetchHomeData();

  if (venues.length === 0) {
    return (
      <div className="col-span-full flex flex-col items-center justify-center py-24 text-center gap-4">
        <div className="w-16 h-16 rounded-full bg-citi-bg flex items-center justify-center" aria-hidden="true">
          <span className="text-3xl">🏠</span>
        </div>
        <div>
          <p className="text-base font-semibold text-citi-text">No venues yet</p>
          <p className="text-sm text-citi-muted mt-1">Our team is verifying new venues. Check back soon!</p>
        </div>
        <Link
          href="/host"
          className="mt-2 px-5 py-2.5 bg-blue text-white text-sm font-semibold rounded-pill hover:bg-blue-hover transition-colors"
        >
          List your venue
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
          priority={i < 4}   // first row = LCP candidates
        />
      ))}
    </>
  );
}

// ── Blog teaser section ───────────────────────────────────────────────────────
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

// ── Page component ────────────────────────────────────────────────────────────
export default function HomePage() {
  return (
    <>
      {/* ── Visually hidden h1 for screen-readers and SEO ── */}
      <h1 className="sr-only">
        Citiviser — Book Verified Event Venues and Stays Across India
      </h1>

      <PWAInstallBanner />

      {/* ── Category filter tabs (reads searchParams → must be in Suspense) ── */}
      <Suspense fallback={
        <div
          className="sticky top-[64px] md:top-[80px] z-40 h-[56px] bg-white border-b border-citi-border"
          aria-hidden="true"
        />
      }>
        <CategoryTabs />
      </Suspense>

      {/* ── Main venue grid ──────────────────────────────────────────────── */}
      <main
        id="main-content"
        className="page-container py-8 md:py-10"
        aria-label="Venue listings"
      >
        <div
          className={[
            "grid gap-6",
            "grid-cols-1",
            "sm:grid-cols-2",
            "md:grid-cols-3",
            "lg:grid-cols-4",
          ].join(" ")}
        >
          <Suspense fallback={
            /* Show 8 skeleton cards while data loads */
            <>
              {Array.from({ length: 8 }).map((_, i) => (
                <VenueCardSkeleton key={i} />
              ))}
            </>
          }>
            {/* @ts-expect-error — async server component */}
            <VenueGrid />
          </Suspense>
        </div>
      </main>

      {/* ── Blog teaser ──────────────────────────────────────────────────── */}
      <Suspense fallback={null}>
        {/* @ts-expect-error — async server component */}
        <BlogTeaser />
      </Suspense>

      <Footer />
    </>
  );
    }
