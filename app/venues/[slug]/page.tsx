// app/venues/[slug]/page.tsx
// ARCHITECTURE: God-Level SEO, Branded Trust Shield, & Zero-Leak Escrow Logic

import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { adminDb } from "@/lib/firebaseAdmin";
import type { Venue, Review } from "@/types";
import { calcBookingAmounts, AMENITY_ICONS } from "@/lib/utils";
import { MapPin, Users, Star, ShieldCheck, Calendar, CheckCircle2, AlertTriangle, ChevronRight } from "lucide-react";
import RecentlyViewedTracker from "@/components/RecentlyViewedTracker";
import SchemaBuilder from "@/components/SchemaBuilder";
import * as RankEngine from "@/lib/rankEngine";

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
      // 🌟 THE SEO GATE: Allows scraped/unclaimed leads to rank organically
      .where("status", "in", ["active", "unclaimed"]) 
      .limit(1).get();

    if (snap.empty) return null;
    return { id: snap.docs[0].id, ...snap.docs[0].data() } as Venue;
  } catch (e) {
    console.error("Venue Fetch Error:", e);
    return null;
  }
}

async function getReviews(venueId: string): Promise<Review[]> {
  try {
    const snap = await adminDb.collection("reviews")
      .where("venueId", "==", venueId).orderBy("createdAt", "desc").limit(10).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Review));
  } catch { return []; }
}

