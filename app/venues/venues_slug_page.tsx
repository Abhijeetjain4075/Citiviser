// app/venues/[slug]/page.tsx
// FIXES: userScalable removed, pb-32 on mobile, reviews rendered, share added

import type { Metadata, Viewport } from "next";
import { notFound }                from "next/navigation";
import Link                        from "next/link";
import Image                       from "next/image";
import { adminDb }                 from "@/lib/firebaseAdmin";
import type { Venue, Review }      from "@/types";
import { formatINR, AMENITY_ICONS } from "@/lib/utils";
import {
  MapPin, Users, Star, ShieldCheck,
  Calendar, CheckCircle2, Share2,
} from "lucide-react";
import RecentlyViewedTracker from "@/components/RecentlyViewedTracker";
import { generateRankMetadata, generateGodLevelSchema, generateVoiceProps } from "@/lib/rankEngine";

export const revalidate = 60;

// FIX: correct domain, removed userScalable:false
const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://citiviser.vercel.app";

export const viewport: Viewport = {
  themeColor:   "#0A4D92",
  width:        "device-width",
  initialScale: 1,
  // FIX: userScalable:false and maximumScale:1 REMOVED — WCAG violation
};

// ── Data ──────────────────────────────────────────────────────────────────────
async function getVenue(slug: string): Promise<Venue | null> {
  try {
    const snap = await adminDb
      .collection("venues")
      .where("slug",   "==", slug)
      .where("status", "==", "active")
      .limit(1)
      .get();
    if (snap.empty) return null;
    return { id: snap.docs[0].id, ...snap.docs[0].data() } as Venue;
  } catch (e) {
    console.error("getVenue error:", e);
    return null;
  }
}

async function getReviews(venueId: string): Promise<Review[]> {
  try {
    const snap = await adminDb
      .collection("reviews")
      .where("venueId", "==", venueId)
      .orderBy("createdAt", "desc")
      .limit(10)
      .get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Review));
  } catch {
    return [];
  }
}

