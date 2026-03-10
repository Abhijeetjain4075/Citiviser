"use client";
// components/PersonalizedFeed.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Real-time "For You" feed on the homepage.
// Uses onSnapshot (not getDocs) so the feed updates live when venues change.
// Reads city/category/price preferences from useUserPreferences (Firestore).
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useState, useRef }  from "react";
import Link                             from "next/link";
import { collection, query, where,
         onSnapshot, orderBy, limit }   from "firebase/firestore";
import { db }                           from "@/lib/firebase";
import { useAuth }                      from "@/components/AuthProvider";
import { useUserPreferences }           from "@/hooks/useUserPreferences";
import VenueCard                        from "@/components/VenueCard";
import type { Venue }                   from "@/types";
import { SlidersHorizontal, MapPin, RefreshCw } from "lucide-react";

// ── Skeleton loader ────────────────────────────────────────────────────────────
function FeedSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
      {[0, 1, 2].map((i) => (
        <div key={i} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="skeleton h-48" />
          <div className="p-4 space-y-2">
            <div className="skeleton h-4 w-3/4" />
            <div className="skeleton h-3 w-1/2" />
            <div className="flex gap-2 mt-3">
              <div className="skeleton h-8 flex-1" />
              <div className="skeleton h-8 w-16" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Setup prompt shown when user has no preferences yet ───────────────────────
function SetupPrompt() {
  return (
    <div className="bg-gradient-to-br from-blue-soft to-white border-2 border-blue/20 rounded-2xl p-8 text-center">
      <SlidersHorizontal className="w-10 h-10 text-blue/40 mx-auto mb-3" />
      <h3 className="font-bold text-slate-800 mb-1">Personalise your feed</h3>
      <p className="text-sm text-slate-500 mb-4 max-w-xs mx-auto">
        Set your preferred city and venue type to see curated recommendations every time you visit.
      </p>
      <Link
        href="/preferences"
        className="inline-flex items-center gap-2 px-6 py-2.5 bg-gradient-to-r from-blue to-blue-light text-white font-bold text-sm rounded-xl shadow-blue hover:-translate-y-0.5 transition-all"
      >
        <SlidersHorizontal className="w-4 h-4" /> Set Preferences
      </Link>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function PersonalizedFeed() {
  const { user }                          = useAuth();
  const { prefs, loading: prefsLoading }  = useUserPreferences();
  const [venues,  setVenues]              = useState<Venue[]>([]);
  const [loading, setLoading]             = useState(true);
  const unsubRef                          = useRef<(() => void) | null>(null);

  const hasPrefs = !!(prefs.preferredCity || prefs.preferredCategories.length > 0);

  // Build a real-time listener whenever preferences change
  useEffect(() => {
    // Unsubscribe from previous listener before creating a new one
    if (unsubRef.current) { unsubRef.current(); unsubRef.current = null; }

    if (!user || prefsLoading) { setLoading(false); return; }
    if (!hasPrefs)             { setLoading(false); return; }

    setLoading(true);

    // Firestore query: base filter is status=active.
    // If a city is set, filter by city (needs composite index: status+city+bookingCount).
    // Category is filtered client-side to avoid needing a 3-field composite index.
    const q = prefs.preferredCity
      ? query(
          collection(db, "venues"),
          where("status", "==", "active"),
          where("city",   "==", prefs.preferredCity),
          orderBy("bookingCount", "desc"),
          limit(18), // fetch extra so client-side filter leaves ≥6
        )
      : query(
          collection(db, "venues"),
          where("status", "==", "active"),
          orderBy("bookingCount", "desc"),
          limit(18),
        );

    unsubRef.current = onSnapshot(
      q,
      (snap) => {
        let results = snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));

        // Client-side filters (don't need extra Firestore indexes)
        if (prefs.preferredCategories.length > 0) {
          results = results.filter(v => prefs.preferredCategories.includes(v.category));
        }
        if (prefs.minPrice > 0) {
          results = results.filter(v => v.price >= prefs.minPrice);
        }
        if (prefs.maxPrice < 500_000) {
          results = results.filter(v => v.price <= prefs.maxPrice);
        }

        setVenues(results.slice(0, 6)); // show at most 6 cards
        setLoading(false);
      },
      () => setLoading(false),
    );

    return () => {
      if (unsubRef.current) { unsubRef.current(); unsubRef.current = null; }
    };
  // Serialize prefs to primitives to avoid unnecessary re-subscriptions
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    user?.uid,
    prefsLoading,
    hasPrefs,
    prefs.preferredCity,
    // JSON-serialize the array so the dep comparison works correctly
    JSON.stringify(prefs.preferredCategories),
    prefs.minPrice,
    prefs.maxPrice,
  ]);

  // Only show this section when the user is logged in
  if (!user || prefsLoading) return null;

  const subtitle = [
    prefs.preferredCity && `📍 ${prefs.preferredCity}`,
    prefs.preferredCategories.length > 0 && prefs.preferredCategories.slice(0, 2).join(", "),
  ].filter(Boolean).join("  ·  ");

  return (
    <section className="container py-12">
      <div className="flex items-end justify-between mb-6 flex-wrap gap-3">
        <div>
          <h2 className="font-display font-black text-2xl text-slate-900">
            For You
            {/* Live indicator — pulses when listener is active */}
            <span
              className="inline-block ml-2 w-2 h-2 rounded-full bg-green-400 animate-pulse align-middle"
              title="Live updates"
            />
          </h2>
          {subtitle && (
            <p className="text-sm text-slate-500 mt-1 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" /> {subtitle}
            </p>
          )}
        </div>
        <Link
          href="/preferences"
          className="flex items-center gap-1.5 text-sm font-bold text-blue hover:underline"
        >
          <SlidersHorizontal className="w-4 h-4" /> Edit Preferences
        </Link>
      </div>

      {!hasPrefs ? (
        <SetupPrompt />
      ) : loading ? (
        <FeedSkeleton />
      ) : venues.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-2xl border border-slate-200">
          <p className="text-3xl mb-3">🔍</p>
          <h3 className="font-bold text-slate-700 mb-2">No venues match your preferences yet</h3>
          <p className="text-slate-500 text-sm mb-4">
            More listings are added daily. Try widening your city or category filters.
          </p>
          <Link href="/preferences" className="text-blue font-bold text-sm hover:underline">
            Update preferences →
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {venues.map((v, i) => (
            <VenueCard key={v.id} venue={v} priority={i === 0} />
          ))}
        </div>
      )}
    </section>
  );
}