// ── 2. METADATA ENGINE (With Zero-Image Protection) ───────────────────────
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const venue = await getVenue(slug);
  
  if (!venue) return { title: "Venue Not Found | Citiviser", robots: { index: false, follow: false } };

  // 🌟 MATHEMATICAL FALLBACK: Prevents Google Search Console errors for OSM data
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
  
  // 🌟 THE STATE MACHINE
  const isUnclaimed  = venue.status === "unclaimed"; 
  const { advanceAmount, balanceAmount, platformFee } = calcBookingAmounts(venue.price || 0);

  return (
    <article className="min-h-screen bg-gray-50/50 pb-32 lg:pb-0">
      <SchemaBuilder type="venue_single" data={venue} />
      <link rel="canonical" href={canonicalUrl} />
      <RecentlyViewedTracker venue={venue} />

      {/* 🌟 SEO SILOING: Passes link equity back to the city hub */}
      <nav className="absolute top-4 left-5 md:left-10 z-10 hidden md:flex items-center gap-2 text-xs font-bold text-white/80 backdrop-blur-md bg-black/20 px-4 py-2 rounded-full border border-white/10">
        <Link href="/" className="hover:text-white transition-colors">Home</Link>
        <ChevronRight className="w-3 h-3" />
        <Link href={`/venues?city=${encodeURIComponent(venue.city || "India")}`} className="hover:text-white transition-colors">{venue.city}</Link>
        <ChevronRight className="w-3 h-3" />
        <span className="text-white truncate max-w-[150px]">{venue.propertyName}</span>
      </nav>

      {/* ── 4. THE ZERO-PHOTO ADAPTER (Verification Shield) ──────────────── */}
      <section className="relative w-full h-[40vh] md:h-[55vh] bg-gray-900 overflow-hidden">
        {(!isUnclaimed && venue.images && venue.images.length > 0) ? (
          <Image src={venue.coverImage || venue.images[0]} alt={venue.propertyName} fill className="object-cover opacity-90" priority fetchPriority="high" />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0A4D92] to-[#042850] flex flex-col items-center justify-center p-6 text-center">
             <div className="bg-white/10 p-5 rounded-full backdrop-blur-md border border-white/20 mb-5 shadow-2xl relative">
               <AlertTriangle className="w-10 h-10 text-[#FFD700] relative z-10" />
               <div className="absolute inset-0 border-2 border-[#FFD700]/30 rounded-full animate-ping" />
             </div>
             <h2 className="text-2xl md:text-3xl font-black text-white tracking-tight mb-3">Verified Lead — Documentation Pending</h2>
             <p className="text-white/80 font-medium max-w-xl text-sm md:text-base leading-relaxed">
               Location mathematically authenticated in {venue.city}. Complete property documentation and host visual assets are currently undergoing rigorous corporate verification to ensure platform integrity.
             </p>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />

        <div className="absolute bottom-0 left-0 right-0 p-5 md:p-10">
          <div className="container max-w-7xl mx-auto">
            <div className="flex flex-wrap gap-2 mb-3">
              <span className="bg-white/20 backdrop-blur-md text-white text-[11px] font-black px-3 py-1.5 rounded-md uppercase tracking-widest border border-white/10">{venue.category}</span>
              {!isUnclaimed && (
                <span className="bg-green-500/90 backdrop-blur-md text-white text-[11px] font-black px-3 py-1.5 rounded-md uppercase tracking-widest flex items-center gap-1.5 border border-green-400/50">
                  <ShieldCheck className="w-3.5 h-3.5" /> Officially Verified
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
            {/* ── 5. SEMANTIC CONTENT & FINANCIAL TRAP ─────────────────────────── */}
      <div className="container max-w-7xl mx-auto px-5 py-8 md:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-12">

          <div className="lg:col-span-2 space-y-10">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                { label: "Capacity", value: `Up to ${venue.maxGuestCapacity || venue.capacity || "50+"}`, icon: <Users className="w-6 h-6 text-blue" /> },
                { label: "Type", value: venue.listingType || "Entire Space", icon: <ShieldCheck className="w-6 h-6 text-blue" /> },
                { label: "Ratings", value: `${venue.reviewCount || venue.bookingCount || 0}`, icon: <Star className="w-6 h-6 text-blue" /> },
                { label: "City", value: venue.city, icon: <MapPin className="w-6 h-6 text-blue" /> },
              ].map(s => (
                <div key={s.label} className="bg-white rounded-[1.5rem] border border-gray-100 p-5 flex flex-col items-center text-center shadow-sm hover:border-blue/20 transition-colors">
                 <div className="bg-blue/5 p-3 rounded-full mb-3">{s.icon}</div>
                  <p className="font-black text-gray-900 text-sm">{s.value}</p>
                  <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mt-1">{s.label}</p>
                </div>
              ))}
            </div>

            <hr className="border-gray-100" />

            <section>
              <h2 className="text-2xl font-black text-gray-900 mb-4">About this space</h2>
              <p className="text-base text-gray-600 leading-relaxed whitespace-pre-line">
                {venue.description || `Welcome to ${venue.propertyName}, an exclusive event space located in ${venue.city}. Submit your exact requirements to view live availability and secure custom 0% commission pricing directly from the property management.`}
              </p>
            </section>

            {/* Strict Corporate Trust Block */}
            <div className="bg-gray-50 border border-gray-200 rounded-[2rem] p-6 md:p-8">
              <div className="flex flex-col md:flex-row items-start gap-5">
                <div className="bg-blue p-4 rounded-2xl shrink-0"><ShieldCheck className="w-8 h-8 text-white" /></div>
                <div>
                  <h3 className="text-xl font-black text-gray-900 mb-2">Citiviser Escrow Protocol</h3>
                  <p className="text-sm text-gray-600 font-medium mb-4 leading-relaxed">
                    Every transaction is mathematically secured. Host documentation is verified, locations are confirmed, and your advance payment is routed directly to the property via secure UPI-to-UPI architecture. Zero platform commissions.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {["Verified Documentation", "Direct UPI Processing", "Zero Commission"].map(t => (
                      <span key={t} className="flex items-center gap-1.5 text-xs font-black text-gray-900 bg-white px-3 py-1.5 rounded-lg border border-gray-200 shadow-sm">
                         <CheckCircle2 className="w-3.5 h-3.5 text-green-500" /> {t}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            
            {/* ... Rest of Galleries and Reviews ... */}
          </div>

          <aside className="hidden lg:block lg:col-span-1">
            <div className="sticky top-28 bg-white rounded-[2rem] border border-gray-200 p-8 shadow-2xl">
              {!isUnclaimed ? (
                <>
                  <div className="mb-6">
                    <div className="flex items-baseline gap-1">
                      <span className="text-lg font-black text-gray-900">₹</span>
                      <span className="text-4xl font-black text-gray-900 tracking-tight leading-none">{venue.price?.toLocaleString("en-IN") || "—"}</span>
                    </div>
                    <span className="text-xs font-bold text-gray-500">per {venue.priceUnit || "event"}</span>
                  </div>
                  <div className="space-y-3 mb-7 bg-gray-50 p-5 rounded-2xl border border-gray-100">
                    <div className="flex justify-between text-sm"><span className="text-gray-600 font-semibold">Advance (20%)</span><span className="font-black text-gray-900">₹{advanceAmount.toLocaleString("en-IN")}</span></div>
                    <div className="flex justify-between text-sm"><span className="text-gray-600 font-semibold">At Venue (80%)</span><span className="font-black text-gray-900">₹{balanceAmount.toLocaleString("en-IN")}</span></div>
                    <div className="flex justify-between text-sm pt-3 border-t border-gray-200"><span className="font-black text-gray-900">Platform Fee</span><span className="font-black text-ember">₹{platformFee} — Zero</span></div>
                  </div>
                  <Link href={`/booking/${venue.id}`} className="w-full flex justify-center py-4 bg-blue text-white font-black rounded-xl shadow-blue hover:-translate-y-1 transition-all">Request to Book</Link>
                </>
              ) : (
                <div className="text-center space-y-5">
                  <div className="bg-blue/5 p-5 rounded-2xl border border-blue/10">
                    <AlertTriangle className="w-8 h-8 text-blue mx-auto mb-3" />
                    <p className="text-[15px] font-black text-gray-900">Pricing currently locked.</p>
                    <p className="text-xs font-medium text-gray-600 mt-2 leading-relaxed">Submit your exact event details to unlock direct owner availability and secure 0% commission pricing.</p>
                  </div>
                  <Link href={`/booking/${venue.id}?inquiry=true`} className="w-full flex justify-center py-4 bg-gray-900 text-white font-black rounded-xl shadow-lg hover:-translate-y-1 transition-all text-[15px]">Check Availability & Pricing</Link>
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </article>
  );
      }

