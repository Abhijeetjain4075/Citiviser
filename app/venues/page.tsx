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

export default function VenuesDirectory() {
  return (
    <div className="min-h-screen">
      <SchemaBuilder type="venues_directory" />
      {/* Your grid of venues goes here */}
    </div>
  );
}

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
// ── FilterPanel extracted to top-level component ─────────────────────────────
// Must be outside VenuesContent — otherwise React creates a new component type
// on every parent render, causing full remounts and text inputs losing focus.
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
      <div className="bg-gradient-to-r from-navy to-blue py-10">
        <div className="container">
          <h1 className="font-display font-black text-3xl text-white mb-2">Browse Venues</h1>
          <p className="text-slate-300 text-sm">
            {loading ? "Loading…" : `${filtered.length} verified venue${filtered.length !== 1 ? "s" : ""} found`}
          </p>
          <div className="relative mt-5 max-w-lg">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input value={filters.q} onChange={e => setF("q", e.target.value)}
              placeholder="Search city, venue name, type…"
              className="w-full pl-11 pr-4 py-3 bg-white rounded-xl text-sm font-medium text-slate-900 outline-none shadow-lg placeholder:text-slate-400" />
          </div>
        </div>
      </div>

      <div className="container py-8">
        <div className="flex gap-7">
          <aside className="hidden lg:block w-64 flex-shrink-0 sticky top-24 self-start">
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <div className="flex items-center justify-between mb-5">
                <h2 className="font-bold text-sm text-slate-900">Filters</h2>
                {activeCount > 0 && <span className="bg-blue text-white text-xs font-black px-2 py-0.5 rounded-full">{activeCount}</span>}
              </div>
              <FilterPanel filters={filters} setF={setF} clearAll={clearAll} activeCount={activeCount} />
            </div>
          </aside>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-3 mb-6 flex-wrap">
              <button onClick={() => setDrawerOpen(true)}
                className="lg:hidden flex items-center gap-2 px-4 py-2 bg-white border-2 border-slate-200 rounded-xl text-sm font-bold text-slate-700">
                <SlidersHorizontal className="w-4 h-4" />
                Filters {activeCount > 0 && <span className="bg-blue text-white text-xs font-black px-1.5 py-0.5 rounded-full">{activeCount}</span>}
              </button>
              <div className="flex items-center gap-2 ml-auto">
                <span className="text-xs text-slate-500 font-semibold">{filtered.length} venues</span>
                <select value={filters.sort} onChange={e => setF("sort", e.target.value)}
                  className="border-2 border-slate-200 rounded-xl px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-blue bg-white">
                  <option value="relevance">Most Relevant</option>
                  <option value="price-asc">Price: Low → High</option>
                  <option value="price-desc">Price: High → Low</option>
                  <option value="capacity">Capacity: Large → Small</option>
                  <option value="rating">Best Rated</option>
                </select>
              </div>
            </div>

            {loading && (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                {[...Array(6)].map((_, i) => (
                  <div key={i} className="rounded-2xl overflow-hidden border border-slate-200 bg-white">
                    <div className="skeleton h-48" />
                    <div className="p-4 space-y-2">
                      <div className="skeleton h-4 w-3/4" />
                      <div className="skeleton h-3 w-1/2" />
                      <div className="skeleton h-8 mt-3" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!loading && paged.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5 animate-fade-in">
                {paged.map((v, i) => <VenueCard key={v.id} venue={v} priority={i < 3} />)}
              </div>
            )}

            {!loading && filtered.length === 0 && (
              <div className="text-center py-20">
                <p className="text-5xl mb-4">🔍</p>
                <h3 className="font-bold text-slate-700 text-lg mb-2">No venues match your filters</h3>
                <p className="text-slate-500 text-sm mb-6">Try adjusting or clearing your filters.</p>
                <button onClick={clearAll} className="px-6 py-3 bg-blue text-white font-bold rounded-xl hover:-translate-y-0.5 transition-all">
                  Clear Filters
                </button>
              </div>
            )}

            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 mt-10 flex-wrap">
                <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
                  className="px-4 py-2 rounded-xl border-2 border-slate-200 text-sm font-bold disabled:opacity-40 hover:border-blue hover:text-blue transition-all">‹ Prev</button>
                {[...Array(totalPages)].map((_, i) => (
                  <button key={i} onClick={() => setPage(i + 1)}
                    className={`w-10 h-10 rounded-xl border-2 text-sm font-bold transition-all ${page === i + 1 ? "bg-blue border-blue text-white" : "border-slate-200 hover:border-blue hover:text-blue"}`}>
                    {i + 1}
                  </button>
                ))}
                <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                  className="px-4 py-2 rounded-xl border-2 border-slate-200 text-sm font-bold disabled:opacity-40 hover:border-blue hover:text-blue transition-all">Next ›</button>
              </div>
            )}
          </div>
        </div>
      </div>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setDrawerOpen(false)} />
          <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-3xl p-6 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <h3 className="font-bold text-lg">Filters</h3>
              <button onClick={() => setDrawerOpen(false)} className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center">
                <X className="w-4 h-4" />
              </button>
            </div>
            <FilterPanel filters={filters} setF={setF} clearAll={clearAll} activeCount={activeCount} />
            <button onClick={() => setDrawerOpen(false)}
              className="w-full mt-5 py-3 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl">
              Show {filtered.length} Results
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function VenuesPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen">
        <div className="bg-gradient-to-r from-navy to-blue py-10">
          <div className="container">
            <div className="skeleton h-8 w-48 mb-4" />
            <div className="skeleton h-4 w-32" />
          </div>
        </div>
        <div className="container py-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="rounded-2xl overflow-hidden border border-slate-200 bg-white">
                <div className="skeleton h-48" />
                <div className="p-4 space-y-2">
                  <div className="skeleton h-4 w-3/4" />
                  <div className="skeleton h-3 w-1/2" />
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
