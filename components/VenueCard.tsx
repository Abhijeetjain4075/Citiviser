import Link          from "next/link";
import Image         from "next/image";
import type { Venue } from "@/types";
import { formatINR, AMENITY_ICONS, truncate } from "@/lib/utils";
import { MapPin, Users, Star } from "lucide-react";

interface Props {
  venue:      Venue;
  priority?:  boolean;
}

export default function VenueCard({ venue, priority = false }: Props) {
  const cover = venue.coverImage || venue.images?.[0] || "";

  return (
    <article className="bg-white rounded-2xl border border-slate-200 overflow-hidden group hover:-translate-y-1 hover:shadow-card-hover transition-all duration-300">
      {/* Image */}
      <div className="relative overflow-hidden aspect-[4/3]">
        {cover ? (
          <Image src={cover} alt={venue.propertyName} fill className="object-cover group-hover:scale-105 transition-transform duration-500"
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" priority={priority} />
        ) : (
          <div className="absolute inset-0 bg-slate-100 flex items-center justify-center text-slate-400 text-sm font-semibold">No photo</div>
        )}

        {/* AI Verified badge */}
        {venue.aiVerified && (
          <span className="absolute top-2.5 left-2.5 bg-green-500/90 text-white text-[0.6rem] font-black px-2 py-0.5 rounded-full backdrop-blur-sm">
            ✓ AI Verified
          </span>
        )}

        {/* Price */}
        <div className="absolute bottom-2.5 left-2.5 bg-navy/85 text-white text-xs font-black px-2.5 py-1 rounded-lg backdrop-blur-sm">
          {formatINR(venue.price)}/{venue.priceUnit}
        </div>
      </div>

      {/* Content */}
      <div className="p-4">
        <div className="flex items-start justify-between gap-2 mb-1">
          <h3 className="font-bold text-slate-900 text-sm leading-snug">
            {truncate(venue.propertyName, 40)}
          </h3>
          {venue.rating > 0 && (
            <div className="flex items-center gap-1 flex-shrink-0">
              <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
              <span className="text-xs font-bold text-slate-700">{venue.rating.toFixed(1)}</span>
            </div>
          )}
        </div>

        <p className="flex items-center gap-1 text-xs text-slate-500 font-semibold mb-3">
          <MapPin className="w-3 h-3" /> {venue.city}
        </p>

        {/* Chips */}
        <div className="flex flex-wrap gap-1.5 mb-4">
          <span className="bg-blue-soft text-blue text-[0.65rem] font-bold px-2 py-0.5 rounded-full">
            {venue.category}
          </span>
          {venue.capacity > 0 && (
            <span className="bg-slate-100 text-slate-600 text-[0.65rem] font-semibold px-2 py-0.5 rounded-full flex items-center gap-0.5">
              <Users className="w-2.5 h-2.5" /> {venue.capacity}
            </span>
          )}
          {venue.amenities.slice(0, 2).map(a => (
            <span key={a} className="bg-slate-100 text-slate-600 text-[0.65rem] font-semibold px-2 py-0.5 rounded-full">
              {AMENITY_ICONS[a] ?? "✓"} {a}
            </span>
          ))}
        </div>

        {/* Actions */}
        <div className="flex gap-2">
          <Link href={`/venues/${venue.slug}`}
            className="flex-1 text-center py-2 rounded-xl bg-gradient-to-r from-blue to-blue-light text-white text-xs font-bold hover:shadow-blue hover:-translate-y-0.5 transition-all">
            View Details
          </Link>
          <Link href={`/booking/${venue.id}`}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-ember to-ember-light text-white text-xs font-bold hover:shadow-ember hover:-translate-y-0.5 transition-all">
            Book
          </Link>
        </div>
      </div>
    </article>
  );
}
