// app/venues/[slug]/page.tsx
// ARCHITECTURE: God-Level SEO, Branded Trust Shield, Dual-State Concierge Logic

import type { Metadata, Viewport } from "next";
import { getBaseUrl } from "@/lib/site";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {
  listPublicVenueReviews,
  listPublicVenueSitemapEntries,
  type PublicVenueDetail,
} from "@/db/repo/venues";
import { getPublicVenueBySlug } from "@/lib/publicDetailResources";
import { isVerifiedHostOwnedPublicDetail } from "@/lib/venueVisibility";
import { listApprovedPublicVerifications } from "@/db/repo/venueVerification";
import {
  PUBLIC_TRUST_PREAMBLE,
  publicTrustLabels,
  uncheckedPublicFacts,
} from "@/lib/verification";
import { cache } from "react";
import type { Review } from "@/types";
import { AMENITY_ICONS, formatINR } from "@/lib/utils";
import { MapPin, Users, Star, ShieldCheck, CheckCircle2, ChevronRight } from "lucide-react";
import RecentlyViewedTracker from "@/components/RecentlyViewedTracker";
import SchemaBuilder from "@/components/SchemaBuilder";
import * as RankEngine from "@/lib/rankEngine";
import VenueBookingWidget from "@/components/VenueBookingWidget"; 

// ISR: a listing changes only when its host or an admin edits it, so one render
// per 5 minutes serves every reader in between. The page used to be
// `force-dynamic`, which meant every reader paid a full database render, and
// that cost was paid on the most-read surface of the site.
// Publish, status change and claim call revalidatePath(`/venues/${slug}`), so
// edits appear immediately instead of waiting for the window to expire.
export const revalidate = 300;

/**
 * `revalidate` alone does not make a dynamic-segment route cacheable in this
 * Next version (measured on /blog/[slug]). Prerender the newest listings at
 * build and let the rest warm on first request.
 *
 * Bounded on purpose: prerendering every listing would make the build scale
 * with inventory. A database failure at build time yields no params, not a
 * failed build.
 */
export async function generateStaticParams() {
  try {
    const rows = await listPublicVenueSitemapEntries(200);
    return rows
      .filter((row) => typeof row.slug === "string" && row.slug.length > 0)
      .map((row) => ({ slug: row.slug as string }));
  } catch {
    return [];
  }
}

const BASE_URL = getBaseUrl();

export const viewport: Viewport = {
  themeColor: "#0A4D92",
  width: "device-width",
  initialScale: 1,
};

// ── 1. BULLETPROOF DATA ACQUISITION ─────────────────────────────────────────
const getVenue = cache(async (slug: string): Promise<PublicVenueDetail | null> => {
  // Metadata and page rendering share this request-scoped lookup. Database
  // failures propagate; only genuinely unavailable/non-public rows return null.
  return getPublicVenueBySlug(slug);
});

async function getReviews(venueId: string): Promise<Review[]> {
  try {
    const rows = await listPublicVenueReviews(venueId, 10);
    // Map the real venue_reviews columns (`author_name`, `text`) onto the
    // review view model. No author account ID is selected or serialized.
    return rows.map((row) => ({
      id: row.id,
      venueId: row.venueId,
      reviewerName: row.authorName ?? "Guest",
      rating: row.rating,
      body: row.text ?? "",
      createdAt: row.createdAt,
    }));
  } catch { return []; }
}

