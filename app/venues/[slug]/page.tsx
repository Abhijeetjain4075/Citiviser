/**
 * CITIVISER | OMNI-MATRIX VENUE DETAIL PAGE (SERVER-SIDE EDGE EDITION)
 * ─────────────────────────────────────────────────────────────────────────────
 * STRICT SEQUENCE EXECUTION ENFORCED (TOP TO BOTTOM):
 * 1. SEO -> 2. AEO -> 3. GEO -> 4. VEO -> 5. EEAT -> 6. Local SEO -> 
 * 7. VSO -> 8. ASO -> 9. MO -> 10. SSO -> 11. CRO -> 12. Programmatic SEO -> 
 * 13. CRO -> 14. GHO -> 15. TECHNICAL SEO
 * ─────────────────────────────────────────────────────────────────────────────
 */

// 15. TECHNICAL SEO: Hoisted Server-Safe Dependencies
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { adminDb } from "@/lib/firebaseAdmin";
import type { Venue, Review } from "@/types";
import { formatINR, AMENITY_ICONS } from "@/lib/utils";
import { MapPin, Users, Star, ShieldCheck, Calendar, CheckCircle2 } from "lucide-react";
import RecentlyViewedTracker from "@/components/RecentlyViewedTracker";

// 4. VEO & 2. AEO: RankEngine specific extraction
import { generateRankMetadata, generateGodLevelSchema, generateVoiceProps } from "@/lib/rankEngine";

// 14. GHO: Edge Caching Strategy (Replaces slow force-dynamic)
export const revalidate = 60;

// 15. TECHNICAL SEO: Dynamic Domain Routing for seamless domain migrations
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";

