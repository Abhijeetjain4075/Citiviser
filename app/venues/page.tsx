"use client";
import { useState, useEffect, useCallback, Suspense } from "react";
import { collection, query, where, getDocs, orderBy } from "firebase/firestore";
import { db }             from "@/lib/firebase";
import VenueCard          from "@/components/VenueCard";
import type { Venue }     from "@/types";
import { VENUE_CATEGORIES, INDIAN_CITIES, formatINR } from "@/lib/utils";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import SchemaBuilder from '@/components/SchemaBuilder';

export const dynamic = "force-dynamic";

interface Filters {
  q:           string;
  city:        string;
  category:    string;
  minCap:      number;
  maxBudget:   number;
  aiVerified:  boolean;
  sort:        string;
}

const DEFAULT_FILTERS: Filters = {
  q: "", city: "", category: "", minCap: 0, maxBudget: 500000, aiVerified: false, sort: "relevance",
};

// ── 1. Filter Panel Component ─────────────────────────────────────────────
interface FilterPanelProps {
  filters:    Filters;
  setF:       (k: keyof Filters, v: unknown) => void;
  clearAll:   () => void;
  activeCount: number;
}

function FilterPanel({ filters, setF, clearAll, activeCount }: FilterPanelProps) {
  return (
    <div className="space-y-5">
      <label className="flex items-center gap-2.5 cursor-pointer">
        <input type="checkbox" checked={filters.aiVerified} onChange={e => setF("aiVerified", e.target.checked)}
          className="w-4 h-4 rounded accent-blue" />
        <span className="text-sm font-bold text-slate-800">AI Verified Only</span>
      </label>

      <div>
        <p className="text-xs font-black text-slate-500 uppercase tracking-widest mb-2">City</p>
        <select value={filters.city} onChange={e => setF("city", e.target.value)}
          className="w-full border-2 border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-blue bg-white">
          <option value="">All Cities</option>
          {INDIAN_CITIES.map(c => <option key={c}>{c}</option>)}
        </select>
      </div>

      <div>
        <p className="text-xs font-black text-slate-500 uppercase tracking-widest mb-2">Venue Type</p>
        <select value={filters.category} onChange={e => setF("category", e.target.value)}
          className="w-full border-2 border-slate-200 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-blue bg-white">
          <option value="">All Types</option>
          {VENUE_CATEGORIES.map(c => <option key={c}>{c}</option>)}
        </select>
      </div>

      <div>
        <p className="text-xs font-black text-slate-500 uppercase tracking-widest mb-2">
          Min Guests: <span className="text-blue">{filters.minCap > 0 ? `${filters.minCap}+` : "Any"}</span>
        </p>
        <input type="range" min={0} max={1000} step={50} value={filters.minCap}
          onChange={e => setF("minCap", Number(e.target.value))}
          className="w-full accent-blue" />
      </div>

      <div>
        <p className="text-xs font-black text-slate-500 uppercase tracking-widest mb-2">
          Max Budget: <span className="text-blue">{filters.maxBudget >= 500000 ? "Any" : formatINR(filters.maxBudget)}</span>
        </p>
        <input type="range" min={5000} max={500000} step={5000} value={filters.maxBudget}
          onChange={e => setF("maxBudget", Number(e.target.value))}
          className="w-full accent-blue" />
      </div>

      {activeCount > 0 && (
        <button onClick={clearAll} className="w-full py-2 border-2 border-slate-200 rounded-xl text-sm font-bold text-slate-600 hover:border-red-300 hover:text-red-500 transition-all">
          Clear All Filters
        </button>
      )}
    </div>
  );
}

