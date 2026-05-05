"use client";

// components/VenuesClient.tsx
// ARCHITECTURE: Synchronous useMemo Engine, Tokenized Search, Strict Corporate Branding

import { useState, useEffect, useMemo } from "react";
import VenueCard from "@/components/VenueCard";
import type { Venue } from "@/types";
import { VENUE_CATEGORIES, INDIAN_CITIES, formatINR } from "@/lib/utils";
import { Search, SlidersHorizontal, X, ShieldCheck } from "lucide-react";
import * as RankEngine from "@/lib/rankEngine";

interface Filters {
  q: string;
  city: string; 
  category: string;
  minCap: number; 
  maxBudget: number; 
  verifiedOnly: boolean; // 🌟 REPLACED "aiVerified" for strict corporate tone
  sort: string;
}

const DEFAULT_FILTERS: Filters = {
  q: "", city: "", category: "", minCap: 0, maxBudget: 500000, verifiedOnly: false, sort: "relevance",
};

interface VenuesClientProps {
  initialVenues: Venue[];
  serverCity:    string;
  initialParams: { category?: string; city?: string; q?: string };
}

export default function VenuesClient({ initialVenues, serverCity, initialParams }: VenuesClientProps) {
  const [page, setPage] = useState(1);
  const [drawerOpen, setDrawerOpen] = useState(false);
  
  const [filters, setFilters] = useState<Filters>({
    ...DEFAULT_FILTERS,
    q: initialParams.q ?? "",
    city: initialParams.city ?? "",
    category: initialParams.category ?? "",
  });

  const PER_PAGE = 12;

  // 🌟 UX PERFECTION: Body Scroll Lock for Mobile Drawers
  useEffect(() => {
    document.body.style.overflow = drawerOpen ? "hidden" : "unset";
    return () => { document.body.style.overflow = "unset"; };
  }, [drawerOpen]);

  // 🌟 THE LOGICAL CORE: Derived State Matrix
  const filteredVenues = useMemo(() => {
    let list = [...initialVenues];
    
    // 1. Exact Match Filters
    // Strict Database Check: Only show "active" claimed venues if toggled
    if (filters.verifiedOnly) list = list.filter(v => v.status === "active");
    if (filters.city) list = list.filter(v => v.city?.toLowerCase() === filters.city.toLowerCase());
    if (filters.category) list = list.filter(v => v.category === filters.category);
    
    // 2. Mathematical Threshold Filters (Safely handles scraped 0 price data)
    if (filters.minCap > 0)   
      list = list.filter(v => (v.maxGuestCapacity || v.capacity || 0) >= filters.minCap);
    
    if (filters.maxBudget < 500000) {
      list = list.filter(v => {
        // If it's unclaimed (price 0), keep it in the funnel for custom quotes.
        // If it has a real price, enforce the budget.
        return v.status === "unclaimed" || (v.price || 0) <= filters.maxBudget;
      });
    }
    
    // 3. Tokenized Multi-Word Search Engine
    if (filters.q.trim()) {
      const searchTokens = filters.q.toLowerCase().split(/\s+/).filter(Boolean);
      list = list.filter(v => {
        const venueText = [v.propertyName, v.location, v.city, v.category].filter(Boolean).join(" ").toLowerCase();
        return searchTokens.every(token => venueText.includes(token));
      });
    }
    
    // 4. Multi-Tier Stable Sorting
    list.sort((a, b) => {
      const priceA = a.price || 0; const priceB = b.price || 0;
      const capA = a.maxGuestCapacity || a.capacity || 0; const capB = b.maxGuestCapacity || b.capacity || 0;
      const ratingA = a.rating || 0; const ratingB = b.rating || 0;

      switch (filters.sort) {
        case "price-asc":  return priceA !== priceB ? priceA - priceB : ratingB - ratingA; 
        case "price-desc": return priceA !== priceB ? priceB - priceA : ratingB - ratingA;
        case "capacity":   return capA !== capB ? capB - capA : priceA - priceB; 
        case "rating":     return ratingA !== ratingB ? ratingB - ratingA : priceA - priceB;
        default: return 0; 
      }
    });

    return list;
  }, [initialVenues, filters]);

  // 🌟 SAFE STATE UPDATERS: Auto-reset to page 1 on any filter change
  const setF = (k: keyof Filters, v: unknown) => {
    setFilters(f => ({ ...f, [k]: v }));
    setPage(1);
  };

  const clearAll = () => {
    setFilters(DEFAULT_FILTERS);
    setPage(1);
  };

  const activeCount = useMemo(() => [
    filters.city, filters.category, filters.q.trim(),
    filters.verifiedOnly, filters.minCap > 0, filters.maxBudget < 500000,
  ].filter(Boolean).length, [filters]);

  const paged = filteredVenues.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const totalPages = Math.ceil(filteredVenues.length / PER_PAGE);
      // ── FILTER PANEL UI ───────────────────────────────────────────────────────
  const FilterPanel = () => (
    <div className="space-y-6">
      
      {/* 🌟 CORPORATE TRUST TOGGLE */}
      <label className="flex items-center gap-3 cursor-pointer group bg-slate-50 border border-slate-200 p-4 rounded-xl hover:border-[#0A4D92] transition-all">
        <input
          type="checkbox"
          checked={filters.verifiedOnly}
          onChange={e => setF("verifiedOnly", e.target.checked)}
          className="w-5 h-5 rounded-md border-gray-300 text-[#0A4D92] focus:ring-[#0A4D92] transition-colors"
          aria-label="Show Officially Verified venues only"
        />
        <span className="text-[14px] font-black text-gray-900 group-hover:text-[#0A4D92] transition-colors flex items-center gap-2">
          Officially Verified <ShieldCheck className="w-4 h-4 text-green-600" />
        </span>
      </label>

      <div>
        <p className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-2">City</p>
        <select
          value={filters.city}
          onChange={e => setF("city", e.target.value)}
          className="w-full border-2 border-gray-100 rounded-xl px-4 py-3 text-[14px] font-bold text-gray-800 outline-none focus:border-[#0A4D92] bg-gray-50/50 transition-all cursor-pointer"
          aria-label="Filter by city"
        >
          <option value="">All Cities</option>
          {INDIAN_CITIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div>
        <p className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-2">Venue Type</p>
        <select
          value={filters.category}
          onChange={e => setF("category", e.target.value)}
          className="w-full border-2 border-gray-100 rounded-xl px-4 py-3 text-[14px] font-bold text-gray-800 outline-none focus:border-[#0A4D92] bg-gray-50/50 transition-all cursor-pointer"
          aria-label="Filter by venue type"
        >
          <option value="">All Types</option>
          {VENUE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div>
        <div className="flex justify-between items-center mb-2">
          <p className="text-[11px] font-black text-gray-400 uppercase tracking-widest">Min Guests</p>
          <span className="text-[12px] font-black text-[#0A4D92] bg-[#0A4D92]/10 px-2 py-0.5 rounded-md" aria-live="polite">
            {filters.minCap > 0 ? `${filters.minCap}+` : "Any"}
          </span>
        </div>
        <input
          type="range" min={0} max={1000} step={50}
          value={filters.minCap}
          onChange={e => setF("minCap", Number(e.target.value))}
          className="w-full accent-[#0A4D92] cursor-pointer"
          aria-label="Minimum guest capacity"
        />
      </div>

      <div>
        <div className="flex justify-between items-center mb-2">
          <p className="text-[11px] font-black text-gray-400 uppercase tracking-widest">Max Budget</p>
          <span className="text-[12px] font-black text-[#0A4D92] bg-[#0A4D92]/10 px-2 py-0.5 rounded-md" aria-live="polite">
            {filters.maxBudget >= 500000 ? "Any" : formatINR(filters.maxBudget)}
          </span>
        </div>
        <input
          type="range" min={5000} max={500000} step={5000}
          value={filters.maxBudget}
          onChange={e => setF("maxBudget", Number(e.target.value))}
          className="w-full accent-[#0A4D92] cursor-pointer"
          aria-label="Maximum budget"
        />
      </div>

      {activeCount > 0 && (
        <button
          onClick={clearAll}
          className="w-full py-3 mt-2 border-2 border-red-100 bg-red-50 rounded-xl text-[13px] font-black text-red-600 hover:bg-red-100 transition-all active:scale-95"
          {...RankEngine.generateVoiceProps("Clear Filters", "Search Catalog")}
        >
          Clear All Filters
        </button>
      )}
    </div>
  );
              // ── MAIN DOM RENDER ───────────────────────────────────────────────────────
  return (
    <>
      <header className="bg-gradient-to-b from-[#0A4D92] to-[#042850] pt-12 pb-8 rounded-b-[2.5rem] shadow-lg">
        <div className="container max-w-7xl mx-auto px-5">
          <h1 className="font-black text-3xl md:text-5xl text-white tracking-tight mb-2">
            Explore <span className="text-[#FFD700]">Citiviser</span>.
          </h1>
          <p className="text-white/80 font-medium text-sm md:text-base mb-8">
            Showing {filteredVenues.length} available venues {serverCity !== "India" ? `in ${serverCity}` : "across India"}
          </p>
          <div className="relative max-w-2xl group">
            <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 group-focus-within:text-[#FFD700] transition-colors" />
            <input
              value={filters.q}
              onChange={e => setF("q", e.target.value)}
              placeholder="Search farmhouses, banquets, or locations..."
              className="w-full pl-14 pr-5 py-4 bg-white rounded-2xl text-[15px] font-bold text-gray-900 outline-none shadow-2xl border-2 border-white/20 focus:border-[#FFD700] placeholder:text-gray-400 transition-all"
              aria-label="Search venues"
              {...RankEngine.generateVoiceProps("Search", "Citiviser Venues")}
            />
          </div>
        </div>
      </header>

      <div className="container max-w-7xl mx-auto px-5 py-8 pb-32">
        <div className="flex gap-8 relative">
          <aside className="hidden lg:block w-[300px] flex-shrink-0 sticky top-6 self-start">
            <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-gray-100">
                <h2 className="font-black text-lg text-gray-900">Filters</h2>
                {activeCount > 0 && (
                  <span className="bg-[#0A4D92] text-white text-[10px] font-black px-2.5 py-1 rounded-full">{activeCount}</span>
                )}
              </div>
              <FilterPanel />
            </div>
          </aside>

          <section className="flex-1 min-w-0" aria-label="Venue search results">
            <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
              <button
                onClick={() => setDrawerOpen(true)}
                className="lg:hidden flex items-center gap-2 px-5 py-3 bg-white border border-gray-200 shadow-sm rounded-xl text-[13px] font-black text-gray-900 active:scale-95 transition-transform"
                aria-label="Open filters"
                {...RankEngine.generateVoiceProps("Open Filters", "Mobile Catalog")}
              >
                <SlidersHorizontal className="w-4 h-4 text-[#FFD700]" /> Filters
                {activeCount > 0 && <span className="bg-[#0A4D92] text-white text-[10px] font-black px-2 py-0.5 rounded-full">{activeCount}</span>}
              </button>

              <select
                value={filters.sort}
                onChange={e => setF("sort", e.target.value)}
                className="ml-auto border-2 border-gray-100 rounded-xl px-4 py-2.5 text-[13px] font-bold text-gray-800 outline-none focus:border-[#0A4D92] bg-white cursor-pointer shadow-sm"
                aria-label="Sort venues"
              >
                <option value="relevance">Most Relevant</option>
                <option value="price-asc">Price: Low → High</option>
                <option value="price-desc">Price: High → Low</option>
                <option value="capacity">Largest Capacity</option>
                <option value="rating">Best Rated</option>
              </select>
            </div>

            {paged.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6" role="list">
                {paged.map((v, i) => (
                  <div key={v.id} role="listitem">
                    <VenueCard venue={v} priority={i < 4} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-20 bg-white rounded-[2rem] border border-gray-100 shadow-sm">
                <Search className="w-10 h-10 text-gray-300 mx-auto mb-4" aria-hidden="true" />
                <h3 className="font-black text-gray-900 text-xl mb-2">No matching venues</h3>
                <p className="text-gray-500 text-sm mb-6 max-w-xs mx-auto">Try adjusting your filters or search for a different city.</p>
                <button onClick={clearAll} className="px-6 py-3 bg-[#0A4D92] text-white text-sm font-black rounded-xl shadow-lg active:scale-95 transition-all">
                  Clear Filters
                </button>
              </div>
            )}

            {totalPages > 1 && (
              <nav className="flex items-center justify-center gap-2 mt-10" aria-label="Pagination">
                <button
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="px-5 py-3 rounded-xl border-2 border-gray-100 text-[13px] font-black disabled:opacity-30 hover:border-[#0A4D92] hover:text-[#0A4D92] transition-all"
                  aria-label="Previous page"
                >
                  ‹ Prev
                </button>
                <span className="text-[13px] font-bold text-gray-400 mx-2" aria-live="polite">Page {page} of {totalPages}</span>
                <button
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="px-5 py-3 rounded-xl border-2 border-gray-100 text-[13px] font-black disabled:opacity-30 hover:border-[#0A4D92] hover:text-[#0A4D92] transition-all"
                  aria-label="Next page"
                >
                  Next ›
                </button>
              </nav>
            )}
          </section>
        </div>
      </div>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-[100] lg:hidden" aria-modal="true" role="dialog" aria-label="Filter options">
          <div className="absolute inset-0 bg-gray-900/40 backdrop-blur-sm transition-opacity" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
          <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-[2rem] p-6 max-h-[85vh] overflow-y-auto shadow-2xl transition-transform">
            <div className="flex items-center justify-between mb-6 pb-4 border-b border-gray-100">
              <h3 className="font-black text-xl text-gray-900">Filters</h3>
              <button onClick={() => setDrawerOpen(false)} className="w-10 h-10 rounded-full bg-gray-50 flex items-center justify-center hover:bg-gray-200 transition-colors" aria-label="Close filters">
                <X className="w-5 h-5 text-gray-900" />
              </button>
            </div>
            <FilterPanel />
            <div className="sticky bottom-0 bg-white pt-4 pb-2 mt-6 border-t border-gray-100">
              <button onClick={() => setDrawerOpen(false)} className="w-full py-4 bg-[#0A4D92] text-white font-black rounded-2xl shadow-lg active:scale-95 transition-transform text-[15px]">
                Show {filteredVenues.length} Venues
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
                  }
