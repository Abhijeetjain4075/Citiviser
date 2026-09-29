"use client";
// components/RecentlyViewedTracker.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Invisible client component that logs the current venue to localStorage
// so it appears in the "Recently Viewed" bar on the homepage.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useRef } from "react";
import { useRecentlyViewed } from "@/hooks/useRecentlyViewed";
import type { Venue } from "@/types";

export default function RecentlyViewedTracker({ venue }: { venue: Venue }) {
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
      });
      hasLogged.current = true;
    }
  }, [venue, add]);

  return null; // This component is strictly logical and renders absolutely nothing
}

