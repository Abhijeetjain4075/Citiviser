import Link from "next/link";
import Image from "next/image";
import type { Venue } from "@/types";
import { formatINR, AMENITY_ICONS, truncate } from "@/lib/utils";
import { MapPin, Users, Star, ShieldCheck } from "lucide-react";

// 🌟 THE RANK ENGINE IMPORT
import { generateVoiceProps } from "@/lib/rankEngine";

interface Props {
  venue: Venue;
  priority?: boolean;
}

export default function VenueCard({ venue, priority = false }: Props) {
  const cover = venue.coverImage || venue.images?.[0] || "";
  const venueUrl = `/venues/${venue.slug || venue.id}`;

  // 🛠️ THE FIX: Pre-calculate safe fallbacks so the UI never crashes on undefined data
  const safeRating = venue.rating || 0;
  const safeCapacity = venue.maxGuestCapacity || venue.capacity || 0;

  return (
    <article 
      className="bg-white rounded-[1.5rem] border border-gray-100 overflow-hidden group hover:shadow-[0_20px_40px_rgba(10,77,146,0.06)] hover:-translate-y-1 transition-all duration-400 flex flex-col h-full"
      // ── 1. SEO/AEO MICRODATA (AI Identifier) ──
      itemScope 
      itemType="https://schema.org/Accommodation"
    >
      {/* ── IMAGE & BADGES (Clickable) ── */}
      <Link href={venueUrl} prefetch={true} className="relative overflow-hidden aspect-[4/3] block focus:outline-none" aria-label={`View details for ${venue.propertyName}`}>
        {cover ? (
          <Image 
            src={cover} 
            alt={`Verified ${venue.category} in ${venue.city}: ${venue.propertyName}`} 
            fill 
            className="object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" 
            priority={priority} 
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : "auto"}
            itemProp="image" // camelCase is mandatory for Vercel
          />
        ) : (
          <div className="absolute inset-0 bg-gray-50 flex flex-col items-center justify-center text-gray-400">
            <ShieldCheck className="w-8 h-8 mb-2 opacity-50" />
            <span className="text-sm font-bold">No Photo Available</span>
          </div>
        )}

        {/* ── TRUST SIGNALS (EEAT) ── */}
        {venue.aiVerified && (
          <div className="absolute top-3 left-3 bg-white/95 backdrop-blur-md px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 shadow-lg border border-white/50 z-10">
            <span className="w-1.5 h-1.5 rounded-full bg-[#F26B21] animate-pulse shadow-[0_0_8px_rgba(242,107,33,0.8)]"></span>
            <span className="text-[10px] font-black tracking-wide text-gray-900 uppercase">AI Verified</span>
          </div>
        )}

        {/* ── PRICE BADGE ── */}
        <div className="absolute bottom-3 left-3 bg-gray-900/85 backdrop-blur-sm text-white px-3 py-1.5 rounded-xl shadow-lg border border-white/10 z-10">
          <span className="text-[14px] font-black" itemProp="priceCurrency" content="INR">₹</span>
          <span className="text-[14px] font-black tracking-tight" itemProp="price">{venue.price?.toLocaleString('en-IN') || formatINR(venue.price)}</span>
          <span className="text-[10px] font-bold text-gray-300 ml-1">/ {venue.priceUnit || "day"}</span>
        </div>
      </Link>

      {/* ── CONTENT SECTION ── */}
      <div className="p-5 flex flex-col flex-grow">
        <div className="flex items-start justify-between gap-3 mb-1.5">
          <Link href={venueUrl} prefetch={true} className="focus:outline-none group-hover:text-[#0A4D92] transition-colors">
            <h3 className="font-black text-gray-900 text-[16px] leading-snug line-clamp-1" itemProp="name">
              {truncate(venue.propertyName, 40) || venue.propertyName}
            </h3>
          </Link>
          
          {/* 🛠️ THE FIX: Uses the safeRating variable */}
          {safeRating > 0 ? (
            <div className="flex items-center gap-1 bg-amber-50 px-2 py-1 rounded-md border border-amber-100 flex-shrink-0" itemProp="aggregateRating" itemScope itemType="https://schema.org/AggregateRating">
              <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
              <span className="text-[12px] font-black text-amber-700" itemProp="ratingValue">{safeRating.toFixed(1)}</span>
            </div>
          ) : (
            <div className="bg-gray-50 px-2 py-1 rounded-md border border-gray-100 flex-shrink-0">
              <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">New</span>
            </div>
          )}
        </div>

        {/* ── VEO / GEO LOCATION ── */}
        <p className="flex items-center gap-1.5 text-[13px] text-gray-500 font-semibold mb-4" itemProp="address" itemScope itemType="https://schema.org/PostalAddress">
          <MapPin className="w-3.5 h-3.5 text-[#0A4D92]" /> 
          <span itemProp="addressLocality">{venue.city}</span>
          {venue.state && <span className="sr-only" itemProp="addressRegion">{venue.state}</span>}
        </p>

        {/* ── AMENITIES / CAPACITY (Data Tokens for SLMs) ── */}
        <div className="flex flex-wrap gap-2 mb-6">
          <span className="bg-[#0A4D92]/10 text-[#0A4D92] text-[10px] font-black px-2.5 py-1 rounded-md uppercase tracking-wider">
            {venue.category}
          </span>
          
          {/* 🛠️ THE FIX: Uses the safeCapacity variable */}
          {safeCapacity > 0 && (
            <span className="bg-gray-100 text-gray-600 text-[11px] font-bold px-2.5 py-1 rounded-md flex items-center gap-1">
              <Users className="w-3 h-3" /> Up to {safeCapacity}
            </span>
          )}
          
          {/* 🛠️ THE FIX: Safe array check and strict key casting for amenities */}
          {Array.isArray(venue.amenities) && venue.amenities.slice(0, 2).map((a) => (
            <span key={a} className="bg-gray-100 text-gray-600 text-[11px] font-bold px-2.5 py-1 rounded-md flex items-center gap-1" itemProp="amenityFeature" itemScope itemType="https://schema.org/LocationFeatureSpecification">
              <span itemProp="name">{AMENITY_ICONS?.[a as keyof typeof AMENITY_ICONS] ?? "✓"} {a}</span>
            </span>
          ))}
        </div>

        {/* ── HAPTIC ACTIONS (Bottom Aligned) ── */}
        <div className="flex gap-3 mt-auto pt-2">
          <Link 
            href={venueUrl}
            prefetch={true}
            className="flex-1 text-center py-3 rounded-xl bg-white border-2 border-gray-100 text-gray-900 text-[13px] font-black hover:border-[#0A4D92] hover:text-[#0A4D92] active:scale-95 transition-all shadow-sm"
            // 🌟 VEO INTEGRATION: Tells AI exactly what this button does
            {...generateVoiceProps("View details", venue.propertyName)}
          >
            Details
          </Link>
          <Link 
            href={`/booking/${venue.id}`}
            prefetch={true}
            className="flex-1 text-center py-3 rounded-xl bg-[#0A4D92] text-white text-[13px] font-black hover:bg-[#083d75] hover:shadow-lg hover:shadow-[#0A4D92]/30 active:scale-95 transition-all"
            // 🌟 VEO INTEGRATION: Tells AI the price context for booking
            {...generateVoiceProps("Book via UPI", venue.propertyName, venue.price)}
          >
            Book via UPI
          </Link>
        </div>
      </div>
    </article>
  );
}

