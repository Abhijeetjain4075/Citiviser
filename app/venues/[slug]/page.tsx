// app/venues/[slug]/page.tsx
// ARCHITECTURE: God-Level SEO, Branded Trust Shield, Dual-State Concierge Logic

import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { adminDb } from "@/lib/firebaseAdmin";
import type { Venue, Review } from "@/types";
import { calcBookingAmounts, AMENITY_ICONS, formatINR } from "@/lib/utils";
import { MapPin, Users, Star, ShieldCheck, Calendar, CheckCircle2, AlertTriangle, ChevronRight, Lock } from "lucide-react";
import RecentlyViewedTracker from "@/components/RecentlyViewedTracker";
import SchemaBuilder from "@/components/SchemaBuilder";
import * as RankEngine from "@/lib/rankEngine";
import VenueBookingWidget from "@/components/VenueBookingWidget"; 

export const revalidate = 60;
const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://citiviser.vercel.app";

export const viewport: Viewport = {
  themeColor: "#0A4D92",
  width: "device-width",
  initialScale: 1,
};

// ── 1. BULLETPROOF DATA ACQUISITION ─────────────────────────────────────────
async function getVenue(slug: string): Promise<Venue | null> {
  try {
    const snap = await adminDb.collection("venues")
      .where("slug", "==", slug)
      .where("status", "in", ["active", "unclaimed"]) 
      .limit(1).get();

    if (snap.empty) return null;
    return { id: snap.docs[0].id, ...snap.docs[0].data() } as Venue;
  } catch (e: any) {
    console.error("Venue Fetch Error:", e);
    return null;
  }
}

async function getReviews(venueId: string): Promise<Review[]> {
  try {
    const snap = await adminDb.collection("reviews")
      .where("venueId", "==", venueId).orderBy("createdAt", "desc").limit(10).get();
    return snap.docs.map((d: any) => ({ id: d.id, ...d.data() } as Review));
  } catch { return []; }
}