// ── 2. METADATA ENGINE (With Zero-Image Protection) ───────────────────────
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const venue = await getVenue(slug);
  
  if (!venue) return { title: "Venue Not Found | Citiviser", robots: { index: false, follow: false } };
  const bookable = isVerifiedHostOwnedPublicDetail(venue);
  if (!bookable) {
    // A claim page is public but never a search result and never structured
    // data. It has no price, no Offer and no verified badge.
    return { title: `${venue.propertyName} — Claim this venue | Citiviser`, robots: { index: false, follow: false } };
  }

  const safeImage = (venue.images && venue.images.length > 0) ? venue.images[0] : `${BASE_URL}/og-home.jpg`;

  return RankEngine.generateRankMetadata({
    title: venue.seoTitle || `${venue.propertyName} — ${venue.category || "Event venue"} in ${venue.city}`,
    canonicalUrl: `${BASE_URL}/venues/${slug}`,
    description: venue.seoDescription || `Request a quote for ${venue.propertyName} in ${venue.city}. Confirm price, availability, photos, and terms directly with the host.`,
    urlPath: `/venues/${slug}`,
    imagePath: safeImage,
    type: "website",
    keywords: [venue.propertyName, `${venue.category} in ${venue.city}`, "event venues Delhi NCR", "event venues India", "zero commission venue booking", "direct owner contact", venue.city],
  });
}
// ── 3. MAIN DOM EXECUTION ───────────────────────────────────────────────────
export default async function VenueDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug }  = await params;
  const venue     = await getVenue(slug);
  if (!venue) notFound();

  const reviews      = await getReviews(venue.id);
  
  // The single canonical gate: published + verified + owner-controlled + not
  // deleted + Venue/Stay. Price is not required (quote-led): anything that
  // fails the gate is a claim page (no booking widget, no Offer, noindex).
  const canBook = isVerifiedHostOwnedPublicDetail(venue);
  const isUnclaimed = !canBook;
  // Public trust labels come from approved, current facts only. The query
  // never selects reviewer, evidence type, case reference or notes.
  const trustLabels = canBook
    ? publicTrustLabels(await listApprovedPublicVerifications(venue.id))
    : [];
  const uncheckedLabels = uncheckedPublicFacts(trustLabels);
  // Only send the fields each client component actually needs. Never serialize
  // host UPI, private contacts, owner IDs, or moderation metadata to browsers.
  const recentVenue = {
    id: venue.id,
    slug: venue.slug || venue.id,
    propertyName: venue.propertyName,
    images: venue.images,
    category: venue.category,
    city: venue.city,
    price: venue.price,
    priceUnit: venue.priceUnit,
  };
  const bookingVenue = {
    id: venue.id,
    propertyName: venue.propertyName,
    // Quote-led listing: the booking card shows "Price on host quote" when
    // the rate is unknown. The repository only returns a unit for a usable
    // price, and never infers one.
    price: venue.price,
    priceUnit: venue.priceUnit ?? undefined,
    listingType: venue.listingType ?? undefined,
    minGuestCapacity: venue.minGuestCapacity,
    maxGuestCapacity: venue.maxGuestCapacity,
  };
  
    return (
    <article className="min-h-screen bg-gray-50/50 pb-32 lg:pb-0">
      {/* Unclaimed pages carry no Offer/pricing schema: price 0 with no owner is not an offer. */}
      {!isUnclaimed && <SchemaBuilder type="venue_single" data={{
        propertyName: venue.propertyName,
        slug: venue.slug || venue.id,
        description: venue.description || "A published venue listing. Confirm details and availability with the host.",
        city: venue.city,
        state: venue.state,
        image: venue.coverImage || venue.images?.[0],
        amenities: venue.amenities ? [...venue.amenities] : undefined,
        priceRange: venue.price !== null && venue.price > 0 ? String(venue.price) : undefined,
      }} />}
      {/* canonical rendered via metadata.alternates */}
      <RecentlyViewedTracker venue={recentVenue} />

      <nav className="absolute top-4 left-5 md:left-10 z-10 flex items-center gap-2 text-xs font-bold text-white backdrop-blur-md bg-black/[0.45] px-4 py-2 rounded-full border border-white/10">
        <Link href="/" className="hover:text-white transition-colors">Home</Link>
        <ChevronRight className="w-3 h-3" />
        <Link href={`/venues?city=${encodeURIComponent(venue.city || "India")}`} className="hover:text-white transition-colors">{venue.city}</Link>
        <ChevronRight className="w-3 h-3" />
        <span className="text-white truncate max-w-[150px]">{venue.propertyName}</span>
      </nav>

      {/* ── 4. THE GALLERY (Airbnb-style 5-photo mosaic) ─────────────────── */}
      {(() => {
        const gallery = (venue.images || []).filter(Boolean);
        if (gallery.length >= 3) {
          // Mosaic: one dominant photo + up to four supporting photos.
          return (
            <section aria-label={`Photos of ${venue.propertyName}`} className="relative w-full">
              <div className="grid grid-cols-2 md:grid-cols-4 md:grid-rows-2 gap-1.5 h-[52vh] md:h-[62vh] px-1.5 pt-1.5">
                <div className="relative col-span-2 row-span-2 rounded-l-2xl overflow-hidden bg-slate-100">
                  <Image src={gallery[0]} alt={venue.propertyName} fill sizes="(max-width:768px) 100vw, 50vw" className="object-cover" priority fetchPriority="high" />
                </div>
                {gallery.slice(1, 5).map((img, i) => (
                  <div key={i} className={`relative overflow-hidden bg-slate-100 ${i === 1 ? "rounded-tr-2xl" : ""} ${i === 3 ? "rounded-br-2xl" : ""}`}>
                    <Image src={img} alt={`${venue.propertyName} photo ${i + 2}`} fill sizes="25vw" className="object-cover hover:scale-105 transition-transform duration-500" />
                  </div>
                ))}
              </div>
            </section>
          );
        }
        if (gallery.length > 0 && !isUnclaimed) {
          // Single-photo fallback hero (no H1 here — the content section owns it).
          return (
            <section className="relative w-full h-[40vh] md:h-[55vh] bg-gray-900 overflow-hidden">
              <Image src={venue.coverImage || gallery[0]} alt={venue.propertyName} fill className="object-cover opacity-90" priority fetchPriority="high" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-5 md:p-10">
                <div className="container max-w-page mx-auto flex flex-wrap gap-2 mb-3">
                  <span className="bg-white/20 backdrop-blur-md text-white text-micro font-black px-3 py-1.5 rounded-md uppercase tracking-widest border border-white/10">{venue.category}</span>
                    {venue.verified && (
                    <span className="bg-green-500/90 backdrop-blur-md text-white text-micro font-black px-3 py-1.5 rounded-md uppercase tracking-widest flex items-center gap-1.5 border border-green-400/50">
                      <ShieldCheck className="w-3.5 h-3.5" /> Listing review recorded
                    </span>
                  )}
                </div>
              </div>
            </section>
          );
        }
        // Unclaimed / no-image gradient hero (H1 intentionally omitted —
        // exactly one H1 renders per page, in the content section below).
        return (
          <section className="relative w-full h-[45vh] md:h-[55vh] bg-gradient-to-br from-[#0A4D92] to-[#052b54] flex flex-col items-center justify-center overflow-hidden">
            <div className="relative z-10 text-center px-4 max-w-3xl">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-white font-bold text-sm mb-6 shadow-xl">
                <ShieldCheck className="w-4 h-4 text-green-400" /> {venue.verified ? "Listing review recorded" : "Listing, not a certificate"}
              </div>
              <p className="text-2xl md:text-4xl font-black text-white tracking-tight mb-4 leading-tight">
                {venue.category || "Event venue"}
              </p>
                <p className="text-blue-100 text-lg md:text-xl font-medium max-w-xl mx-auto">
                {isUnclaimed
                  ? "Is this your venue? Claim this page to manage the listing and respond to quote requests."
                  : `Request a direct quote for ${venue.propertyName}.`}
              </p>
            </div>
          </section>
        );
      })()}
                    {/* ── 5. SEMANTIC CONTENT & FINANCIAL TRAP ─────────────────────────── */}
      <div className="container max-w-page mx-auto px-5 py-8 md:py-12">
        {/* Airbnb-style title header — exactly one H1 per page, shared by both
            listing states (claimed / unclaimed). */}
        <header className="mb-8">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className="bg-[#0A4D92]/5 border border-[#0A4D92]/[0.15] text-[#0A4D92] text-micro font-black px-3 py-1.5 rounded-full uppercase tracking-widest">{venue.category}</span>
                {venue.verified && (
                  <span className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-micro font-black px-3 py-1.5 rounded-md uppercase tracking-widest flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" /> Listing review recorded
              </span>
            )}
          </div>
          <h1 className="text-3xl md:text-4xl font-black text-gray-900 tracking-tight leading-tight">{venue.propertyName}</h1>
          <address className="text-gray-500 not-italic text-sm md:text-base font-bold mt-2 flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-[#c2410c]" aria-hidden="true" />
            {venue.location && <span>{venue.location}, </span>}<span>{venue.city}</span>
          </address>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-12">

          <div className="lg:col-span-2 space-y-10">
            
            {/* 🌟 STATE MACHINE: Unclaimed Logic vs Active Logic */}
            {isUnclaimed ? (
              <div className="space-y-10 animate-fade-in">
                {/* The Spatial Vibe */}
                <div>
                  <h2 className="text-2xl font-black text-gray-900 mb-4">Experiential Potential</h2>
                  <p className="text-gray-600 leading-relaxed text-lg whitespace-pre-wrap">
                    {venue.spatialVibe || venue.description}
                  </p>
                </div>
                
                {/* 🌟 PEAK LOGIC FIX: TypeScript Strict Mode Array Length Check */}
                {/* The Host Claim Trap */}
                <div className="bg-gradient-to-r from-blue-50 to-white border border-blue-100 rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-6">
                  <div>
                    <h4 className="font-black text-[#0A4D92] text-lg">Are you the owner?</h4>
                    <p className="text-sm text-gray-600 mt-1 font-medium">Claim this page to unlock direct UPI bookings at 0% commission.</p>
                  </div>
                  <Link href={`/host?claimId=${venue.id}`} className="shrink-0 px-6 py-3 bg-white text-[#0A4D92] font-black uppercase tracking-widest text-xs border border-blue-200 rounded-xl shadow-sm hover:shadow-md transition-all">
                    Claim Profile
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-10">
                {/* 🌟 ORIGINAL PRESERVED ACTIVE LOGIC */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {[
                    { label: "Capacity", value: venue.maxGuestCapacity ? `Up to ${venue.maxGuestCapacity}` : "Not listed", icon: <Users className="w-6 h-6 text-blue-600" /> },
                    { label: "Type", value: venue.listingType || "Entire Space", icon: <ShieldCheck className="w-6 h-6 text-blue-600" /> },
                    // FIX: previously showed venue.reviewCount || venue.bookingCount
                    // under a "Ratings" label -- a booking COUNT displayed as if
                    // it were a rating score is actively misleading. Now shows a
                    { label: "Guest reviews", value: reviews.length ? `${reviews.length} ${reviews.length === 1 ? "review" : "reviews"}` : "No reviews yet", icon: <Star className="w-6 h-6 text-blue-600" /> },
                    { label: "City", value: venue.city, icon: <MapPin className="w-6 h-6 text-blue-600" /> },
                  ].map(s => (
                    <div key={s.label} className="bg-white rounded-card border border-gray-100 p-5 flex flex-col items-center text-center shadow-sm hover:border-blue-200 transition-colors">
                      <div className="bg-blue-50 p-3 rounded-full mb-3">{s.icon}</div>
                      <p className="font-black text-gray-900 text-sm">{s.value}</p>
                      <p className="text-micro font-bold text-gray-500 uppercase tracking-widest mt-1">{s.label}</p>
                    </div>
                  ))}
                </div>

                <section aria-labelledby="trust-checks-heading" className="rounded-2xl border border-slate-200 bg-white p-6">
                  <h2 id="trust-checks-heading" className="text-xl font-black text-gray-900">What Citiviser checked</h2>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">{PUBLIC_TRUST_PREAMBLE}</p>
                  {trustLabels.length > 0 ? (
                    <ul className="mt-4 space-y-2">
                      {trustLabels.map((label) => (
                        <li key={label.fact} className="flex items-start gap-2 text-sm font-semibold text-emerald-800">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{label.label}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                      No separate check label is current for this listing.
                    </p>
                  )}
                  {uncheckedLabels.length > 0 && (
                    <details className="mt-4">
                      <summary className="cursor-pointer text-sm font-bold text-slate-700">What is not checked</summary>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed text-slate-600">
                        {uncheckedLabels.map((item) => (
                          <li key={item.fact}>{item.label}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </section>

                <section>
                  <h2 className="text-2xl font-black text-gray-900 mb-4">About this space</h2>
                  <p className="text-base text-gray-600 leading-relaxed whitespace-pre-line">
                    {venue.description || `Welcome to ${venue.propertyName}, an exclusive event space located in ${venue.city}.`}
                  </p>
                </section>

                {/* FIX (found investigating the "not enough detail to book"
                    report): venue.amenities was fetched and AMENITY_ICONS was
                    imported, but neither was ever actually rendered anywhere
                    on this page. Same for pricingBreakdown, houseRules, and
                    every rule-status field (alcohol/DJ/pets/catering/decor)
                    -- all present in the real Firestore data, none reaching
                    a guest deciding whether to book. */}
                {venue.amenities && venue.amenities.length > 0 && (
                  <section>
                    <h2 className="text-2xl font-black text-gray-900 mb-4">What this place offers</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {venue.amenities.map((amenity: string) => (
                        <div key={amenity} className="flex items-center gap-2.5 bg-white border border-gray-100 rounded-xl px-4 py-3 text-sm font-bold text-gray-700">
                          <span className="text-lg leading-none">{AMENITY_ICONS[amenity] || "✓"}</span> {amenity}
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {venue.pricingBreakdown && (
                  <section className="bg-white border border-gray-200 rounded-2xl p-6 md:p-8">
                    <h2 className="text-xl font-black text-gray-900 mb-5">Pricing breakdown</h2>
                    <div className="space-y-3 text-sm">
                      <div className="flex justify-between font-bold text-gray-700">
                        <span>Base venue price</span><span>{formatINR(venue.pricingBreakdown.basePrice)}</span>
                      </div>
                      {venue.pricingBreakdown.cleaningFee ? (
                        <div className="flex justify-between font-bold text-gray-700">
                          <span>Cleaning fee</span><span>{formatINR(venue.pricingBreakdown.cleaningFee)}</span>
                        </div>
                      ) : null}
                      {venue.pricingBreakdown.securityDeposit ? (
                        <div className="flex justify-between font-bold text-gray-700 pt-3 border-t border-gray-100">
                          <span>Refundable security deposit</span><span>{formatINR(venue.pricingBreakdown.securityDeposit)}</span>
                        </div>
                      ) : null}
                    </div>
                  </section>
                )}

                {(venue.alcoholPolicy || venue.djMusicPolicy || venue.petPolicy || venue.cateringPolicy || venue.decorPolicy || venue.cancellationPolicy) && (
                  <section>
                    <h2 className="text-2xl font-black text-gray-900 mb-4">Venue policies</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {[
                        ["Alcohol", venue.alcoholPolicy],
                        ["DJ / Music", venue.djMusicPolicy],
                        ["Pets", venue.petPolicy],
                        ["Outside Catering", venue.cateringPolicy],
                        ["Outside Decor", venue.decorPolicy],
                        ["Cancellation", venue.cancellationPolicy],
                      ].filter(([, v]) => !!v).map(([label, value]) => (
                        <div key={label as string} className="flex items-center justify-between bg-gray-50 border border-gray-100 rounded-xl px-4 py-3">
                          <span className="text-sm font-bold text-gray-500">{label}</span>
                          <span className="text-sm font-black text-gray-900">{value}</span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {venue.houseRules && venue.houseRules.length > 0 && (
                  <section>
                    <h2 className="text-2xl font-black text-gray-900 mb-4">House rules</h2>
                    <ul className="space-y-2">
                      {venue.houseRules.map((rule: string, i: number) => (
                        <li key={i} className="flex items-start gap-2.5 text-sm font-medium text-gray-600">
                          <CheckCircle2 className="w-4 h-4 text-blue-600 mt-0.5 flex-shrink-0" /> {rule}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {/* FIX: "Citiviser Escrow Protocol" was a materially false claim.
                    Escrow specifically means a neutral third party holds funds
                    until conditions are met -- the exact OPPOSITE of this
                    platform's real, documented architecture (docs/DESIGN.md):
                    direct P2P UPI, Citiviser never touches or holds guest
                    funds at any point. This isn't a wording nitpick -- "escrow"
                    is a specific, often-regulated financial term in India, and
                    claiming to provide it when the platform architecturally
                    doesn't is a real misrepresentation risk to guests deciding
                    whether to trust their payment to this flow. Renamed and
                    rewritten to accurately describe what's actually true. */}
                <div className="bg-gray-50 border border-gray-200 rounded-panel p-6 md:p-8">
                  <div className="flex flex-col md:flex-row items-start gap-5">
                    <div className="bg-blue-600 p-4 rounded-2xl shrink-0"><ShieldCheck className="w-8 h-8 text-white" /></div>
                    <div>
                      <h3 className="text-xl font-black text-gray-900 mb-2">How payments work</h3>
                      <p className="text-sm text-gray-600 font-medium mb-4 leading-relaxed">
                        This inquiry does not collect payment. If you accept a host quote, you pay the host directly by UPI. Citiviser does not hold or reverse the transfer. Check the payee and terms before paying; the host must verify the transfer and confirm the booking.
                      </p>
                      <div className="flex flex-wrap gap-3">
                        {["No payment at inquiry", "Direct payment to host", "Host confirms after checking transfer"].map(t => (
                          <span key={t} className="flex items-center gap-1.5 text-xs font-black text-gray-900 bg-white px-3 py-1.5 rounded-lg border border-gray-200 shadow-sm">
                            <CheckCircle2 className="w-3.5 h-3.5 text-green-500" /> {t}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* FIX: reviews were fetched from Firestore (getReviews, line ~42)
                but the result was NEVER RENDERED anywhere on this page -- a
                guest had zero visibility into real reviews even when they
                existed. Placed outside the claimed/unclaimed branch above
                since an unclaimed venue can still have accumulated reviews
                from before its current listing state. */}
            {reviews.length > 0 && (
              <section>
                <h2 className="text-2xl font-black text-gray-900 mb-6">
                  What guests say
                  {reviews.length > 0 ? <span className="text-gray-500 font-bold text-lg ml-2">· {(reviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / reviews.length).toFixed(1)} ★ from {reviews.length} {reviews.length === 1 ? "review" : "reviews"}</span> : null}
                </h2>
                <div className="space-y-5">
                  {reviews.map((review) => (
                    <div key={review.id} className="bg-white border border-gray-100 rounded-2xl p-6">
                      <div className="flex items-start justify-between mb-3">
                        <div>
                          <p className="font-black text-gray-900 text-sm">{review.reviewerName}</p>
                          <div className="flex items-center gap-1 mt-1">
                            {Array.from({ length: 5 }).map((_, i) => (
                              <Star key={i} className={`w-3.5 h-3.5 ${i < review.rating ? "fill-blue-600 text-blue-600" : "text-gray-200"}`} />
                            ))}
                          </div>
                        </div>
                      </div>
                      {review.title && <p className="font-bold text-gray-900 text-sm mb-1.5">{review.title}</p>}
                      <p className="text-sm text-gray-600 leading-relaxed">{review.body}</p>
                      {review.hostResponse && (
                        <div className="mt-4 bg-gray-50 border-l-2 border-blue-600 rounded-r-xl px-4 py-3">
                          <p className="text-micro font-black text-gray-500 uppercase tracking-widest mb-1">Response from host</p>
                          <p className="text-sm text-gray-600">{review.hostResponse}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
          <aside className="lg:col-span-1" aria-label={isUnclaimed ? "Listing status" : "Quote request"}>
            <div className="lg:sticky top-28">
              {isUnclaimed ? (
                <div className="bg-white rounded-card border border-gray-200 p-6 shadow-sm">
                  <h2 className="font-black text-gray-900 text-lg mb-2">Not accepting quote requests yet</h2>
                  <p className="text-sm text-gray-600 leading-relaxed">This listing has not been claimed and published by a host. Do not send payment for it through Citiviser.</p>
                  <Link href={`/host?claimId=${venue.id}`} className="mt-4 inline-flex font-bold text-[#0A4D92] underline">Claim this listing</Link>
                </div>
              ) : <VenueBookingWidget venue={bookingVenue} />}
            </div>
          </aside>
        </div>
      </div>
    </article>
  );
          }
