import type { Metadata }   from "next";
import { notFound }         from "next/navigation";
import Link                 from "next/link";
import Image                from "next/image";
import { adminDb }          from "@/lib/firebaseAdmin";
import type { Venue, Review } from "@/types";
import { formatINR, formatDate, AMENITY_ICONS } from "@/lib/utils";
import { MapPin, Users, Star, Shield, Calendar } from "lucide-react";
import SchemaBuilder from '@/components/SchemaBuilder';

export default function VenuePage({ params }: { params: { slug: string } }) {
  // Imagine you fetched this from Firestore
  const mockVenueData = {
    name: "Luxury Farmhouse New Delhi",
    description: "A beautiful farmhouse for weddings.",
    slug: params.slug,
    city: "New Delhi",
    priceRange: "₹₹₹"
  };

  return (
    <div>
      {/* Pass the dynamic data directly into the schema builder */}
      <SchemaBuilder type="venue" data={mockVenueData} />
      
      <h1>{mockVenueData.name}</h1>
    </div>
  );
}

export const dynamic = "force-dynamic";

interface Props { params: Promise<{ slug: string }> }

async function getVenue(slug: string): Promise<Venue | null> {
  try {
    const snap = await adminDb.collection("venues").where("slug", "==", slug).where("status", "==", "active").limit(1).get();
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...d.data() } as Venue;
  } catch { return null; }
}

async function getReviews(venueId: string): Promise<Review[]> {
  try {
    const snap = await adminDb.collection("reviews").where("venueId", "==", venueId).orderBy("createdAt", "desc").limit(10).get();
    return snap.docs.map(d => ({ id: d.id, ...d.data() } as Review));
  } catch { return []; }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const venue = await getVenue(slug);
  if (!venue) return { title: "Venue Not Found" };
  return {
    title: venue.seoTitle || `${venue.propertyName} — ${venue.category} in ${venue.city}`,
    description: venue.seoDescription || venue.aiDescription || venue.description,
  };
}

