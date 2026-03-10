// app/venues/[slug]/page.tsx
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { adminDb } from "@/lib/firebaseAdmin";
import type { Venue, Review } from "@/types";
import { formatINR, formatDate, AMENITY_ICONS } from "@/lib/utils";
import { MapPin, Users, Star, Shield, Calendar } from "lucide-react";
import SchemaBuilder from '@/components/SchemaBuilder';
import RecentlyViewedTracker from "@/components/RecentlyViewedTracker";

// ── 1. CONFIG & TYPES ─────────────────────────────────────────────────────
export const dynamic = "force-dynamic";

interface Props { 
  params: Promise<{ slug: string }> 
}

// ── 2. DATA FETCHERS ──────────────────────────────────────────────────────
async function getVenue(slug: string): Promise<Venue | null> {
  try {
    const snap = await adminDb.collection("venues")
      .where("slug", "==", slug)
      .where("status", "==", "active")
      .limit(1)
      .get();
      
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...d.data() } as Venue;
  } catch { 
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

// ── 3. DYNAMIC SEO METADATA ───────────────────────────────────────────────
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const venue = await getVenue(slug);
  
  if (!venue) return { title: "Venue Not Found | Citiviser" };
  
  return {
    title: venue.seoTitle || `${venue.propertyName} — ${venue.category} in ${venue.city}`,
    description: venue.seoDescription || venue.aiDescription || venue.description,
    alternates: { canonical: `/venues/${slug}` },
  };
}