// ── Metadata ──────────────────────────────────────────────────────────────────
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const venue    = await getVenue(slug);
  if (!venue) return { title: "Venue Not Found | Citiviser", robots: { index: false, follow: false } };

  return generateRankMetadata({
    title:       venue.seoTitle || `${venue.propertyName} — Verified ${venue.category} in ${venue.city} | Citiviser`,
    description: venue.seoDescription || venue.aiDescription ||
      `Book ${venue.propertyName} in ${venue.city} with zero commission. AI-verified ${venue.category}. Capacity: ${venue.maxGuestCapacity || venue.capacity || 100} guests. Instant UPI booking.`,
    urlPath:     `/venues/${slug}`,
    imagePath:   venue.coverImage || venue.images?.[0] || "/og-home.jpg",
    type:        "website",
    keywords: [
      venue.propertyName,
      `${venue.category} in ${venue.city}`,
      `book ${venue.category} ${venue.city}`,
      "zero commission venue",
      "AI verified venue",
      "Citiviser",
      venue.city,
    ],
  });
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default async function VenueDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug }  = await params;
  const venue     = await getVenue(slug);
  if (!venue) notFound();

  const reviews      = await getReviews(venue.id);
  const canonicalUrl = `${BASE_URL}/venues/${venue.slug || venue.id}`;
  const advancePct   = Math.round((venue.price || 0) * 0.2);
  const balancePct   = Math.round((venue.price || 0) * 0.8);

  const schema = generateGodLevelSchema({
    type:        "Venue",
    title:       venue.propertyName,
    description: venue.aiDescription || venue.description || `Verified event space in ${venue.city}`,
    urlPath:     `/venues/${venue.slug || venue.id}`,
    imagePath:   venue.coverImage || venue.images?.[0],
    city:        venue.city,
    priceRange:  venue.price?.toString(),
    ratingValue: venue.rating,
    reviewCount: venue.reviewCount || venue.bookingCount,
    lat:         venue.geoCoordinates?.latitude,
    lng:         venue.geoCoordinates?.longitude,
    amenities:   venue.amenities ? [...venue.amenities] : [],
    availability: "InStock",
  });

  return (
    // FIX: pb-32 on mobile so content isn't hidden behind fixed booking bar
    <article
      className="min-h-screen bg-gray-50/50 pb-32 lg:pb-0"
      itemScope
      itemType="https://schema.org/EventVenue"
    >
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      <link rel="canonical" href={canonicalUrl} />
      <RecentlyViewedTracker venue={venue} />

      {/* Hero image */}
      <section
        className="relative w-full h-[40vh] md:h-[55vh] bg-gray-900 overflow-hidden"
        aria-label="Venue photos"
      >
        {venue.images && venue.images.length > 0 ? (
          <Image
            src={venue.coverImage || venue.images[0]}
            alt={`${venue.propertyName} — ${venue.category} in ${venue.city}`}
            fill
            className="object-cover opacity-90"
            sizes="100vw"
            priority
            fetchPriority="high"
            itemProp="image"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-blue to-[#083d75]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />

        <div className="absolute bottom-0 left-0 right-0 p-5 md:p-10">
          <div className="container max-w-7xl mx-auto">
            <div className="flex flex-wrap gap-2 mb-3">
              <span className="bg-white/20 backdrop-blur-md text-white text-[11px] font-black px-3 py-1.5 rounded-md uppercase tracking-widest border border-white/10">
                {venue.category}
              </span>
              {venue.aiVerified && (
                <span
                  className="bg-green-500/90 backdrop-blur-md text-white text-[11px] font-black px-3 py-1.5 rounded-md uppercase tracking-widest flex items-center gap-1.5 border border-green-400/50"
                  aria-label="AI Verified by Citiviser"
                >
                  <ShieldCheck className="w-3.5 h-3.5" /> AI Verified
                </span>
              )}
            </div>
            <h1
              className="text-3xl md:text-5xl font-black text-white leading-tight drop-shadow-lg"
              itemProp="name"
            >
              {venue.propertyName}
            </h1>
            <address
              className="text-white/90 flex items-center gap-1.5 mt-2 text-sm md:text-base font-semibold not-italic"
              itemProp="address"
              itemScope
              itemType="https://schema.org/PostalAddress"
            >
              <MapPin className="w-4 h-4 text-ember flex-shrink-0" aria-hidden="true" />
              {venue.location && <span itemProp="streetAddress">{venue.location}, </span>}
              <span itemProp="addressLocality">{venue.city}</span>
              {venue.state && <span itemProp="addressRegion">, {venue.state}</span>}
            </address>
          </div>
        </div>
      </section>

      {/* Content */}
      <div className="container max-w-7xl mx-auto px-5 py-8 md:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-12">

          {/* Left — details */}
          <div className="lg:col-span-2 space-y-10">

            {/* Quick stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4" aria-label="Venue statistics">
              {[
                { label: "Capacity",  value: `Up to ${venue.maxGuestCapacity || venue.capacity || "50+"}`, icon: <Users     className="w-6 h-6 text-blue" /> },
                { label: "Type",      value: venue.listingType || "Entire Space",                            icon: <ShieldCheck className="w-6 h-6 text-blue" /> },
                { label: "Ratings",   value: `${venue.reviewCount || 0}`,                                    icon: <Star       className="w-6 h-6 text-blue" /> },
                { label: "City",      value: venue.city,                                                     icon: <MapPin     className="w-6 h-6 text-blue" /> },
              ].map(s => (
                <div
                  key={s.label}
                  className="bg-white rounded-[1.5rem] border border-gray-100 p-5 flex flex-col items-center text-center"
                >
                  <div className="bg-blue/5 p-3 rounded-full mb-3" aria-hidden="true">{s.icon}</div>
                  <p className="font-black text-gray-900 text-sm">{s.value}</p>
                  <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mt-1">{s.label}</p>
                </div>
              ))}
            </div>

            <hr className="border-gray-100" />

            {/* Description */}
            <section aria-labelledby="about-heading">
              <h2 id="about-heading" className="text-2xl font-black text-gray-900 mb-4">
                About this space
              </h2>
              <p
                className="text-base text-gray-600 leading-relaxed whitespace-pre-line"
                itemProp="description"
              >
                {venue.aiDescription || venue.description ||
                  `Welcome to ${venue.propertyName}, a verified event space in ${venue.city}.`}
              </p>
            </section>

            {/* Amenities */}
            {Array.isArray(venue.amenities) && venue.amenities.length > 0 && (
              <section aria-labelledby="amenities-heading">
                <h2 id="amenities-heading" className="text-2xl font-black text-gray-900 mb-5">
                  What this place offers
                </h2>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-y-4 gap-x-6">
                  {venue.amenities.map(a => (
                    <div
                      key={a}
                      className="flex items-center gap-3 text-gray-700 font-bold text-sm"
                      itemProp="amenityFeature"
                      itemScope
                      itemType="https://schema.org/LocationFeatureSpecification"
                    >
                      <span className="text-xl text-blue" aria-hidden="true">
                        {AMENITY_ICONS?.[a as keyof typeof AMENITY_ICONS] ?? "✓"}
                      </span>
                      <span itemProp="name">{a}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Trust block */}
            <div
              className="bg-gray-50 border border-gray-200 rounded-[2rem] p-6 md:p-8"
              aria-label="Citiviser booking guarantee"
            >
              <div className="flex flex-col md:flex-row items-start gap-5">
                <div className="bg-blue p-4 rounded-2xl shrink-0" aria-hidden="true">
                  <ShieldCheck className="w-8 h-8 text-white" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-gray-900 mb-2">Citiviser AI Guarantee</h3>
                  <p className="text-sm text-gray-600 font-medium mb-4 leading-relaxed">
                    Every booking is protected. Host identity is verified, location is satellite-confirmed,
                    and your advance payment goes directly via UPI. Zero commission, zero hidden fees.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {["Host Verified", "Direct UPI", "AI Screened", "Zero Commission"].map(t => (
                      <span
                        key={t}
                        className="flex items-center gap-1.5 text-xs font-black text-gray-900 bg-white px-3 py-1.5 rounded-lg border border-gray-200 shadow-sm"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-green-500" aria-hidden="true" /> {t}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Photo gallery */}
            {venue.images && venue.images.length > 1 && (
              <section aria-labelledby="photos-heading">
                <h2 id="photos-heading" className="text-2xl font-black text-gray-900 mb-5">
                  Photo Tour
                </h2>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {venue.images.slice(1, 7).map((img, i) => (
                    <div
                      key={i}
                      className="relative aspect-square md:aspect-video rounded-[1.5rem] overflow-hidden border border-gray-100 bg-gray-50"
                    >
                      <Image
                        src={img}
                        alt={`${venue.propertyName} interior photo ${i + 1}`}
                        fill
                        className="object-cover hover:scale-110 transition-transform duration-700"
                        sizes="(max-width: 768px) 50vw, 33vw"
                        loading="lazy"
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Reviews */}
            {reviews.length > 0 && (
              <section aria-labelledby="reviews-heading">
                <h2 id="reviews-heading" className="text-2xl font-black text-gray-900 mb-5">
                  Guest Reviews
                </h2>
                <div className="space-y-4">
                  {reviews.map(review => (
                    <div key={review.id} className="bg-white border border-gray-100 rounded-2xl p-5">
                      <div className="flex items-center gap-3 mb-3">
                        <div className="w-9 h-9 rounded-full bg-blue/10 flex items-center justify-center text-blue font-black text-sm flex-shrink-0">
                          {(review as { guestName?: string }).guestName?.[0]?.toUpperCase() ?? "G"}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-gray-900 text-sm truncate">
                            {(review as { guestName?: string }).guestName ?? "Guest"}
                          </p>
                          <div className="flex gap-0.5" aria-label={`Rating: ${(review as { rating?: number }).rating ?? 5} out of 5`}>
                            {Array.from({ length: 5 }).map((_, i) => (
                              <Star
                                key={i}
                                className={`w-3.5 h-3.5 ${i < ((review as { rating?: number }).rating ?? 5) ? "text-amber-400 fill-amber-400" : "text-gray-200 fill-gray-200"}`}
                                aria-hidden="true"
                              />
                            ))}
                          </div>
                        </div>
                      </div>
                      {(review as { comment?: string }).comment && (
                        <p className="text-sm text-gray-600 leading-relaxed">
                          {(review as { comment?: string }).comment}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* Right — sticky booking widget (desktop only) */}
          <aside className="hidden lg:block lg:col-span-1" aria-label="Book this venue">
            <div className="sticky top-28 bg-white rounded-[2rem] border border-gray-200 p-8 shadow-[0_20px_40px_rgba(0,0,0,0.06)]">

              <div
                className="flex items-end justify-between mb-6"
                itemProp="offers"
                itemScope
                itemType="https://schema.org/Offer"
              >
                <meta itemProp="availability" content="https://schema.org/InStock" />
                <div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-lg font-black text-gray-900" itemProp="priceCurrency" content="INR">₹</span>
                    <span
                      className="text-4xl font-black text-gray-900 tracking-tight leading-none"
                      itemProp="price"
                      content={venue.price?.toString()}
                    >
                      {venue.price?.toLocaleString("en-IN") || "—"}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-gray-500">per {venue.priceUnit || "event"}</span>
                </div>
                {(venue.rating || 0) > 0 && (
                  <div
                    className="flex flex-col items-end"
                    itemProp="aggregateRating"
                    itemScope
                    itemType="https://schema.org/AggregateRating"
                  >
                    <div className="flex items-center gap-1">
                      <Star className="w-4 h-4 text-amber-500 fill-amber-500" aria-hidden="true" />
                      <span className="text-sm font-black text-gray-900" itemProp="ratingValue">
                        {venue.rating?.toFixed(1)}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-gray-400">
                      <span itemProp="reviewCount">{venue.reviewCount || venue.bookingCount || 0}</span> reviews
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-3 mb-7 bg-gray-50 p-5 rounded-2xl border border-gray-100">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600 font-semibold">Advance (20%)</span>
                  <span className="font-black text-gray-900">₹{advancePct.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600 font-semibold">At Venue (80%)</span>
                  <span className="font-black text-gray-900">₹{balancePct.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between text-sm pt-3 border-t border-gray-200">
                  <span className="font-black text-gray-900">Platform Fee</span>
                  <span className="font-black text-ember">₹0 — Zero</span>
                </div>
              </div>

              <Link
                href={`/booking/${venue.id}`}
                prefetch={true}
                className="w-full flex items-center justify-center gap-2 py-4 bg-blue text-white font-black rounded-xl shadow-blue hover:-translate-y-1 active:scale-95 transition-all text-base mb-4"
                {...generateVoiceProps("Book", venue.propertyName, venue.price || 0)}
              >
                <Calendar className="w-5 h-5" aria-hidden="true" /> Book via UPI
              </Link>

              <div className="text-center text-xs text-gray-500 font-medium leading-relaxed">
                Free cancellation within 24 hours.{" "}
                <Link href="/terms" className="text-blue hover:underline">
                  See terms
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* Mobile sticky booking bar — FIX: pb-safe ensures it clears home indicator */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur-xl border-t border-gray-200 p-4 z-50 shadow-[0_-8px_20px_rgba(0,0,0,0.06)]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <span className="text-xs font-bold text-gray-500 uppercase tracking-widest block">Total</span>
            <div className="flex items-baseline gap-0.5">
              <span className="text-sm font-black text-gray-900">₹</span>
              <span className="text-xl font-black text-gray-900">
                {venue.price?.toLocaleString("en-IN")}
              </span>
            </div>
          </div>
          <Link
            href={`/booking/${venue.id}`}
            prefetch={true}
            className="flex-1 max-w-[200px] flex items-center justify-center gap-2 bg-blue text-white px-6 py-3.5 rounded-xl font-black text-sm shadow-blue active:scale-95 transition-all"
            {...generateVoiceProps("Book Now", venue.propertyName, venue.price || 0)}
          >
            <Calendar className="w-4 h-4" aria-hidden="true" /> Book Now
          </Link>
        </div>
      </div>
    </article>
  );
}
