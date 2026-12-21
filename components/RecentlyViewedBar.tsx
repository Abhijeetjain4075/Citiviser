"use client";
// components/RecentlyViewedBar.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Shows the user's last 6 viewed venues in a horizontal scrollable strip.
// Uses localStorage via useRecentlyViewed — no auth required.
// Hides itself when the list is empty (SSR-safe: only renders after mount).
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useState } from "react";
import Link                    from "next/link";
import Image                   from "next/image";
import { useRecentlyViewed }   from "@/hooks/useRecentlyViewed";
import { formatINR }           from "@/lib/utils";
import { getPriceUnitLabel }   from "@/lib/pricing";
import { Clock, X }            from "lucide-react";
import type { RecentVenue }    from "@/types";

// ── Single card ───────────────────────────────────────────────────────────────
function RecentCard({
  venue,
  onRemove,
}: {
  venue:    RecentVenue;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="relative group flex-shrink-0 w-44">
      <Link
        href={`/venues/${venue.slug}`}
        className="block bg-white border border-slate-200 rounded-xl overflow-hidden hover:shadow-card-hover hover:-translate-y-0.5 transition-all"
      >
        {/* Cover image */}
        <div className="relative h-24 bg-slate-100">
          {venue.coverImage ? (
            <Image
              src={venue.coverImage}
              alt={venue.propertyName}
              fill
              sizes="176px"
              className="object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-2xl">🏛️</div>
          )}
          {/* Category pill */}
          <span className="absolute bottom-1.5 left-1.5 bg-navy/80 text-white text-[0.55rem] font-black px-1.5 py-0.5 rounded-md uppercase tracking-wider backdrop-blur-sm">
            {venue.category}
          </span>
        </div>

        {/* Info */}
        <div className="p-2.5">
          <p className="font-bold text-xs text-slate-900 leading-snug line-clamp-1">
            {venue.propertyName}
          </p>
          <p className="text-micro text-slate-500 mt-0.5">{venue.city}</p>
          <p className="text-[0.7rem] font-black text-blue mt-1">
            {typeof venue.price === "number" && venue.price > 0 && getPriceUnitLabel(venue.priceUnit)
              ? <>{formatINR(venue.price)}<span className="font-normal text-slate-500"> / {getPriceUnitLabel(venue.priceUnit)}</span></>
              : <span className="font-semibold text-slate-500">Price on request</span>}
          </p>
        </div>
      </Link>

      {/* Remove button (visible on hover) */}
      <button
        onClick={(e) => { e.preventDefault(); onRemove(venue.id); }}
        aria-label={`Remove ${venue.propertyName} from recently viewed`}
        className="absolute top-1.5 right-1.5 w-5 h-5 bg-white/90 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 transition-opacity shadow-sm border border-slate-200 hover:bg-red-50 hover:border-red-200"
      >
        <X className="w-2.5 h-2.5 text-slate-500 hover:text-red-500" />
      </button>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function RecentlyViewedBar() {
  const { recent, remove, clear } = useRecentlyViewed();
  const [mounted, setMounted]     = useState(false);

  // Avoid SSR mismatch — localStorage only available on client
  useEffect(() => { setMounted(true); }, []);

  if (!mounted || recent.length === 0) return null;

  return (
    <section className="container py-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <h2 className="flex items-center gap-2 font-display font-black text-base text-slate-900">
          <Clock className="w-4 h-4 text-slate-500" />
          Recently Viewed
        </h2>
        <button
          onClick={clear}
          className="text-xs text-slate-500 hover:text-red-500 font-semibold transition-colors"
        >
          Clear all
        </button>
      </div>

      {/* Horizontal scroll strip */}
      <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-thin">
        {recent.map((venue) => (
          <RecentCard key={venue.id} venue={venue} onRemove={remove} />
        ))}
      </div>
    </section>
  );
}

