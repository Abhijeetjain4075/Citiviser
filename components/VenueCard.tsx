import Link  from "next/link";
import Image from "next/image";
import type { PublicVenueCard } from "@/lib/publicVenue";
import { getVenuePrice, getVenuePriceUnitLabel } from "@/lib/venuePricing";
import { AMENITY_ICONS } from "@/lib/utils";
import { MapPin, Users, Star, Calendar, ShieldCheck, Lock } from "lucide-react";
import { generateVoiceProps } from "@/lib/rankEngine";

interface Props {
  venue:    PublicVenueCard & { rating?: number | null };
  priority?: boolean;
}

export default function VenueCard({ venue, priority = false }: Props) {
  // Safe Fallbacks
  const cover        = venue.coverImage || venue.images?.[0] || "";
  const venueUrl     = `/venues/${venue.slug || venue.id}`;
  const safeRating   = Number.isFinite(Number(venue.rating)) ? Number(venue.rating) : 0;
  const safeCapacity = venue.maxGuestCapacity || venue.capacity || 0;

  // Listing state and price availability are separate concerns. A host-owned
  // listing without a configured price must not be presented as unclaimed.
  const numericPrice = getVenuePrice(venue.price);
  const priceUnitLabel = getVenuePriceUnitLabel(venue.priceUnit);
  const isUnclaimed = venue.status === "unclaimed";

  return (
    <article
      className="bg-white rounded-[1.5rem] border border-gray-100 overflow-hidden group hover:shadow-[0_20px_40px_rgba(10,77,146,0.08)] hover:-translate-y-1 transition-all duration-300 flex flex-col h-full"
      itemScope
      itemType="https://schema.org/Accommodation"
    >
      {/* ── IMAGE / FALLBACK BLOCK ── */}
      <Link href={venueUrl} prefetch={false} className="relative overflow-hidden aspect-[4/3] block bg-[#0A4D92]/5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#F26B21]">
        {cover ? (
          <Image 
            src={cover} 
            alt={venue.propertyName} 
            fill 
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw" 
            className="object-cover group-hover:scale-105 transition-transform duration-700 ease-out motion-reduce:transition-none" 
            priority={priority} 
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0A4D92] to-[#052b54] flex flex-col items-center justify-center p-4 text-center">
                        <ShieldCheck className="w-8 h-8 text-white/80 mb-2" />
            <span className="text-white font-black tracking-widest uppercase text-[10px]">Photos coming soon</span>
          </div>
        )}
        
        {/* Badges */}
        <div className="absolute top-4 left-4 right-4 flex justify-between items-start">
          {venue.category ? (
            <span className="bg-white/90 backdrop-blur-md text-[#0A4D92] text-[10px] font-black px-3 py-1.5 rounded-lg uppercase tracking-widest shadow-sm">
              {venue.category}
            </span>
          ) : null}
          {safeRating > 0 && (
            <span className="bg-gray-900/90 backdrop-blur-md text-white text-xs font-bold px-2.5 py-1 rounded-lg flex items-center gap-1 shadow-sm">
              <Star className="w-3.5 h-3.5 text-[#F26B21] fill-current" aria-hidden="true" /> {safeRating}
            </span>
          )}
        </div>
      </Link>
            {/* ── CARD BODY ── */}
      <div className="p-5 flex flex-col flex-grow">
        <div className="flex justify-between items-start gap-3 mb-1">
          <h2 className="text-lg font-black text-gray-900 tracking-tight leading-tight group-hover:text-[#0A4D92] transition-colors line-clamp-1" itemProp="name">
            {venue.propertyName}
          </h2>
          {safeRating > 0 && (
            <span className="flex items-center gap-1 text-sm font-black text-gray-900 shrink-0">
              <Star className="w-3.5 h-3.5 text-[#F26B21] fill-current" aria-hidden="true" /> {safeRating}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-sm font-bold text-gray-500 mb-4">
          <MapPin className="w-4 h-4 text-[#F26B21]" aria-hidden="true" />
          <span className="truncate" itemProp="addressLocality">{venue.city || "India"}</span>
        </div>

        <div className="flex flex-wrap gap-2 mb-5">
          {safeCapacity > 0 && (
            <span className="flex items-center gap-1.5 text-xs font-bold text-gray-700 bg-gray-50 px-2.5 py-1.5 rounded-lg border border-gray-100">
              <Users className="w-3.5 h-3.5 text-[#0A4D92]" aria-hidden="true" /> Up to {safeCapacity}
            </span>
          )}
          {venue.amenities?.slice(0, 2).map((a) => (
            <span key={a} className="flex items-center gap-1.5 text-xs font-bold text-gray-700 bg-gray-50 px-2.5 py-1.5 rounded-lg border border-gray-100">
              {AMENITY_ICONS?.[a as keyof typeof AMENITY_ICONS] ?? "✓"} {a}
            </span>
          ))}

          {/* 🌟 STATE MACHINE: The Locked Badge */}
          {isUnclaimed && (
            <span className="flex items-center gap-1.5 text-xs font-bold text-gray-500 bg-gray-100 px-2.5 py-1.5 rounded-lg border border-gray-200">
              <Lock className="w-3 h-3" aria-hidden="true" /> Claim this venue
            </span>
          )}
        </div>

        {/* ── 🌟 Pricing & CTA (Airbnb price-row grammar) ── */}
        <div className="mt-auto pt-4 border-t border-gray-50 flex items-center justify-between gap-3">
          <div className="flex-shrink-0 min-w-0">
            {isUnclaimed ? (
              <span className="text-[15px] font-black text-gray-900">Price on request</span>
            ) : numericPrice === null ? (
              <span className="text-[15px] font-black text-gray-900">Price on request</span>
            ) : (
              <p className="text-[15px] font-black text-gray-900 leading-tight">
                ₹{numericPrice.toLocaleString("en-IN")}
                {priceUnitLabel ? (
                  <span className="text-xs font-bold text-gray-400"> {priceUnitLabel}</span>
                ) : (
                  <span className="block text-[11px] font-semibold text-gray-500">Host-listed rate · unit to confirm</span>
                )}
                <span className="block text-[11px] font-bold text-emerald-600">₹0 Citiviser fee</span>
              </p>
            )}
          </div>

          <Link
            href={isUnclaimed ? venueUrl : `/inquire/${venue.id}`}
            prefetch={false}
            className={`flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-black transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F26B21] ${
              isUnclaimed
                ? "bg-slate-100 text-slate-700 hover:bg-slate-200"
                : "bg-[#0A4D92] text-white hover:bg-[#083d75] shadow-md shadow-[#0A4D92]/20"
            }`}
            {...generateVoiceProps(isUnclaimed ? "Check Details" : "Request to Book", venue.propertyName, venue.price || 0)}
          >
            {!isUnclaimed && <Calendar className="w-3.5 h-3.5" aria-hidden="true" />}
            {isUnclaimed ? "View details" : "Request to book"}
          </Link>
        </div>
      </div>
    </article>
  );
}

// ── SKELETON LOADER (Preserved for layout stability) ──
export function VenueCardSkeleton() {
  return (
    <div className="bg-white rounded-[1.5rem] border border-gray-100 overflow-hidden flex flex-col h-full" aria-hidden="true">
      <div className="aspect-[4/3] bg-slate-100 animate-pulse" />
      <div className="p-5 flex flex-col gap-3 flex-grow">
        <div className="h-5 bg-slate-100 rounded-lg w-3/4 animate-pulse" />
        <div className="h-4 bg-slate-100 rounded-lg w-1/2 animate-pulse" />
        <div className="flex gap-2 mt-1 mb-4">
          <div className="h-6 w-16 bg-slate-100 rounded-md animate-pulse" />
          <div className="h-6 w-20 bg-slate-100 rounded-md animate-pulse" />
        </div>
        <div className="mt-auto pt-4 border-t border-slate-50 flex justify-between items-center">
          <div className="h-5 w-24 bg-slate-100 rounded-md animate-pulse" />
          <div className="h-9 w-28 bg-slate-100 rounded-xl animate-pulse" />
        </div>
      </div>
    </div>
  );
}