// ── 2. Core Directory Logic Component ─────────────────────────────────────
function VenuesContent() {
  const sp       = useSearchParams();
  const [all,    setAll]    = useState<Venue[]>([]);
  const [filtered,setFiltered] = useState<Venue[]>([]);
  const [loading, setLoading]  = useState(true);
  const [page,    setPage]     = useState(1);
  const [filters, setFilters]  = useState<Filters>({
    ...DEFAULT_FILTERS,
    q:        sp.get("q")        ?? "",
    city:     sp.get("city")     ?? "",
    category: sp.get("type")     ?? "",
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const PER_PAGE = 12;

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const snap = await getDocs(query(
          collection(db, "venues"),
          where("status", "==", "active"),
          orderBy("bookingCount", "desc")
        ));
        setAll(snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue)));
      } catch { /* silently fail — Firestore may be empty */ }
      finally { setLoading(false); }
    }
    load();
  }, []);

  const applyFilters = useCallback(() => {
    let list = [...all];
    if (filters.aiVerified)         list = list.filter(v => v.aiVerified);
    if (filters.city)               list = list.filter(v => v.city?.toLowerCase() === filters.city.toLowerCase());
    if (filters.category)           list = list.filter(v => v.category === filters.category);
    if (filters.minCap > 0)         list = list.filter(v => (v.capacity || 0) >= filters.minCap);
    if (filters.maxBudget < 500000) list = list.filter(v => (v.price || 0) <= filters.maxBudget);
    if (filters.q) {
      const q = filters.q.toLowerCase();
      list = list.filter(v =>
        [v.propertyName, v.location, v.city, v.category, v.description].join(" ").toLowerCase().includes(q)
      );
    }
    if (filters.sort === "price-asc")  list.sort((a, b) => a.price - b.price);
    if (filters.sort === "price-desc") list.sort((a, b) => b.price - a.price);
    if (filters.sort === "capacity")   list.sort((a, b) => b.capacity - a.capacity);
    if (filters.sort === "rating")     list.sort((a, b) => b.rating - a.rating);
    setFiltered(list);
    setPage(1);
  }, [all, filters]);

  useEffect(() => { applyFilters(); }, [applyFilters]);

  const setF = (k: keyof Filters, v: unknown) => setFilters(f => ({ ...f, [k]: v }));
  const clearAll = () => setFilters(DEFAULT_FILTERS);
  const activeCount = [
    filters.city, filters.category, filters.q,
    filters.aiVerified, filters.minCap > 0, filters.maxBudget < 500000,
  ].filter(Boolean).length;

  const paged      = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const totalPages = Math.ceil(filtered.length / PER_PAGE);

  return (
    <div className="min-h-screen">
      {/* 🚀 THE SCHEMA BUILDER: Connected to the live component tree */}
      <SchemaBuilder type="venues_directory" />

      {/* ── HEADER & SEARCH ──────────────────────────────────────────── */}
      <div className="bg-gradient-to-r from-[#0A4D92] to-blue-600 py-10">
        <div className="container max-w-7xl mx-auto px-4">
          <h1 className="font-display font-black text-3xl md:text-5xl text-white mb-2">Browse Verified Venues</h1>
          <p className="text-blue-100 text-sm md:text-base mb-6">
            {loading ? "Loading India's top venues…" : `${filtered.length} verified venue${filtered.length !== 1 ? "s" : ""} found for your perfect event`}
          </p>
          <div className="relative max-w-2xl">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
            <input value={filters.q} onChange={e => setF("q", e.target.value)}
              placeholder="Search by city, farmhouse, banquet name…"
              className="w-full pl-12 pr-4 py-4 bg-white rounded-2xl text-sm md:text-base font-medium text-slate-900 outline-none shadow-xl border border-white/20 placeholder:text-slate-400 focus:ring-4 focus:ring-blue-400/30 transition-all" />
          </div>
        </div>
      </div>

      {/* ── MAIN CONTENT GRID ──────────────────────────────────────── */}
      <div className="container max-w-7xl mx-auto px-4 py-8">
        <div className="flex gap-7 relative">
          
          {/* DESKTOP SIDEBAR */}
          <aside className="hidden lg:block w-[280px] flex-shrink-0 sticky top-24 self-start">
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-100">
                <h2 className="font-bold text-lg text-slate-900">Filters</h2>
                {activeCount > 0 && <span className="bg-[#0A4D92] text-white text-xs font-black px-2.5 py-1 rounded-full shadow-sm">{activeCount}</span>}
              </div>
              <FilterPanel filters={filters} setF={setF} clearAll={clearAll} activeCount={activeCount} />
            </div>
          </aside>

          {/* VENUES AREA */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
              <button onClick={() => setDrawerOpen(true)}
                className="lg:hidden flex items-center gap-2 px-5 py-2.5 bg-white border border-slate-200 shadow-sm rounded-xl text-sm font-bold text-slate-700 active:scale-95 transition-transform">
                <SlidersHorizontal className="w-4 h-4" />
                Filters {activeCount > 0 && <span className="bg-[#0A4D92] text-white text-xs font-black px-1.5 py-0.5 rounded-full">{activeCount}</span>}
              </button>
              
              <div className="flex items-center gap-3 ml-auto">
                <span className="text-sm text-slate-500 font-semibold hidden sm:block">{filtered.length} Results</span>
                <select value={filters.sort} onChange={e => setF("sort", e.target.value)}
                  className="border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-[#0A4D92] focus:ring-2 focus:ring-blue-100 bg-white cursor-pointer shadow-sm transition-all">
                  <option value="relevance">Sort: Most Relevant</option>
                  <option value="price-asc">Price: Low → High</option>
                  <option value="price-desc">Price: High → Low</option>
                  <option value="capacity">Capacity: Large → Small</option>
                  <option value="rating">Best Rated</option>
                </select>
              </div>
            </div>

            {loading && (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {[...Array(6)].map((_, i) => (
                  <div key={i} className="rounded-3xl overflow-hidden border border-slate-100 bg-white shadow-sm animate-pulse">
                    <div className="bg-slate-200 h-56" />
                    <div className="p-5 space-y-3">
                      <div className="bg-slate-200 rounded-lg h-5 w-3/4" />
                      <div className="bg-slate-200 rounded-lg h-4 w-1/2" />
                      <div className="bg-slate-200 rounded-lg h-10 w-full mt-4" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!loading && paged.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 animate-fade-in">
                {paged.map((v, i) => <VenueCard key={v.id} venue={v} priority={i < 3} />)}
              </div>
            )}

            {!loading && filtered.length === 0 && (
              <div className="text-center py-24 bg-white rounded-3xl border border-slate-100 shadow-sm">
                <p className="text-6xl mb-6">🔍</p>
                <h3 className="font-bold text-slate-900 text-xl mb-3">No venues match your filters</h3>
                <p className="text-slate-500 text-base mb-8 max-w-sm mx-auto">Try adjusting your budget, selecting a different city, or clearing your filters to see more results.</p>
                <button onClick={clearAll} className="px-8 py-3.5 bg-[#0A4D92] text-white font-bold rounded-xl shadow-lg hover:-translate-y-1 hover:shadow-blue-500/30 transition-all active:scale-95">
                  Clear All Filters
                </button>
              </div>
            )}

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-12 flex-wrap pb-10">
                <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                  className="px-5 py-2.5 rounded-xl border-2 border-slate-200 text-sm font-bold disabled:opacity-40 hover:border-[#0A4D92] hover:text-[#0A4D92] transition-all">‹ Prev</button>
                {[...Array(totalPages)].map((_, i) => (
                  <button key={i} onClick={() => setPage(i + 1)}
                    className={`w-11 h-11 rounded-xl border-2 text-sm font-bold transition-all ${page === i + 1 ? "bg-[#0A4D92] border-[#0A4D92] text-white shadow-md" : "border-slate-200 hover:border-[#0A4D92] hover:text-[#0A4D92]"}`}>
                    {i + 1}
                  </button>
                ))}
                <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                  className="px-5 py-2.5 rounded-xl border-2 border-slate-200 text-sm font-bold disabled:opacity-40 hover:border-[#0A4D92] hover:text-[#0A4D92] transition-all">Next ›</button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── MOBILE DRAWER ──────────────────────────────────────────── */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity" onClick={() => setDrawerOpen(false)} />
          <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-3xl p-6 max-h-[85vh] overflow-y-auto animate-slide-up shadow-2xl">
            <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-100">
              <h3 className="font-bold text-xl text-slate-900">Filters</h3>
              <button onClick={() => setDrawerOpen(false)} className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center hover:bg-slate-200 transition-colors">
                <X className="w-5 h-5 text-slate-600" />
              </button>
            </div>
            <FilterPanel filters={filters} setF={setF} clearAll={clearAll} activeCount={activeCount} />
            <div className="sticky bottom-0 bg-white pt-4 pb-2 mt-6 border-t border-slate-100">
              <button onClick={() => setDrawerOpen(false)}
                className="w-full py-4 bg-[#0A4D92] text-white font-bold rounded-2xl shadow-lg active:scale-95 transition-transform text-lg">
                Show {filtered.length} Venues
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── 3. Final Default Export ───────────────────────────────────────────────
export default function VenuesPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen">
        <div className="bg-gradient-to-r from-slate-200 to-slate-100 py-16 animate-pulse">
          <div className="container max-w-7xl mx-auto px-4">
            <div className="bg-slate-300 rounded-lg h-10 w-64 mb-4" />
            <div className="bg-slate-300 rounded-lg h-5 w-48 mb-8" />
            <div className="bg-white/50 rounded-2xl h-14 max-w-2xl" />
          </div>
        </div>
        <div className="container max-w-7xl mx-auto px-4 py-8">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="rounded-3xl overflow-hidden border border-slate-100 bg-white shadow-sm animate-pulse">
                <div className="bg-slate-200 h-56" />
                <div className="p-5 space-y-3">
                  <div className="bg-slate-200 rounded-lg h-5 w-3/4" />
                  <div className="bg-slate-200 rounded-lg h-4 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    }>
      <VenuesContent />
    </Suspense>
  );
                  }