// ── 4. MAIN PAGE COMPONENT ────────────────────────────────────────────────
export default async function VenueDetailPage({ params }: Props) {
  // Await the Next.js 16 params promise
  const { slug } = await params;
  const venue = await getVenue(slug);
  
  if (!venue) notFound();
  const reviews = await getReviews(venue.id);

  // Prepare data for the SchemaBuilder
  const schemaData = {
    name: venue.propertyName,
    description: venue.aiDescription || venue.description,
    slug: venue.slug,
    image: venue.images?.[0] || "",
    city: venue.city,
    priceRange: venue.price ? formatINR(venue.price) : "₹₹₹"
  };

  return (
    <main className="min-h-screen bg-slate-50">
      
      {/* 🤖 AEO/GEO Schema Injection */}
      <SchemaBuilder type="venue_single" data={schemaData} />

      {/* 👁️ INVISIBLE TRACKER: Logs this venue to the homepage recently viewed bar */}
      <RecentlyViewedTracker venue={venue} />

      {/* ── HERO IMAGES ────────────────────────────────────────────────── */}
      <div className="relative bg-slate-900 h-72 md:h-[420px] overflow-hidden">
        {venue.images && venue.images.length > 0 ? (
          <Image 
            src={venue.images[0]} 
            alt={venue.propertyName} 
            fill 
            className="object-cover opacity-90"
            sizes="100vw" 
            priority 
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0A4D92] to-blue-600" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
        
        <div className="absolute bottom-6 left-0 right-0">
          <div className="container max-w-7xl mx-auto px-4">
            <div className="flex flex-col md:flex-row items-start md:items-end justify-between gap-4">
              <div>
                {venue.aiVerified && (
                  <span className="inline-flex items-center gap-1 bg-green-500/90 text-white text-xs font-black px-3 py-1 rounded-full mb-3 shadow-sm backdrop-blur-md">
                    <Shield className="w-3.5 h-3.5" /> AI Verified
                  </span>
                )}
                <h1 className="font-display font-black text-3xl md:text-5xl text-white drop-shadow-md">
                  {venue.propertyName}
                </h1>
                <p className="text-white/90 flex items-center gap-1.5 mt-2 text-sm md:text-base font-medium">
                  <MapPin className="w-4 h-4 text-[#F26B21]" /> {venue.location}, {venue.city}
                </p>
              </div>
              
              <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 text-left md:text-right border border-white/20 shadow-xl">
                <p className="text-white/80 text-xs font-bold uppercase tracking-wider mb-0.5">Starting from</p>
                <p className="text-white font-black text-3xl">{formatINR(venue.price)}</p>
                <p className="text-white/70 text-xs font-medium">per {venue.priceUnit || "day"}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── MAIN CONTENT ───────────────────────────────────────────────── */}
      <div className="container max-w-7xl mx-auto px-4 py-12">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">

          {/* LEFT CONTENT (Details, Amenities, Gallery, Reviews) */}
          <div className="lg:col-span-2 space-y-10">
            
            {/* Quick Stats Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                { label: "Category", value: venue.category, icon: "🏢" },
                { label: "Capacity", value: `${venue.capacity} guests`, icon: "👥" },
                { label: "Type", value: venue.listingType || "Entire Venue", icon: "📋" },
                { label: "Reviews", value: `${venue.reviewCount || 0} reviews`, icon: "⭐" },
              ].map((s, idx) => (
                <div key={idx} className="bg-white rounded-2xl border border-slate-200 p-5 text-center shadow-sm hover:shadow-md transition-shadow">
                  <p className="text-3xl mb-2">{s.icon}</p>
                  <p className="font-bold text-slate-900 text-sm md:text-base">{s.value}</p>
                  <p className="text-xs text-slate-500 font-medium mt-1">{s.label}</p>
                </div>
              ))}
            </div>

            {/* Description */}
            <div className="bg-white rounded-3xl border border-slate-200 p-8 shadow-sm">
              <h2 className="font-bold text-xl text-slate-900 mb-4">About this venue</h2>
              <p className="text-slate-600 leading-relaxed text-base whitespace-pre-line">
                {venue.aiDescription || venue.description || "No description provided."}
              </p>
            </div>

            {/* Amenities */}
            {venue.amenities && venue.amenities.length > 0 && (
              <div className="bg-white rounded-3xl border border-slate-200 p-8 shadow-sm">
                <h2 className="font-bold text-xl text-slate-900 mb-5">Amenities</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {venue.amenities.map(a => (
                    <div key={a} className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl text-sm font-semibold text-slate-700 border border-slate-100">
                      <span className="text-[#0A4D92]">{AMENITY_ICONS?.[a] ?? "✓"}</span> 
                      {a}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Gallery Grid */}
            {venue.images && venue.images.length > 1 && (
              <div className="bg-white rounded-3xl border border-slate-200 p-8 shadow-sm">
                <h2 className="font-bold text-xl text-slate-900 mb-5">Photos</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  {venue.images.slice(1, 7).map((img, i) => (
                    <div key={i} className="relative aspect-video rounded-xl overflow-hidden border border-slate-100">
                      <Image 
                        src={img} 
                        alt={`${venue.propertyName} photo ${i + 2}`} 
                        fill 
                        className="object-cover hover:scale-105 transition-transform duration-500"
                        sizes="(max-width: 640px) 50vw, 33vw" 
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Reviews Section */}
            <div className="bg-white rounded-3xl border border-slate-200 p-8 shadow-sm">
              <div className="flex items-center gap-3 mb-6 pb-4 border-b border-slate-100">
                <h2 className="font-bold text-xl text-slate-900">Reviews</h2>
                {venue.rating > 0 && (
                  <div className="flex items-center gap-1.5 bg-amber-50 px-3 py-1 rounded-full">
                    <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                    <span className="font-black text-amber-700">{venue.rating.toFixed(1)}</span>
                    <span className="text-amber-600/80 text-xs font-bold">({venue.reviewCount})</span>
                  </div>
                )}
              </div>
              
              {reviews.length > 0 ? (
                <div className="space-y-6">
                  {reviews.map(r => (
                    <div key={r.id} className="border-b border-slate-100 pb-6 last:border-0 last:pb-0">
                      <div className="flex items-center gap-3 mb-3">
                        <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center text-sm font-black text-[#0A4D92] uppercase">
                          {r.reviewerName?.[0] || "U"}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900">{r.reviewerName}</p>
                          <p className="text-xs text-slate-400 font-medium">{formatDate(r.createdAt)}</p>
                        </div>
                        <div className="ml-auto flex items-center gap-0.5">
                          {[...Array(5)].map((_, i) => (
                            <Star key={i} className={`w-3.5 h-3.5 ${i < r.rating ? "text-amber-400 fill-amber-400" : "text-slate-200 fill-slate-200"}`} />
                          ))}
                        </div>
                      </div>
                      <p className="text-sm text-slate-600 leading-relaxed pl-13">{r.body}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8">
                  <Star className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                  <p className="text-slate-500 font-medium">No reviews yet. Be the first to review after your event!</p>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT CONTENT (Sticky Booking Widget) */}
          <aside className="lg:col-span-1">
            <div className="sticky top-24 bg-white rounded-3xl border border-slate-200 p-8 shadow-xl">
              <div className="flex items-baseline gap-1 mb-2">
                <span className="font-display font-black text-3xl md:text-4xl text-slate-900">{formatINR(venue.price)}</span>
                <span className="text-slate-500 text-sm font-medium">/{venue.priceUnit || "day"}</span>
              </div>
              <p className="text-xs font-bold text-[#F26B21] uppercase tracking-wider mb-6">20% advance · 80% on event day</p>

              <div className="space-y-4 mb-8 bg-slate-50 p-5 rounded-2xl border border-slate-100">
                {[
                  ["Advance to pay now", formatINR(Math.round((venue.price || 0) * 0.2))],
                  ["Balance on event day", formatINR(Math.round((venue.price || 0) * 0.8))],
                  ["Platform fee (10%)", "Zero"],
                ].map(([l, v]) => (
                  <div key={l} className="flex items-center justify-between text-sm">
                    <span className="text-slate-600 font-medium">{l}</span>
                    <span className={`font-bold ${v === "Zero" ? "text-green-600" : "text-slate-900"}`}>{v}</span>
                  </div>
                ))}
              </div>

              <Link href={`/booking/${venue.id}`}
                className="w-full flex items-center justify-center gap-2 py-4 bg-gradient-to-r from-[#F26B21] to-orange-600 text-white font-bold rounded-2xl shadow-lg hover:shadow-orange-500/30 active:scale-95 transition-all text-lg mb-6">
                <Calendar className="w-5 h-5" /> Book This Venue
              </Link>

              <div className="space-y-3">
                <div className="flex items-center gap-3 text-sm text-slate-600 font-medium">
                  <div className="w-8 h-8 rounded-full bg-green-50 flex items-center justify-center shrink-0">
                    <Shield className="w-4 h-4 text-green-600" />
                  </div>
                  Secure UPI payment — UTR verified
                </div>
                <div className="flex items-center gap-3 text-sm text-slate-600 font-medium">
                  <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4 text-[#0A4D92]" />
                  </div>
                  Capacity: up to {venue.capacity} guests
                </div>
              </div>

              <div className="mt-6 p-4 bg-amber-50 border border-amber-100/50 rounded-2xl text-xs font-semibold text-amber-800 leading-relaxed text-center">
                ⏰ Cancellation: 72+ hrs = 50% refund <br/> Under 24 hrs = no refund
              </div>
            </div>
          </aside>
          
        </div>
      </div>
    </main>
  );
                  }
                  
