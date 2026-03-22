"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import VenueCard from "@/components/VenueCard";
import type { Venue } from "@/types";
import { VENUE_CATEGORIES, INDIAN_CITIES, formatINR } from "@/lib/utils";
import { Search, SlidersHorizontal, X } from "lucide-react";

// 🌟 THE RANK ENGINE IMPORT
import { generateVoiceProps } from "@/lib/rankEngine";

interface Filters {
  q: string;
  city: string;
  category: string;
  minCap: number;
  maxBudget: number;
  aiVerified: boolean;
  sort: string;
}

const DEFAULT_FILTERS: Filters = {
  q: "", city: "", category: "", minCap: 0, maxBudget: 500000, aiVerified: false, sort: "relevance",
};

interface VenuesClientProps {
  initialVenues: Venue[];
  serverCity: string;
  initialParams: { category?: string; city?: string; q?: string };
}

export default function VenuesClient({ initialVenues, serverCity, initialParams }: VenuesClientProps) {
  // Since we fetch on the server, loading is INSTANTLY false
  const [filtered, setFiltered] = useState<Venue[]>(initialVenues);
  const [page, setPage] = useState(1);
  const [drawerOpen, setDrawerOpen] = useState(false);
  
  const [filters, setFilters] = useState<Filters>({
    ...DEFAULT_FILTERS,
    q: initialParams.q ?? "",
    city: initialParams.city ?? "",
    category: initialParams.category ?? "",
  });

  const PER_PAGE = 12;

  // Optimized Filter Engine
  const applyFilters = useCallback(() => {
    let list = [...initialVenues];
    if (filters.aiVerified) list = list.filter(v => v.aiVerified);
    if (filters.city) list = list.filter(v => v.city?.toLowerCase() === filters.city.toLowerCase());
    if (filters.category) list = list.filter(v => v.category === filters.category);
    if (filters.minCap > 0) list = list.filter(v => (v.capacity || 0) >= filters.minCap);
    if (filters.maxBudget < 500000) list = list.filter(v => (v.price || 0) <= filters.maxBudget);
    
    if (filters.q) {
      const q = filters.q.toLowerCase();
      list = list.filter(v =>
        [v.propertyName, v.location, v.city, v.category].join(" ").toLowerCase().includes(q)
      );
    }

    if (filters.sort === "price-asc") list.sort((a, b) => (a.price || 0) - (b.price || 0));
    if (filters.sort === "price-desc") list.sort((a, b) => (b.price || 0) - (a.price || 0));
    if (filters.sort === "capacity") list.sort((a, b) => (b.capacity || 0) - (a.capacity || 0));
    if (filters.sort === "rating") list.sort((a, b) => (b.rating || 0) - (a.rating || 0));

    setFiltered(list);
    setPage(1);
  }, [initialVenues, filters]);

  useEffect(() => { applyFilters(); }, [applyFilters]);

  const setF = (k: keyof Filters, v: unknown) => setFilters(f => ({ ...f, [k]: v }));
  const clearAll = () => setFilters(DEFAULT_FILTERS);
  
  const activeCount = useMemo(() => [
    filters.city, filters.category, filters.q,
    filters.aiVerified, filters.minCap > 0, filters.maxBudget < 500000,
  ].filter(Boolean).length, [filters]);

  const paged = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const totalPages = Math.ceil(filtered.length / PER_PAGE);

  // ── FILTER PANEL UI ───────────────────────────────────────────────────────
  const FilterPanel = () => (
    <div className="space-y-6">
      <label className="flex items-center gap-3 cursor-pointer group">
        <div className="relative flex items-center justify-center">
          <input type="checkbox" checked={filters.aiVerified} onChange={e => setF("aiVerified", e.target.checked)}
            className="w-5 h-5 rounded-md border-gray-300 text-[#0A4D92] focus:ring-[#0A4D92] transition-all peer" 
            aria-label="Filter by AI Verified Venues only"
          />
        </div>
        <span className="text-[14px] font-black text-gray-900 group-hover:text-[#0A4D92] transition-colors">AI Verified Only</span>
        <span className="ml-auto w-2 h-2 rounded-full bg-[#F26B21] animate-pulse"></span>
      </label>

      <div>
        <p className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-2">City</p>
        <select value={filters.city} onChange={e => setF("city", e.target.value)}
          className="w-full border-2 border-gray-100 rounded-xl px-4 py-3 text-[14px] font-bold text-gray-800 outline-none focus:border-[#0A4D92] bg-gray-50/50 transition-all"
          aria-label="Filter by City">
          <option value="">All Cities</option>
          {INDIAN_CITIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div>
        <p className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-2">Venue Type</p>
        <select value={filters.category} onChange={e => setF("category", e.target.value)}
          className="w-full border-2 border-gray-100 rounded-xl px-4 py-3 text-[14px] font-bold text-gray-800 outline-none focus:border-[#0A4D92] bg-gray-50/50 transition-all"
          aria-label="Filter by Venue Type">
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
        <input type="range" min={0} max={1000} step={50} value={filters.minCap} onChange={e => setF("minCap", Number(e.target.value))}
          className="w-full accent-[#0A4D92]" aria-label="Adjust Minimum Guest Capacity" />
      </div>

      <div>
        <div className="flex justify-between items-center mb-2">
          <p className="text-[11px] font-black text-gray-400 uppercase tracking-widest">Max Budget</p>
          <span className="text-[12px] font-black text-[#0A4D92] bg-[#0A4D92]/10 px-2 py-0.5 rounded-md" aria-live="polite">
            {filters.maxBudget >= 500000 ? "Any" : formatINR(filters.maxBudget)}
          </span>
        </div>
        <input type="range" min={5000} max={500000} step={5000} value={filters.maxBudget} onChange={e => setF("maxBudget", Number(e.target.value))}
          className="w-full accent-[#0A4D92]" aria-label="Adjust Maximum Budget" />
      </div>

      {activeCount > 0 && (
        <button 
          onClick={clearAll} 
          className="w-full py-3 mt-4 border-2 border-red-100 bg-red-50 rounded-xl text-[13px] font-black text-red-600 hover:bg-red-100 transition-all active:scale-95"
          {...generateVoiceProps("Clear", "all active filters")}
        >
          Clear All Filters
        </button>
      )}
    </div>
  );

  return (
    <>
      {/* ── HEADER & SEARCH (Citiviser Branded) ────────────────────── */}
      <header className="bg-gradient-to-b from-[#0A4D92] to-[#083d75] pt-12 pb-8 rounded-b-[2.5rem] shadow-lg">
        <div className="container max-w-7xl mx-auto px-5">
          <h1 className="font-black text-3xl md:text-5xl text-white tracking-tight mb-2">Explore <span className="text-[#F26B21]">Citiviser</span>.</h1>
          <p className="text-white/80 font-medium text-sm md:text-base mb-8">
            Showing {filtered.length} verified venues {serverCity !== "India" ? `in ${serverCity}` : "across India"}
          </p>
          
          <div className="relative max-w-2xl group">
            <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 group-focus-within:text-[#F26B21] transition-colors" />
            <input 
              value={filters.q} 
              onChange={e => setF("q", e.target.value)}
              placeholder="Search farmhouses, banquets, or locations..."
              className="w-full pl-14 pr-5 py-4 bg-white rounded-2xl text-[15px] font-bold text-gray-900 outline-none shadow-2xl border-2 border-white/20 focus:border-[#F26B21] placeholder:text-gray-400 transition-all" 
              aria-label="Search venues by name or location"
            />
          </div>
        </div>
      </header>

      {/* ── MAIN CONTENT GRID ──────────────────────────────────────── */}
      <div className="container max-w-7xl mx-auto px-5 py-8 pb-32">
        <div className="flex gap-8 relative">
          
          {/* DESKTOP SIDEBAR */}
          <aside className="hidden lg:block w-[300px] flex-shrink-0 sticky top-6 self-start">
            <div className="bg-white rounded-3xl border border-gray-100 p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-gray-100">
                <h2 className="font-black text-lg text-gray-900">Filters</h2>
                {activeCount > 0 && <span className="bg-[#0A4D92] text-white text-[10px] font-black px-2.5 py-1 rounded-full">{activeCount}</span>}
              </div>
              <FilterPanel />
            </div>
          </aside>

          {/* VENUES AREA */}
          <section className="flex-1 min-w-0" aria-label="Search Results">
            <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
              <button 
                onClick={() => setDrawerOpen(true)}
                className="lg:hidden flex items-center gap-2 px-5 py-3 bg-white border border-gray-200 shadow-sm rounded-xl text-[13px] font-black text-gray-900 active:scale-95 transition-transform"
                {...generateVoiceProps("Open", "mobile filter menu", undefined, drawerOpen)}
              >
                <SlidersHorizontal className="w-4 h-4 text-[#F26B21]" />
                Filters {activeCount > 0 && <span className="bg-[#0A4D92] text-white text-[10px] font-black px-2 py-0.5 rounded-full">{activeCount}</span>}
              </button>
              
              <div className="flex items-center gap-4 ml-auto">
                <select 
                  value={filters.sort} 
                  onChange={e => setF("sort", e.target.value)}
                  className="border-2 border-gray-100 rounded-xl px-4 py-2.5 text-[13px] font-bold text-gray-800 outline-none focus:border-[#0A4D92] bg-white cursor-pointer shadow-sm transition-all active:scale-95"
                  aria-label="Sort venues"
                >
                  <option value="relevance">Sort: Most Relevant</option>
                  <option value="price-asc">Price: Low → High</option>
                  <option value="price-desc">Price: High → Low</option>
                  <option value="capacity">Capacity: Large → Small</option>
                  <option value="rating">Best Rated</option>
                </select>
              </div>
            </div>

            {paged.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6" role="list">
                {paged.map((v, i) => (
                  <div key={v.id} className="animate-in fade-in slide-in-from-bottom-4 duration-500" style={{ animationDelay: `${i * 40}ms` }} role="listitem">
                    <VenueCard venue={v} priority={i < 4} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-20 bg-white rounded-[2rem] border border-gray-100 shadow-sm">
                <div className="w-20 h-20 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-6">
                  <Search className="w-8 h-8 text-gray-300" />
                </div>
                <h3 className="font-black text-gray-900 text-xl mb-3">No matching venues</h3>
                <p className="text-gray-500 text-[14px] mb-8 max-w-xs mx-auto font-medium">Try adjusting your budget or clearing filters to see more verified spaces.</p>
                <button 
                  onClick={clearAll} 
                  className="px-8 py-3.5 bg-[#0A4D92] text-white text-[14px] font-black rounded-xl shadow-lg hover:shadow-[#0A4D92]/30 transition-all active:scale-95"
                  {...generateVoiceProps("Clear", "all active filters")}
                >
                  Clear All Filters
                </button>
              </div>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-12 pb-10">
                <button 
                  onClick={() => setPage(p => Math.max(1, p - 1))} 
                  disabled={page === 1}
                  className="px-5 py-3 rounded-xl border-2 border-gray-100 text-[13px] font-black disabled:opacity-30 hover:border-[#0A4D92] hover:text-[#0A4D92] transition-all active:scale-95"
                  aria-label="Go to previous page"
                >
                  ‹ Prev
                </button>
                <span className="text-[13px] font-bold text-gray-400 mx-2" aria-live="polite">Page {page} of {totalPages}</span>
                <button 
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))} 
                  disabled={page === totalPages}
                  className="px-5 py-3 rounded-xl border-2 border-gray-100 text-[13px] font-black disabled:opacity-30 hover:border-[#0A4D92] hover:text-[#0A4D92] transition-all active:scale-95"
                  aria-label="Go to next page"
                >
                  Next ›
                </button>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* ── MOBILE DRAWER ──────────────────────────────────────────── */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" aria-modal="true" role="dialog">
          <div className="absolute inset-0 bg-gray-900/40 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-[2rem] p-6 max-h-[85vh] overflow-y-auto shadow-2xl animate-in slide-in-from-bottom-full duration-300">
            <div className="flex items-center justify-between mb-6 pb-4 border-b border-gray-100">
              <h3 className="font-black text-xl text-gray-900">Filters</h3>
              <button 
                onClick={() => setDrawerOpen(false)} 
                className="w-10 h-10 rounded-full bg-gray-50 flex items-center justify-center active:scale-90 transition-transform"
                {...generateVoiceProps("Close", "mobile filter menu", undefined, false)}
              >
                <X className="w-5 h-5 text-gray-900" />
              </button>
            </div>
            <FilterPanel />
            <div className="sticky bottom-0 bg-white pt-4 pb-2 mt-6 border-t border-gray-100">
              <button 
                onClick={() => setDrawerOpen(false)}
                className="w-full py-4 bg-[#0A4D92] text-white font-black rounded-2xl shadow-lg shadow-[#0A4D92]/20 active:scale-95 transition-transform text-[15px]"
                {...generateVoiceProps("Apply", `filters and show ${filtered.length} venues`)}
              >
                Show {filtered.length} Venues
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