export default async function VenueDetailPage({ params }: Props) {
  const { slug } = await params;
  const venue = await getVenue(slug);
  if (!venue) notFound();
  const reviews = await getReviews(venue.id);

  // 👇 1. JSON-LD SCHEMA OBJECT CREATED HERE 👇
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "EventVenue",
    "name": venue.propertyName,
    "description": venue.aiDescription || venue.description,
    "url": `https://citiviser.vercel.app/venues/${slug}`,
    "image": venue.images?.[0] || "",
    "address": {
      "@type": "PostalAddress",
      "streetAddress": venue.location,
      "addressLocality": venue.city,
      "addressCountry": "IN"
    }
  };

  return (
    <div className="min-h-screen">
      
      {/* 👇 2. JSON-LD SCRIPT INJECTED INVISIBLY HERE 👇 */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Hero images */}
      <div className="relative bg-slate-900 h-72 md:h-[420px] overflow-hidden">
        {venue.images?.[0] ? (
          <Image src={venue.images[0]} alt={venue.propertyName} fill className="object-cover opacity-90"
            sizes="100vw" priority />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-navy to-blue" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent" />
        <div className="absolute bottom-6 left-0 right-0 container">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              {venue.aiVerified && (
                <span className="inline-flex items-center gap-1 bg-green-500/90 text-white text-xs font-black px-2.5 py-1 rounded-full mb-2">
                  <Shield className="w-3 h-3" /> AI Verified
                </span>
              )}
              <h1 className="font-display font-black text-2xl md:text-4xl text-white">{venue.propertyName}</h1>
              <p className="text-white/80 flex items-center gap-1.5 mt-1 text-sm">
                <MapPin className="w-4 h-4" /> {venue.location}
              </p>
            </div>
            <div className="bg-white/10 backdrop-blur-sm rounded-2xl p-4 text-right border border-white/20">
              <p className="text-white/70 text-xs font-semibold mb-0.5">Starting from</p>
              <p className="text-white font-black text-2xl">{formatINR(venue.price)}</p>
              <p className="text-white/60 text-xs">per {venue.priceUnit}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="container py-10">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">

          {/* Left content */}
          <div className="lg:col-span-2 space-y-8">
            {/* Quick stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                { label: "Category",   value: venue.category,                       icon: "🏢" },
                { label: "Capacity",   value: `${venue.capacity} guests`,            icon: "👥" },
                { label: "Type",       value: venue.listingType,                     icon: "📋" },
                { label: "Reviews",    value: `${venue.reviewCount} reviews`,        icon: "⭐" },
              ].map((s, idx) => (
                <div key={idx} className="bg-white rounded-2xl border border-slate-200 p-4 text-center">
                  <p className="text-2xl mb-1">{s.icon}</p>
                  <p className="font-bold text-slate-900 text-sm">{s.value}</p>
                  <p className="text-xs text-slate-500">{s.label}</p>
                </div>
              ))}
            </div>

            {/* Description */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6">
              <h2 className="font-bold text-lg text-slate-900 mb-3">About this venue</h2>
              <p className="text-slate-600 leading-relaxed text-sm whitespace-pre-line">
                {venue.aiDescription || venue.description}
              </p>
            </div>

            {/* Amenities */}
            {venue.amenities?.length > 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-6">
                <h2 className="font-bold text-lg text-slate-900 mb-4">Amenities</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {venue.amenities.map(a => (
                    <div key={a} className="flex items-center gap-2 p-2.5 bg-slate-50 rounded-xl text-sm font-semibold text-slate-700">
                      <span>{AMENITY_ICONS[a] ?? "✓"}</span> {a}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Gallery */}
            {venue.images?.length > 1 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-6">
                <h2 className="font-bold text-lg text-slate-900 mb-4">Photos</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {venue.images.slice(1, 7).map((img, i) => (
                    <div key={i} className="relative aspect-video rounded-xl overflow-hidden">
                      <Image src={img} alt={`${venue.propertyName} photo ${i + 2}`} fill className="object-cover hover:scale-105 transition-transform duration-300"
                        sizes="(max-width: 640px) 50vw, 33vw" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Reviews */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6">
              <div className="flex items-center gap-3 mb-5">
                <h2 className="font-bold text-lg text-slate-900">Reviews</h2>
                {venue.rating > 0 && (
                  <div className="flex items-center gap-1">
                    <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                    <span className="font-black text-slate-900">{venue.rating.toFixed(1)}</span>
                    <span className="text-slate-500 text-sm">({venue.reviewCount})</span>
                  </div>
                )}
              </div>
              {reviews.length > 0 ? (
                <div className="space-y-4">
                  {reviews.map(r => (
                    <div key={r.id} className="border-b border-slate-100 pb-4 last:border-0 last:pb-0">
                      <div className="flex items-center gap-2 mb-1.5">
                        <div className="w-8 h-8 rounded-full bg-blue-soft flex items-center justify-center text-xs font-black text-blue">
                          {r.reviewerName[0]}
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900">{r.reviewerName}</p>
                          <p className="text-xs text-slate-400">{formatDate(r.createdAt)}</p>
                        </div>
                        <div className="ml-auto flex items-center gap-0.5">
                          {[...Array(5)].map((_, i) => (
                            <Star key={i} className={`w-3 h-3 ${i < r.rating ? "text-amber-400 fill-amber-400" : "text-slate-200 fill-slate-200"}`} />
                          ))}
                        </div>
                      </div>
                      <p className="text-sm text-slate-600 leading-relaxed">{r.body}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-slate-400 text-sm">No reviews yet. Be the first to review after your booking!</p>
              )}
            </div>
          </div>

          {/* Sticky booking card */}
          <div className="lg:col-span-1">
            <div className="sticky top-24 bg-white rounded-2xl border border-slate-200 p-6 shadow-card">
              <div className="flex items-baseline gap-1 mb-1">
                <span className="font-display font-black text-3xl text-slate-900">{formatINR(venue.price)}</span>
                <span className="text-slate-500 text-sm">/{venue.priceUnit}</span>
              </div>
              <p className="text-xs text-slate-500 mb-5">20% advance · 80% on event day</p>

              <div className="space-y-3 mb-5">
                {[
                  ["Advance to pay now", formatINR(Math.round(venue.price * 0.2))],
                  ["Balance on event day", formatINR(Math.round(venue.price * 0.8))],
                  ["Platform fee (10%)", formatINR(Math.round(venue.price * 0.1))],
                ].map(([l, v]) => (
                  <div key={l} className="flex items-center justify-between text-sm">
                    <span className="text-slate-500">{l}</span>
                    <span className="font-bold text-slate-900">{v}</span>
                  </div>
                ))}
              </div>

              <Link href={`/booking/${venue.id}`}
                className="w-full flex items-center justify-center gap-2 py-4 bg-gradient-to-r from-ember to-ember-light text-white font-bold rounded-xl shadow-ember hover:shadow-[0_8px_24px_rgba(242,107,33,.4)] hover:-translate-y-0.5 transition-all">
                <Calendar className="w-4 h-4" /> Book This Venue
              </Link>

              <div className="mt-4 flex flex-col gap-2">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Shield className="w-3.5 h-3.5 text-green-500" /> Secure UPI payment — UTR verified
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Users className="w-3.5 h-3.5 text-blue" /> Capacity: up to {venue.capacity} guests
                </div>
              </div>

              <div className="mt-5 p-3 bg-amber-50 border border-amber-100 rounded-xl text-xs font-semibold text-amber-800">
                ⏰ Cancellation: 72+ hrs = 50% refund · Under 24 hrs = no refund
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
      }
            