// ── 2. METADATA ENGINE (With Zero-Image Protection) ───────────────────────
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const venue = await getVenue(slug);
  
  if (!venue) return { title: "Venue Not Found | Citiviser", robots: { index: false, follow: false } };

  const safeImage = (venue.images && venue.images.length > 0) ? venue.images[0] : `${BASE_URL}/og-home.jpg`;

  return RankEngine.generateRankMetadata({
    title: venue.seoTitle || `${venue.propertyName} — Verified ${venue.category} in ${venue.city}`,
    description: venue.seoDescription || `Secure your booking at ${venue.propertyName}, a verified ${venue.category} in ${venue.city}. Direct UPI payments with zero platform commission.`,
    urlPath: `/venues/${slug}`,
    imagePath: safeImage,
    type: "website",
    keywords: [venue.propertyName, `${venue.category} in ${venue.city}`, "verified event spaces", "zero commission venue booking", "direct owner contact", venue.city],
  });
}
// ── 3. MAIN DOM EXECUTION ───────────────────────────────────────────────────
export default async function VenueDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug }  = await params;
  const venue     = await getVenue(slug);
  if (!venue) notFound();

  const reviews      = await getReviews(venue.id);
  const canonicalUrl = `${BASE_URL}/venues/${venue.slug || venue.id}`;
  
  // 🌟 PEAK LOGIC: The State Machine Trigger
  const isUnclaimed = venue.status === "unclaimed" || venue.price === 0;
  
  const { advanceAmount, balanceAmount, platformFee } = calcBookingAmounts(venue.price || 0);

  return (
    <article className="min-h-screen bg-gray-50/50 pb-32 lg:pb-0">
      <SchemaBuilder type="venue_single" data={venue} />
      <link rel="canonical" href={canonicalUrl} />
      <RecentlyViewedTracker venue={venue} />

      <nav className="absolute top-4 left-5 md:left-10 z-10 hidden md:flex items-center gap-2 text-xs font-bold text-white/80 backdrop-blur-md bg-black/20 px-4 py-2 rounded-full border border-white/10">
        <Link href="/" className="hover:text-white transition-colors">Home</Link>
        <ChevronRight className="w-3 h-3" />
        <Link href={`/venues?city=${encodeURIComponent(venue.city || "India")}`} className="hover:text-white transition-colors">{venue.city}</Link>
        <ChevronRight className="w-3 h-3" />
        <span className="text-white truncate max-w-[150px]">{venue.propertyName}</span>
      </nav>

      {/* ── 4. THE DYNAMIC HERO (State Machine Integration) ──────────────── */}
      {!isUnclaimed && venue.images && venue.images.length > 0 ? (
        <section className="relative w-full h-[40vh] md:h-[55vh] bg-gray-900 overflow-hidden">
          <Image src={venue.coverImage || venue.images[0]} alt={venue.propertyName} fill className="object-cover opacity-90" priority fetchPriority="high" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 p-5 md:p-10">
            <div className="container max-w-7xl mx-auto">
              <div className="flex flex-wrap gap-2 mb-3">
                <span className="bg-white/20 backdrop-blur-md text-white text-[11px] font-black px-3 py-1.5 rounded-md uppercase tracking-widest border border-white/10">{venue.category}</span>
                {/* FIX (found investigating the venue-page trust report): this
                    badge previously rendered unconditionally for every active
                    venue, regardless of real verification status -- a false
                    claim on every single listing, undermining the platform's
                    core "AI-verified marketplace" positioning. Now gated on
                    venue.aiVerified, matching the same never-fabricate-a-
                    signal principle already applied to this page's own
                    SchemaBuilder call below (ratingValue/reviewCount only
                    render with real data) — see docs/DESIGN.md ADR-004. */}
                {venue.aiVerified ? (
                  <span className="bg-green-500/90 backdrop-blur-md text-white text-[11px] font-black px-3 py-1.5 rounded-md uppercase tracking-widest flex items-center gap-1.5 border border-green-400/50">
                    <ShieldCheck className="w-3.5 h-3.5" /> AI-Verified Listing
                  </span>
                ) : (
                  <span className="bg-amber-500/90 backdrop-blur-md text-white text-[11px] font-black px-3 py-1.5 rounded-md uppercase tracking-widest flex items-center gap-1.5 border border-amber-400/50">
                    <AlertTriangle className="w-3.5 h-3.5" /> Verification Pending
                  </span>
                )}
              </div>
              <h1 className="text-3xl md:text-5xl font-black text-white leading-tight drop-shadow-lg">{venue.propertyName}</h1>
              <address className="text-white/90 flex items-center gap-1.5 mt-2 text-sm md:text-base font-semibold not-italic">
                <MapPin className="w-4 h-4 text-[#FFD700] flex-shrink-0" />
                {venue.location && <span>{venue.location}, </span>}<span>{venue.city}</span>
              </address>
            </div>
          </div>
        </section>
      ) : (
        <section className="relative w-full h-[45vh] md:h-[55vh] bg-gradient-to-br from-[#0A4D92] to-[#052b54] flex flex-col items-center justify-center overflow-hidden">
          <div className="absolute inset-0 bg-[url('/mesh-pattern.png')] opacity-10 mix-blend-overlay"></div>
          <div className="relative z-10 text-center px-4 max-w-3xl">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-white font-bold text-sm mb-6 shadow-xl">
              <ShieldCheck className="w-4 h-4 text-green-400" /> Location Verified. Owner Claim Pending.
            </div>
            <h1 className="text-3xl md:text-5xl font-black text-white tracking-tight mb-4 leading-tight">
              Location Mathematically Verified
            </h1>
            <p className="text-blue-100 text-lg md:text-xl font-medium">
              Secure your dates to unlock the host&apos;s complete portfolio and visual assets.
            </p>
          </div>
        </section>
      )}
                    {/* ── 5. SEMANTIC CONTENT & FINANCIAL TRAP ─────────────────────────── */}
      <div className="container max-w-7xl mx-auto px-5 py-8 md:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-12">

          <div className="lg:col-span-2 space-y-10">
            
            {/* 🌟 STATE MACHINE: Unclaimed Logic vs Active Logic */}
            {isUnclaimed ? (
              <div className="space-y-10 animate-in fade-in duration-500">
                {/* Header for Unclaimed */}
                <div className="border-b border-gray-100 pb-8">
                  <h1 className="text-3xl md:text-4xl font-black text-gray-900 tracking-tight">{venue.propertyName}</h1>
                  <div className="flex flex-wrap items-center gap-4 mt-4 text-sm font-bold text-gray-600">
                    <span className="flex items-center gap-1.5"><MapPin className="w-4 h-4 text-[#0A4D92]"/> {venue.location}, {venue.city}</span>
                    <span className="flex items-center gap-1.5 px-3 py-1 bg-gray-100 rounded-full uppercase tracking-widest text-xs">{venue.category}</span>
                  </div>
                </div>

                {/* The Spatial Vibe */}
                <div>
                  <h2 className="text-2xl font-black text-gray-900 mb-4">Experiential Potential</h2>
                  <p className="text-gray-600 leading-relaxed text-lg whitespace-pre-wrap">
                    {venue.spatialVibe || venue.description}
                  </p>
                </div>
                
                {/* 🌟 PEAK LOGIC FIX: TypeScript Strict Mode Array Length Check */}
                {((venue.idealFor && venue.idealFor.length > 0) || venue.capacityTier) && (
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-8 shadow-sm">
                    <h3 className="text-lg font-black text-slate-900 mb-6 uppercase tracking-widest">Configuration Matrix</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-4 gap-x-8">
                      {venue.capacityTier && (
                        <div className="flex items-center gap-3 text-slate-700 font-medium">
                          <Users className="w-5 h-5 text-[#0A4D92]"/> Estimated Scale: {venue.capacityTier}
                        </div>
                      )}
                      {venue.idealFor?.map((ideal: string, i: number) => (
                        <div key={i} className="flex items-center gap-3 text-slate-700 font-medium">
                          <CheckCircle2 className="w-5 h-5 text-green-500"/> Ideal for {ideal}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* The Host Claim Trap */}
                <div className="bg-gradient-to-r from-blue-50 to-white border border-blue-100 rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-6">
                  <div>
                    <h4 className="font-black text-[#0A4D92] text-lg">Are you the owner?</h4>
                    <p className="text-sm text-gray-600 mt-1 font-medium">Claim this page to unlock direct UPI bookings at 0% commission.</p>
                  </div>
                  <Link href={`/host/claim?venueId=${venue.id}`} className="shrink-0 px-6 py-3 bg-white text-[#0A4D92] font-black uppercase tracking-widest text-xs border border-blue-200 rounded-xl shadow-sm hover:shadow-md transition-all">
                    Claim Profile
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-10">
                {/* 🌟 ORIGINAL PRESERVED ACTIVE LOGIC */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {[
                    { label: "Capacity", value: `Up to ${venue.maxGuestCapacity || venue.capacity || "50+"}`, icon: <Users className="w-6 h-6 text-blue-600" /> },
                    { label: "Type", value: venue.listingType || "Entire Space", icon: <ShieldCheck className="w-6 h-6 text-blue-600" /> },
                    // FIX: previously showed venue.reviewCount || venue.bookingCount
                    // under a "Ratings" label -- a booking COUNT displayed as if
                    // it were a rating score is actively misleading. Now shows a
                    // real star rating (derived from aiScore the same way
                    // SchemaBuilder already does) when one exists, and an honest
                    // "New listing" state rather than a fabricated "0" when it
                    // doesn't -- consistent with never showing a rating signal
                    // that isn't backed by real data (ADR-004).
                    venue.aiScore
                      ? { label: "Rating", value: `${(Number(venue.aiScore) / 20).toFixed(1)} ★`, icon: <Star className="w-6 h-6 text-blue-600 fill-blue-600" /> }
                      : { label: "Rating", value: "New listing", icon: <Star className="w-6 h-6 text-blue-600" /> },
                    { label: "City", value: venue.city, icon: <MapPin className="w-6 h-6 text-blue-600" /> },
                  ].map(s => (
                    <div key={s.label} className="bg-white rounded-[1.5rem] border border-gray-100 p-5 flex flex-col items-center text-center shadow-sm hover:border-blue-200 transition-colors">
                      <div className="bg-blue-50 p-3 rounded-full mb-3">{s.icon}</div>
                      <p className="font-black text-gray-900 text-sm">{s.value}</p>
                      <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mt-1">{s.label}</p>
                    </div>
                  ))}
                </div>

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
                <div className="bg-gray-50 border border-gray-200 rounded-[2rem] p-6 md:p-8">
                  <div className="flex flex-col md:flex-row items-start gap-5">
                    <div className="bg-blue-600 p-4 rounded-2xl shrink-0"><ShieldCheck className="w-8 h-8 text-white" /></div>
                    <div>
                      <h3 className="text-xl font-black text-gray-900 mb-2">How Your Payment Is Protected</h3>
                      <p className="text-sm text-gray-600 font-medium mb-4 leading-relaxed">
                        Citiviser never holds or touches your money. Your advance goes directly from your UPI app to this host&apos;s own verified UPI ID — no middleman, no delay. The host&apos;s ownership and documentation are verified before the listing goes live, and Citiviser takes zero commission on your booking.
                      </p>
                      <div className="flex flex-wrap gap-3">
                        {["Owner Documentation Verified", "Direct-to-Host UPI Payment", "Zero Platform Commission"].map(t => (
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
                  {venue.aiScore ? <span className="text-gray-400 font-bold text-lg ml-2">· {(Number(venue.aiScore) / 20).toFixed(1)} ★</span> : null}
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
                        {review.aiVerified && (
                          <span className="flex items-center gap-1 text-[10px] font-black text-green-700 bg-green-50 px-2 py-1 rounded-md uppercase tracking-wide">
                            <CheckCircle2 className="w-3 h-3" /> Verified stay
                          </span>
                        )}
                      </div>
                      {review.title && <p className="font-bold text-gray-900 text-sm mb-1.5">{review.title}</p>}
                      <p className="text-sm text-gray-600 leading-relaxed">{review.body}</p>
                      {review.hostResponse && (
                        <div className="mt-4 bg-gray-50 border-l-2 border-blue-600 rounded-r-xl px-4 py-3">
                          <p className="text-[11px] font-black text-gray-500 uppercase tracking-widest mb-1">Response from host</p>
                          <p className="text-sm text-gray-600">{review.hostResponse}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
                          <aside className="hidden lg:block lg:col-span-1">
            <div className="sticky top-28 bg-white rounded-[2rem] border border-gray-200 p-8 shadow-2xl">
              {isUnclaimed ? (
                <>
                  <h3 className="text-2xl font-black text-gray-900 mb-1">Direct Owner Quote</h3>
                  <p className="text-gray-500 text-sm font-medium mb-8">Skip the middleman. Secure your date directly.</p>

                  {/* The "Locked" Psychology Checklist */}
                  <div className="space-y-4 mb-8 bg-slate-50 rounded-2xl p-5 border border-slate-100">
                    <div className="flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2 font-bold text-gray-700"><MapPin className="w-4 h-4 text-green-500"/> Location</span>
                      <span className="font-black text-green-700 bg-green-100 px-2 py-1 rounded tracking-wide text-xs">VERIFIED</span>
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2 font-bold text-gray-700"><CheckCircle2 className="w-4 h-4 text-green-500"/> Category</span>
                      <span className="font-black text-green-700 bg-green-100 px-2 py-1 rounded tracking-wide text-xs">VERIFIED</span>
                    </div>
                    <div className="flex items-center justify-between text-sm opacity-50 pt-2 border-t border-slate-200">
                      <span className="flex items-center gap-2 font-bold text-gray-700"><Lock className="w-4 h-4"/> Amenities</span>
                      <span className="font-black text-gray-500 bg-gray-200 px-2 py-1 rounded tracking-wide text-xs">LOCKED</span>
                    </div>
                    <div className="flex items-center justify-between text-sm opacity-50">
                      <span className="flex items-center gap-2 font-bold text-gray-700"><Lock className="w-4 h-4"/> Pricing</span>
                      <span className="font-black text-gray-500 bg-gray-200 px-2 py-1 rounded tracking-wide text-xs">LOCKED</span>
                    </div>
                  </div>

                  {/* 🌟 INJECTED: The new Widget */}
                  <VenueBookingWidget venue={venue} />
                </>
              ) : (
                <>
                  {/* 🌟 ORIGINAL PRESERVED: Verified Booking Logic */}
                  <div className="mb-6">
                    <div className="flex items-baseline gap-1">
                      <span className="text-lg font-black text-gray-900">₹</span>
                      <span className="text-4xl font-black text-gray-900 tracking-tight leading-none">{venue.price?.toLocaleString("en-IN") || "—"}</span>
                    </div>
                    <span className="text-xs font-bold text-gray-500">per {venue.priceUnit || "day"}</span>
                  </div>
                  <div className="space-y-3 mb-7 bg-gray-50 p-5 rounded-2xl border border-gray-100">
                    <div className="flex justify-between text-sm"><span className="text-gray-600 font-semibold">Advance (20%)</span><span className="font-black text-gray-900">₹{advanceAmount.toLocaleString("en-IN")}</span></div>
                    <div className="flex justify-between text-sm"><span className="text-gray-600 font-semibold">At Venue (80%)</span><span className="font-black text-gray-900">₹{balanceAmount.toLocaleString("en-IN")}</span></div>
                    <div className="flex justify-between text-sm pt-3 border-t border-gray-200"><span className="font-black text-gray-900">Platform Fee</span><span className="font-black text-orange-600">₹{platformFee} — Zero</span></div>
                  </div>
                  <Link href={`/inquire/${venue.id}`} className="w-full flex justify-center py-4 bg-blue-600 text-white font-black rounded-xl shadow-lg hover:-translate-y-1 transition-all">Request to Book</Link>
                </>
              )}
            </div>
          </aside>
        </div>
      </div>
    </article>
  );
          }
