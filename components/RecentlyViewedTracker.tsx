"use client";
// components/RecentlyViewedTracker.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Invisible client component that logs the current venue to localStorage
// so it appears in the "Recently Viewed" bar on the homepage.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useRef } from "react";
import { useRecentlyViewed } from "@/hooks/useRecentlyViewed";

type PublicRecentVenue = {
  id: string;
  slug?: string;
  propertyName: string;
  images?: readonly string[];
  category: string;
  city: string;
  price: number | null;
  priceUnit?: string | null;
};

export default function RecentlyViewedTracker({ venue }: { venue: PublicRecentVenue }) {
  const { add } = useRecentlyViewed();
  const hasLogged = useRef(false);

  useEffect(() => {
    // Only log the venue once when the component mounts
    if (venue && !hasLogged.current) {
      add({
        id: venue.id,
        slug: venue.slug || venue.id,
        propertyName: venue.propertyName,
        // Safely grab the first image, or leave empty if none exist
        coverImage: venue.images?.[0] || "",
        category: venue.category,
        city: venue.city,
        price: venue.price,
        priceUnit: venue.priceUnit ?? null,
      });
      hasLogged.current = true;
    }
  }, [venue, add]);

  return null; // This component is strictly logical and renders absolutely nothing
}