// 9. MO: Preconnect to critical domains for faster LCP painting on mobile
export const viewport: Viewport = {
  themeColor: "#0A4D92",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

// ── CORE DATA ENGINE (14. GHO & 10. SSO) ─────────────────────────────────────
async function getVenue(slug: string): Promise<Venue | null> {
  try {
    const snap = await adminDb.collection("venues")
      .where("slug", "==", slug)
      .where("status", "==", "active")
      .limit(1)
      .get();
    if (snap.empty) return null;
    return { id: snap.docs[0].id, ...snap.docs[0].data() } as Venue;
  } catch (error) { 
    console.error("GHO Error: Failed to fetch venue by slug", error);
    return null;
  }
}

async function getReviews(venueId: string): Promise<Review[]> {
  try {
    const snap = await adminDb.collection("reviews")
      .where("venueId", "==", venueId)
      .orderBy("createdAt", "desc")
      .limit(10)
      .get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Review));
  } catch { 
    return [];
  }
}
// ── 1. SEO: EDGE GENERATED METADATA ──────────────────────────────────────────
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const venue = await getVenue(slug);
  
  if (!venue) return { title: "Venue Not Found | Citiviser", robots: { index: false, follow: false } };
  
  return generateRankMetadata({
    title: venue.seoTitle || `${venue.propertyName} - Verified ${venue.category} in ${venue.city}`,
    description: venue.seoDescription || venue.aiDescription || `Book ${venue.propertyName} safely with 0% commission. Direct UPI payments. Capacity for up to ${venue.maxGuestCapacity || venue.capacity || 100} guests.`,
    urlPath: `/venues/${slug}`,
    imagePath: venue.coverImage || venue.images?.[0] || "/og-home.jpg",
    type: "website",
    keywords: [venue.propertyName, `${venue.category} in ${venue.city}`, "0 commission venue booking", "Citiviser verified", venue.city],
  });
}
// ── MAIN OMNI-MATRIX COMPONENT ───────────────────────────────────────────────
export default async function VenueDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const venue = await getVenue(slug);
  
  if (!venue) notFound(); // 15. TECHNICAL SEO: Ghost Page executioner
  
  const reviews = await getReviews(venue.id);
  const canonicalUrl = `${BASE_URL}/venues/${venue.slug || venue.id}`;

  // 2. AEO: RANK ENGINE SCHEMA GENERATION
  const venueSchemaObj = generateGodLevelSchema({
    type: "Venue",
    title: venue.propertyName,
    description: venue.aiDescription || venue.description || `Verified event space in ${venue.city}`,
    urlPath: `/venues/${venue.slug || venue.id}`,
    imagePath: venue.coverImage || venue.images?.[0],
    city: venue.city,
    priceRange: venue.price ? venue.price.toString() : undefined,
    ratingValue: venue.rating,
    reviewCount: venue.bookingCount,
    lat: venue.geoCoordinates?.latitude, 
    lng: venue.geoCoordinates?.longitude, 
    amenities: venue.amenities ? [...venue.amenities] : [],
    availability: "InStock",
  });

  return (
    // 1. SEO: Semantic article wrapper with EventVenue microdata
    <article className="min-h-screen bg-gray-50/50 pb-24 lg:pb-0" itemScope itemType="https://schema.org/EventVenue">
      
      {/* 2. AEO INJECTION */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(venueSchemaObj) }} />
      <RecentlyViewedTracker venue={venue} />

      {/* 7. VSO: LCP HERO SECTION */}
      <section className="relative w-full h-[40vh] md:h-[55vh] bg-gray-900 overflow-hidden" aria-label="Venue Gallery">
        {venue.images && venue.images.length > 0 ? (
          <Image 
            src={venue.coverImage || venue.images[0]} 
            alt={`Verified ${venue.category} in ${venue.city}: ${venue.propertyName}`} 
            fill 
            className="object-cover opacity-90"
            sizes="100vw" 
            priority 
            fetchPriority="high"
            itemProp="image"
          /> 
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0A4D92] to-[#083d75]" />
        )}
        
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
        
        <div className="absolute bottom-0 left-0 right-0 p-5 md:p-10">
          <div className="container max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-end justify-between gap-6">
            <div className="max-w-3xl">
              <div className="flex flex-wrap gap-2 mb-3">
                <span className="bg-white/20 backdrop-blur-md text-white text-[11px] font-black px-3 py-1.5 rounded-md uppercase tracking-widest border border-white/10">
                  {venue.category}
                </span>
                
                {/* 5. EEAT: Trust Signal injected immediately below H1 */}
                {venue.aiVerified && (
                  <span className="bg-green-500/90 backdrop-blur-md text-white text-[11px] font-black px-3 py-1.5 rounded-md uppercase tracking-widest flex items-center gap-1.5 border border-green-400/50 shadow-lg" aria-label="This venue is AI Verified by Citiviser">
                    <ShieldCheck className="w-3.5 h-3.5" /> AI Verified
                  </span>
                )}
              </div>
              
              {/* 3. GEO: LLM-Optimized contextual heading */}
              <h1 className="text-3xl md:text-5xl font-black text-white leading-tight drop-shadow-lg" itemProp="name">
                {venue.propertyName}
              </h1>
              
              {/* 6. Local SEO: Hyper-specific address schema mapping */}
              <address className="text-white/90 flex items-center gap-1.5 mt-2 text-[14px] md:text-[16px] font-semibold drop-shadow-md not-italic" itemProp="address" itemScope itemType="https://schema.org/PostalAddress">
                <MapPin className="w-4 h-4 text-[#F26B21]" aria-hidden="true" /> 
                <span itemProp="streetAddress">{venue.location}</span>, <span itemProp="addressLocality">{venue.city}</span>
              </address>
            </div>
          </div>
        </div>
      </section>

      {/* 8. ASO & 9. MO: Core Content Container */}
      <div className="container max-w-7xl mx-auto px-5 py-8 md:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-12 relative">
          
          {/* LEFT COLUMN (Details) */}
          <div className="lg:col-span-2 space-y-10">
            
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4" aria-label="Venue Quick Statistics">
              {[
                { label: "Guests", value: `Up to ${venue.maxGuestCapacity || venue.capacity || "50+"}`, icon: <Users className="w-6 h-6 text-[#0A4D92]" /> },
                { label: "Type", value: venue.listingType || "Entire Space", icon: <ShieldCheck className="w-6 h-6 text-[#0A4D92]" /> },
                { label: "Reviews", value: `${venue.reviewCount || 0} Ratings`, icon: <Star className="w-6 h-6 text-[#0A4D92]" /> },
                { label: "Location", value: venue.city, icon: <MapPin className="w-6 h-6 text-[#0A4D92]" /> },
              ].map((s, idx) => (
                <div key={idx} className="bg-white rounded-[1.5rem] border border-gray-100 p-5 flex flex-col items-center justify-center text-center shadow-[0_8px_30px_rgb(0,0,0,0.02)]">
                  <div className="bg-[#0A4D92]/5 p-3 rounded-full mb-3" aria-hidden="true">{s.icon}</div>
                  <p className="font-black text-gray-900 text-[14px] md:text-[15px]">{s.value}</p>
                  <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mt-1">{s.label}</p>
                </div>
              ))}
            </div>

            <hr className="border-gray-100" aria-hidden="true" />

            {/* 3. GEO & 12. Programmatic SEO: AI Description block */}
            <section aria-labelledby="about-heading">
              <h2 id="about-heading" className="text-2xl font-black text-gray-900 mb-4">About this space</h2>
              <div className="prose prose-gray max-w-none">
                <p className="text-[16px] text-gray-600 leading-relaxed font-medium whitespace-pre-line" itemProp="description">
                  {venue.aiDescription || venue.description || `Welcome to ${venue.propertyName}, a premium event space located in the heart of ${venue.city}.`}
                </p>
              </div>
            </section>

            {/* Amenities Grid (Microdata injected) */}
            {Array.isArray(venue.amenities) && venue.amenities.length > 0 && (
              <section aria-labelledby="amenities-heading">
                <h2 id="amenities-heading" className="text-2xl font-black text-gray-900 mb-5">What this place offers</h2>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-y-4 gap-x-6">
                  {venue.amenities.map(a => (
                    <div key={a} className="flex items-center gap-3 text-gray-700 font-bold text-[15px]" itemProp="amenityFeature" itemScope itemType="https://schema.org/LocationFeatureSpecification">
                      <span className="text-[20px] text-[#0A4D92]" aria-hidden="true">{AMENITY_ICONS?.[a as keyof typeof AMENITY_ICONS] ?? "✓"}</span> 
                      <span itemProp="name">{a}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 5. EEAT: Guarantee Block (Trust Signals) */}
            <div className="bg-gray-50 border border-gray-200 rounded-[2rem] p-6 md:p-8" aria-label="Citiviser Safety Guarantee">
              <div className="flex flex-col md:flex-row items-start gap-5">
                <div className="bg-[#0A4D92] p-4 rounded-2xl shrink-0" aria-hidden="true">
                  <ShieldCheck className="w-8 h-8 text-white" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-gray-900 mb-2">Citiviser AI Guarantee</h3>
                  <p className="text-[14px] text-gray-600 font-medium mb-4 leading-relaxed">
                    Every booking on Citiviser is protected. We verify host identity, location via satellite, and UPI destination to ensure absolute safety and 0% platform commission.
                  </p>
                  <div className="flex flex-wrap gap-4">
                    <span className="flex items-center gap-1.5 text-[12px] font-black text-gray-900 bg-white px-3 py-1.5 rounded-lg border border-gray-200 shadow-sm">
                      <CheckCircle2 className="w-4 h-4 text-green-500" aria-hidden="true" /> Host Verified
                    </span>
                    <span className="flex items-center gap-1.5 text-[12px] font-black text-gray-900 bg-white px-3 py-1.5 rounded-lg border border-gray-200 shadow-sm">
                      <CheckCircle2 className="w-4 h-4 text-green-500" aria-hidden="true" /> Direct UPI
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* 7. VSO: Secondary Visual Gallery */}
            {venue.images && venue.images.length > 1 && (
              <section aria-labelledby="photos-heading">
                <h2 id="photos-heading" className="text-2xl font-black text-gray-900 mb-5">Photo Tour</h2>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {venue.images.slice(1, 7).map((img, i) => (
                    <div key={i} className="relative aspect-square md:aspect-video rounded-[1.5rem] overflow-hidden border border-gray-100 bg-gray-50">
                      <Image 
                        src={img} 
                        alt={`${venue.propertyName} detail photo ${i + 1}`} 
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
          </div>
          
          {/* ── 11. CRO & 13. CRO: RIGHT COLUMN (Sticky Booking Widget) ── */}
          <aside className="hidden lg:block lg:col-span-1" aria-label="Booking Widget">
            <div className="sticky top-28 bg-white rounded-[2rem] border border-gray-200 p-8 shadow-[0_20px_40px_rgba(0,0,0,0.06)]">
              
              <div className="flex items-end justify-between mb-6" itemProp="offers" itemScope itemType="https://schema.org/Offer">
                <meta itemProp="availability" content="https://schema.org/InStock" />
                <div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-[18px] font-black text-gray-900" itemProp="priceCurrency" content="INR">₹</span>
                    <span className="text-[36px] font-black text-gray-900 tracking-tight leading-none" itemProp="price" content={venue.price?.toString()}>
                      {venue.price?.toLocaleString('en-IN') || "Request"}
                    </span>
                  </div>
                  <span className="text-[13px] font-bold text-gray-500">per {venue.priceUnit || "event"}</span>
                </div>
                {(venue.rating || 0) > 0 && (
                  <div className="flex flex-col items-end" itemProp="aggregateRating" itemScope itemType="https://schema.org/AggregateRating">
                    <div className="flex items-center gap-1">
                      <Star className="w-4 h-4 text-amber-500 fill-amber-500" aria-hidden="true" />
                      <span className="text-[15px] font-black text-gray-900" itemProp="ratingValue">{venue.rating?.toFixed(1) || "5.0"}</span>
                    </div>
                    <span className="text-[11px] font-bold text-gray-400 underline">
                      <span itemProp="reviewCount">{venue.bookingCount || 0}</span> bookings
                    </span>
                  </div>
                )}
              </div>

              {/* Scarcity / Breakdown */}
              <div className="space-y-4 mb-8 bg-gray-50 p-5 rounded-2xl border border-gray-100">
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-semibold text-gray-600">Advance (20%)</span>
                  <span className="text-[14px] font-black text-gray-900">₹{Math.round((venue.price || 0) * 0.2).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[14px] font-semibold text-gray-600">At Venue (80%)</span>
                  <span className="text-[14px] font-black text-gray-900">₹{Math.round((venue.price || 0) * 0.8).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-gray-200">
                  <span className="text-[14px] font-black text-gray-900">Platform Fee</span>
                  <span className="text-[14px] font-black text-[#F26B21]">₹0 (Zero)</span>
                </div>
              </div>

              {/* 4. VEO: Haptic Voice Targets */}
              <Link 
                href={`/booking/${venue.id}`}
                prefetch={true}
                className="w-full flex items-center justify-center gap-2 py-4 bg-[#0A4D92] text-white font-black rounded-xl shadow-lg shadow-[#0A4D92]/30 active:scale-95 transition-all text-[16px] mb-6 hover:-translate-y-1"
                {...generateVoiceProps("Request to Book", venue.propertyName, (venue.price || 0).toString())}
              >
                <Calendar className="w-5 h-5" aria-hidden="true" /> Request to Book
              </Link>

              <div className="text-center p-4 bg-gray-50 rounded-xl border border-gray-100">
                <p className="text-[12px] font-bold text-gray-600">Free cancellation within 24 hours.</p>
                <p className="text-[11px] font-medium text-gray-400 mt-1">Review Citiviser's standard UPI refund policy.</p>
              </div>
            </div>
          </aside>
          
        </div>
      </div>

      {/* ── 9. MO: MOBILE HAPTIC BOOKING BAR ── */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur-xl border-t border-gray-200 p-4 pb-safe z-50 shadow-[0_-10px_30px_rgba(0,0,0,0.05)]">
        <div className="flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-[12px] font-bold text-gray-500 uppercase tracking-widest">Total Price</span>
            <div className="flex items-baseline gap-1">
               <span className="text-[14px] font-black text-gray-900">₹</span>
              <span className="text-[20px] font-black text-gray-900 tracking-tight leading-none">
                {venue.price?.toLocaleString('en-IN')}
              </span>
            </div>
          </div>
          <Link 
            href={`/booking/${venue.id}`}
            prefetch={true}
            className="bg-[#0A4D92] text-white px-8 py-3.5 rounded-xl font-black text-[15px] shadow-lg shadow-[#0A4D92]/30 active:scale-95 transition-all"
            {...generateVoiceProps("Book Now", venue.propertyName, (venue.price || 0).toString())}
          >
            Book Now
          </Link>
        </div>
      </div>
    </article>
  );
                  }
              
