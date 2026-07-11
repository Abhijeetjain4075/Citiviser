"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { collection, query, where, onSnapshot, limit } from "firebase/firestore";
import { db } from "@/lib/firebase";
import VenueCard from "@/components/VenueCard";
import type { Venue } from "@/types";
import { SlidersHorizontal, MapPin, Sparkles } from "lucide-react";

// ── 1. BULLETPROOF SKELETON LOADER ────────────────────────────────────────────
function FeedSkeleton() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
      {[0, 1, 2].map((i) => (
        <div key={i} className="bg-white rounded-3xl border border-slate-100 overflow-hidden shadow-sm flex flex-col h-full">
          <div className="w-full aspect-[16/9] bg-slate-200 animate-pulse" />
          <div className="p-6 flex flex-col flex-1">
            <div className="h-5 w-3/4 bg-slate-200 rounded-md animate-pulse mb-3" />
            <div className="h-4 w-1/2 bg-slate-100 rounded-md animate-pulse mb-4" />
            <div className="flex gap-2 mt-auto pt-4 border-t border-slate-50">
              <div className="h-10 flex-1 bg-slate-200 rounded-xl animate-pulse" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── 2. BEAUTIFUL SETUP PROMPT (If no preferences are set) ─────────────────────
function SetupPrompt() {
  return (
    <div className="w-full bg-white rounded-3xl shadow-sm border border-slate-200 p-8 md:p-12 text-center relative overflow-hidden">
      {/* Subtle background pattern */}
      <div className="absolute inset-0 opacity-[0.03]" style={{ backgroundImage: "radial-gradient(circle at center, #000 2px, transparent 2px)", backgroundSize: "24px 24px" }} />
      
      <div className="relative z-10">
        <div className="w-16 h-16 bg-blue/10 text-blue rounded-full flex items-center justify-center mx-auto mb-4">
          <SlidersHorizontal className="w-8 h-8" />
        </div>
        <h3 className="font-heading font-black text-2xl text-slate-900 mb-2">Personalise your feed</h3>
        <p className="text-slate-500 mb-6 max-w-md mx-auto leading-relaxed">
          Set your preferred city and venue type to see curated recommendations every time you visit.
        </p>
        <Link 
          href="/preferences" 
          className="inline-flex items-center gap-2 px-8 py-3.5 bg-blue text-white font-black uppercase tracking-wider text-sm rounded-xl shadow-lg shadow-blue/20 hover:bg-navy hover:-translate-y-1 transition-all"
        >
          <SlidersHorizontal className="w-4 h-4" /> Set Preferences
        </Link>
      </div>
    </div>
  );
}

// ── 3. MAIN COMPONENT ─────────────────────────────────────────────────────────
export default function PersonalizedFeed() {
  const [venues, setVenues] = useState<Venue[]>([]);
  const [loading, setLoading] = useState(true);
  
  // State to hold local storage preferences
  const [prefCity, setPrefCity] = useState("");
  const [prefType, setPrefType] = useState("");

  // Check Local Storage ONLY after the component mounts (prevents Next.js hydration errors)
  useEffect(() => {
    setPrefCity(localStorage.getItem("cv_pref_city") || "");
    setPrefType(localStorage.getItem("cv_pref_type") || "");
  }, []);

  const hasPrefs = Boolean(prefCity || prefType);

  // Real-time Firebase Listener
  useEffect(() => {
    // If they haven't set preferences, don't waste Firebase reads!
    if (!hasPrefs) {
      setLoading(false);
      return;
    }

    setLoading(true);

    // 🔥 SMART QUERY: We only ask Firebase for "active" venues (limit 50).
    // We do the city/category filtering in the browser so Firebase doesn't crash 
    // asking you to create 10 different index configurations!
    const q = query(
      collection(db, "venues"),
      where("status", "==", "active"),
      limit(50) 
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      let results = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Venue));

      // 1. Filter by City (if they selected one)
      if (prefCity) {
        results = results.filter(v => v.city?.toLowerCase().includes(prefCity.toLowerCase()));
      }

      // 2. Filter by Venue Type (if they selected one)
      if (prefType) {
        results = results.filter(v => v.category?.toLowerCase() === prefType.toLowerCase());
      }

      // Keep only the top 6 matching venues
      setVenues(results.slice(0, 6));
      setLoading(false);
    });

    return () => unsubscribe();
  }, [hasPrefs, prefCity, prefType]);


  // ── RENDER COMPONENT ────────────────────────────────────────────────────────
  const subtitle = [prefCity, prefType].filter(Boolean).join(" • ");

  return (
    <section className="container max-w-7xl mx-auto px-4 py-12">
      
      {/* Header Area */}
      <div className="flex items-end justify-between mb-8 flex-wrap gap-4">
        <div>
          <h2 className="font-heading font-black text-3xl md:text-4xl text-slate-900 flex items-center gap-2">
            For You
            {/* Live Indicator Dot */}
            <span className="relative flex h-3 w-3 mt-1">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-green-500"></span>
            </span>
          </h2>
          {subtitle && (
            <p className="text-sm font-bold text-slate-400 mt-2 flex items-center gap-1.5 uppercase tracking-wider">
              <MapPin className="w-4 h-4 text-blue" /> {subtitle}
            </p>
          )}
        </div>
        
        {/* Only show "Edit" if they actually have preferences set */}
        {hasPrefs && (
          <Link 
            href="/preferences" 
            className="flex items-center gap-1.5 text-sm font-bold text-blue hover:text-navy hover:underline transition-colors bg-blue/5 px-4 py-2 rounded-lg"
          >
            <SlidersHorizontal className="w-4 h-4" /> Edit Preferences
          </Link>
        )}
      </div>

      {/* Logic Gates: What to show based on state */}
      {!hasPrefs ? (
        <SetupPrompt />
      ) : loading ? (
        <FeedSkeleton />
      ) : venues.length === 0 ? (
        <div className="w-full bg-white rounded-3xl border border-slate-200 p-12 text-center">
          <div className="w-16 h-16 bg-slate-50 text-slate-400 rounded-full flex items-center justify-center mx-auto mb-4">
            <Sparkles className="w-8 h-8" />
          </div>
          <h3 className="font-heading font-black text-2xl text-slate-700 mb-2">No venues found</h3>
          <p className="text-slate-500 mb-6 max-w-md mx-auto">
            We don&apos;t have any verified venues matching exactly that criteria yet, but more are added daily!
          </p>
          <Link href="/preferences" className="text-blue font-bold hover:underline">
            Try a different city or category →
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {venues.map((v) => (
            <VenueCard key={v.id} venue={v} />
          ))}
        </div>
      )}
    </section>
  );
           }

