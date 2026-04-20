import Link  from "next/link";
import Image from "next/image";
import type { Venue } from "@/types";
import { formatINR, AMENITY_ICONS, truncate } from "@/lib/utils";
import { MapPin, Users, Star, Calendar }       from "lucide-react";
import { generateVoiceProps } from "@/lib/rankEngine";

interface Props {
  venue:    Venue;
  priority?: boolean;
}

export default function VenueCard({ venue, priority = false }: Props) {
  const cover    = venue.coverImage || venue.images?.[0] || "";
  const venueUrl = `/venues/${venue.slug || venue.id}`;
  const safeRating   = venue.rating       || 0;
  const safeCapacity = venue.maxGuestCapacity || venue.capacity || 0;

  return (
    <article
      className="bg-white rounded-[1.5rem] border border-gray-100 overflow-hidden group hover:shadow-[0_20px_40px_rgba(10,77,146,0.08)] hover:-translate-y-1 transition-all duration-300 flex flex-col h-full"
      itemScope
      itemType="https://schema.org/Accommodation"
    >
      {/* ── IMAGE — entire image block is the primary click target ── */}
      <Link
        href={venueUrl}
        prefetch={true}
        className="relative overflow-hidden aspect-[4/3] block focus:outline-none"
        aria-label={`View ${venue.propertyName} in ${venue.city}`}
      >
        {cover ? (
          <Image
            src={cover}
            alt={`Verified ${venue.category} in ${venue.city}: ${venue.propertyName}`}
            fill
            className="object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
            priority={priority}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : "auto"}
            itemProp="image"
          />
        ) : (
          /* FIX: branded placeholder instead of broken-looking "No Photo Available" */
          <div className="absolute inset-0 bg-navy flex items-center justify-center">
            <Image src="/logo.png" width={48} height={48} alt="Citiviser" className="opacity-60" />
          </div>
        )}

        {/* AI Verified badge */}
        {venue.aiVerified && (
          <div className="absolute top-3 left-3 bg-white/95 backdrop-blur-md px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 shadow-lg border border-white/50 z-10">
            <span className="w-1.5 h-1.5 rounded-full bg-ember animate-pulse shadow-[0_0_8px_rgba(242,107,33,0.8)]" />
            <span className="text-[10px] font-black tracking-wide text-gray-900 uppercase">AI Verified</span>
          </div>
        )}

        {/* Price badge */}
        <div className="absolute bottom-3 left-3 bg-gray-900/85 backdrop-blur-sm text-white px-3 py-1.5 rounded-xl shadow-lg border border-white/10 z-10">
          <span className="text-[14px] font-black" itemProp="priceCurrency" content="INR">₹</span>
          <span className="text-[14px] font-black tracking-tight" itemProp="price">
            {venue.price?.toLocaleString("en-IN")}
          </span>
          <span className="text-[10px] font-bold text-gray-300 ml-1">/ {venue.priceUnit || "day"}</span>
        </div>
      </Link>

      {/* ── CONTENT ── */}
      <div className="p-5 flex flex-col flex-grow">
        <div className="flex items-start justify-between gap-3 mb-1.5">
          <Link href={venueUrl} prefetch={true} className="focus:outline-none min-w-0">
            <h3
              className="font-black text-gray-900 text-[16px] leading-snug line-clamp-1 group-hover:text-blue transition-colors"
              itemProp="name"
            >
              {truncate(venue.propertyName, 40)}
            </h3>
          </Link>

          {/* FIX: Only show rating if it exists — removed weak "New" badge */}
          {safeRating > 0 && (
            <div
              className="flex items-center gap-1 bg-amber-50 px-2 py-1 rounded-md border border-amber-100 flex-shrink-0"
              itemProp="aggregateRating"
              itemScope
              itemType="https://schema.org/AggregateRating"
            >
              <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
              <span className="text-[12px] font-black text-amber-700" itemProp="ratingValue">
                {safeRating.toFixed(1)}
              </span>
            </div>
          )}
        </div>

        {/* Location */}
        <p
          className="flex items-center gap-1.5 text-[13px] text-gray-500 font-semibold mb-3"
          itemProp="address"
          itemScope
          itemType="https://schema.org/PostalAddress"
        >
          <MapPin className="w-3.5 h-3.5 text-blue flex-shrink-0" />
          <span itemProp="addressLocality">{venue.city}</span>
          {venue.state && <span className="sr-only" itemProp="addressRegion">{venue.state}</span>}
        </p>

        {/* Chips */}
        <div className="flex flex-wrap gap-1.5 mb-5">
          <span className="bg-blue/10 text-blue text-[10px] font-black px-2.5 py-1 rounded-md uppercase tracking-wider">
            {venue.category}
          </span>
          {safeCapacity > 0 && (
            <span className="bg-gray-100 text-gray-600 text-[11px] font-bold px-2.5 py-1 rounded-md flex items-center gap-1">
              <Users className="w-3 h-3" /> Up to {safeCapacity}
            </span>
          )}
          {Array.isArray(venue.amenities) && venue.amenities.slice(0, 2).map(a => (
            <span key={a} className="bg-gray-100 text-gray-600 text-[11px] font-bold px-2.5 py-1 rounded-md">
              {AMENITY_ICONS?.[a as keyof typeof AMENITY_ICONS] ?? "✓"} {a}
            </span>
          ))}
        </div>

        {/* FIX: Single CTA — removed redundant "Details" button. Card image+title handle navigation. */}
        <div className="mt-auto">
          <Link
            href={`/booking/${venue.id}`}
            prefetch={true}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-blue text-white text-[13px] font-black hover:bg-blue-light hover:shadow-lg hover:shadow-blue/30 active:scale-95 transition-all"
            {...generateVoiceProps("Book via UPI", venue.propertyName, venue.price)}
          >
            <Calendar className="w-4 h-4" />
            Book via UPI
          </Link>
        </div>
      </div>
    </article>
  );
}

// Skeleton loader
export function VenueCardSkeleton() {
  return (
    <div className="bg-white rounded-[1.5rem] border border-gray-100 overflow-hidden flex flex-col h-full" aria-hidden="true">
      <div className="aspect-[4/3] skeleton" />
      <div className="p-5 flex flex-col gap-3 flex-grow">
        <div className="skeleton h-5 w-3/4 rounded-lg" />
        <div className="skeleton h-4 w-1/2 rounded-lg" />
        <div className="flex gap-2 mt-1">
          <div className="skeleton h-6 w-20 rounded-md" />
          <div className="skeleton h-6 w-16 rounded-md" />
        </div>
        <div className="skeleton h-10 w-full rounded-xl mt-auto" />
      </div>
    </div>
  );
}
