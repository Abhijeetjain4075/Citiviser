"use client";

// app/venues/VenuesClient.tsx
// ARCHITECTURE: Synchronous useMemo Engine, Tokenized Search, Strict Corporate Branding

import { useState, useMemo, useEffect, useLayoutEffect, useRef } from "react";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import VenueCard from "@/components/VenueCard"; // Ensure this path points to your components folder
import type { Venue } from "@/types";
import { VENUE_CATEGORIES, INDIAN_CITIES, formatINR } from "@/lib/utils";
import { Search, SlidersHorizontal, X, ShieldCheck } from "lucide-react";

interface Filters {
  q: string;
  city: string; 
  category: string;
  minCap: number; 
  maxBudget: number; 
  verifiedOnly: boolean; 
  sort: string;
}

const DEFAULT_FILTERS: Filters = {
  q: "", city: "", category: "", minCap: 0, maxBudget: 500000, verifiedOnly: false, sort: "relevance",
};

interface VenuesClientProps {
  initialVenues: Venue[];
  inventoryState: "available" | "empty" | "unavailable";
  serverCity:    string;
  initialParams: { category?: string; city?: string; q?: string };
}

export default function VenuesClient({ initialVenues, inventoryState, serverCity, initialParams }: VenuesClientProps) {
  const [page, setPage] = useState(1);
  const [drawerOpen, setDrawerOpen] = useState(false);
  useEscapeKey(drawerOpen, () => setDrawerOpen(false));

  useLayoutEffect(() => {
    // Publish the authoritative React state after the drawer DOM has committed.
    document.dispatchEvent(new CustomEvent("citiviser:modal-state-change", {
      detail: { filterDrawerOpen: drawerOpen },
    }));
  }, [drawerOpen]);

  useEffect(() => {
    if (!drawerOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [drawerOpen]);
  
  // Geo-default guard: the display city comes from an untrusted geo header and
  // is often a city with no inventory at all. Applying it as a *filter* then
  // hides the entire published catalogue — crawlers (which send no geo header)
  // always landed on "Delhi NCR" and saw an empty directory. Only preselect the
  // display city when the catalogue actually has venues there; otherwise show
  // all cities. An explicit ?city= in the URL is always honoured.
  const serverCityHasInventory = initialVenues.some((v) => v.city === serverCity);
  const defaultCity = initialParams.city ?? (
    serverCity === "India" || !serverCityHasInventory ? "" : serverCity
  );

  const [filters, setFilters] = useState<Filters>({
    ...DEFAULT_FILTERS,
    q: initialParams.q ?? "",
    city: defaultCity,
    category: initialParams.category ?? "",
  });
  // Reset target: the context the user arrived with — never blank defaults
  // that discard their city/category (previous reset stranded users).
  const initialFilters = useRef<Filters>({
    ...DEFAULT_FILTERS,
    q: initialParams.q ?? "",
    city: defaultCity,
    category: initialParams.category ?? "",
  });
  const router = useRouter();
  const pathname = usePathname();
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Shareable URLs: reflect filters in ?city=&category=&q= (debounced for typing).
  useEffect(() => {
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(() => {
      const qs = new URLSearchParams();
      if (filters.city) qs.set("city", filters.city);
      if (filters.category) qs.set("category", filters.category);
      if (filters.q) qs.set("q", filters.q);
      const next = qs.toString() ? `${pathname}?${qs.toString()}` : pathname;
      router.replace(next, { scroll: false });
    }, 300);
    return () => {
      if (syncTimer.current) clearTimeout(syncTimer.current);
    };
  }, [filters.city, filters.category, filters.q, pathname, router]);

  const handleFilterChange = (key: keyof Filters, val: any) => {
    setFilters((prev) => ({ ...prev, [key]: val }));
    setPage(1);
  };
    // 🌟 PEAK LOGIC: The Filter & Sort Engine
  const filteredVenues = useMemo(() => {
    const filtered = initialVenues.filter((v) => {
      const q = filters.q.toLowerCase();
      const passesSearch =
        !q ||
        v.propertyName.toLowerCase().includes(q) ||
        v.city.toLowerCase().includes(q) ||
        (v.category && v.category.toLowerCase().includes(q));

      const passesCity = !filters.city || filters.city === "All Cities" || v.city === filters.city;
      const passesCat  = !filters.category || filters.category === "All Venues" || v.category === filters.category;
      
      const vCap = v.maxGuestCapacity || v.capacity || 0;
      const passesCap  = vCap >= filters.minCap;
      
      // "Any Price" is not a price filter, so quote-led listings with an
      // unknown rate stay visible. An active budget filter is a numeric
      // comparison: an unknown or zero price never matches it.
      const hasKnownPrice = typeof v.price === "number" &&
        Number.isFinite(v.price) && v.price > 0;
      const passesBudget = filters.maxBudget >= 500000
        ? true
        : (hasKnownPrice && v.price! <= filters.maxBudget);

      // The toggle must read the real verification flag, not publication.
      const passesVerified = !filters.verifiedOnly || v.verified === true;

      return passesSearch && passesCity && passesCat && passesCap && passesBudget && passesVerified;
    });

    // 🌟 THE SORTING SHIELD FIX
    filtered.sort((a, b) => {
      // Price sorting is a numeric comparison. A quote-led listing with no
      // known rate cannot be ranked by price, so it sorts last in both
      // directions instead of scoring as ₹0.
      const knownPrice = (v: Venue) =>
        typeof v.price === "number" && Number.isFinite(v.price) && v.price > 0;

      if (filters.sort === "price_asc") {
        const priceA = knownPrice(a) ? a.price! : Infinity;
        const priceB = knownPrice(b) ? b.price! : Infinity;
        return priceA - priceB;
      }
      if (filters.sort === "price_desc") {
        const priceA = knownPrice(a) ? a.price! : -Infinity;
        const priceB = knownPrice(b) ? b.price! : -Infinity;
        return priceB - priceA;
      }
      if (filters.sort === "capacity_desc") {
        const capA = a.maxGuestCapacity || a.capacity || 0;
        const capB = b.maxGuestCapacity || b.capacity || 0;
        return capB - capA;
      }
      return 0; // fallback to relevance
    });

    return filtered;
  }, [filters, initialVenues]);

  const displayedVenues = filteredVenues.slice(0, page * 12);
    // ── FILTER COMPONENT ────────────────────────────────────────────────────────
  const filterPanel = (
    <div className="space-y-8">
      <div>
        <label className="text-xs font-black text-gray-500 uppercase tracking-widest block mb-3">Sort Results</label>
        <select
          aria-label="Sort venue results"
          value={filters.sort}
          onChange={(e) => handleFilterChange("sort", e.target.value)}
          className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3.5 text-sm font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92] focus:border-transparent outline-none appearance-none cursor-pointer transition-all"
        >
          <option value="relevance">Recommended</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="capacity_desc">Capacity: Largest First</option>
        </select>
      </div>

      <div>
        <label className="text-xs font-black text-gray-500 uppercase tracking-widest block mb-3">Location</label>
        <select aria-label="Filter venues by city" value={filters.city} onChange={(e) => handleFilterChange("city", e.target.value)} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3.5 text-sm font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92] focus:border-transparent outline-none appearance-none cursor-pointer transition-all">
          <option value="">All Cities</option>
          {INDIAN_CITIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div>
        <label className="text-xs font-black text-gray-500 uppercase tracking-widest block mb-3">Property Type</label>
        <select aria-label="Filter venues by property type" value={filters.category} onChange={(e) => handleFilterChange("category", e.target.value)} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3.5 text-sm font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92] focus:border-transparent outline-none appearance-none cursor-pointer transition-all">
          <option value="">All Categories</option>
          {VENUE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      <div>
        <div className="flex justify-between items-end mb-3">
          <label className="text-xs font-black text-gray-500 uppercase tracking-widest">Maximum Budget</label>
          <span className="text-sm font-black text-[#0A4D92] bg-[#0A4D92]/5 px-2.5 py-1 rounded-lg">
            {filters.maxBudget >= 500000 ? "Any Price" : `Up to ${formatINR(filters.maxBudget)}`}
          </span>
        </div>
        <input aria-label="Maximum budget in Indian rupees" aria-valuetext={filters.maxBudget >= 500000 ? "Any price" : `Up to ${formatINR(filters.maxBudget)}`} type="range" min="10000" max="500000" step="10000" value={filters.maxBudget} onChange={(e) => handleFilterChange("maxBudget", Number(e.target.value))} className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-[#0A4D92]" />
      </div>

      <div>
        <div className="flex justify-between items-end mb-3">
          <label className="text-xs font-black text-gray-500 uppercase tracking-widest">Minimum Capacity</label>
          <span className="text-sm font-black text-[#0A4D92] bg-[#0A4D92]/5 px-2.5 py-1 rounded-lg">{filters.minCap} Guests+</span>
        </div>
        <input aria-label="Minimum guest capacity" aria-valuetext={`${filters.minCap} guests or more`} type="range" min="0" max="2000" step="50" value={filters.minCap} onChange={(e) => handleFilterChange("minCap", Number(e.target.value))} className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-[#0A4D92]" />
      </div>

      <label className="flex items-center gap-3 p-4 border border-green-200 bg-green-50 rounded-xl cursor-pointer hover:bg-green-100 transition-colors">
        <input type="checkbox" checked={filters.verifiedOnly} onChange={(e) => handleFilterChange("verifiedOnly", e.target.checked)} className="w-5 h-5 text-green-600 rounded focus:ring-green-500" />
        <span className="text-sm font-black text-green-800 flex items-center gap-1.5"><ShieldCheck className="w-4 h-4"/> Verification review recorded</span>
      </label>
    </div>
  );

  return (
    <div className="container max-w-[1400px] mx-auto px-4 sm:px-6 py-6 md:py-8">
      {/* Search Header */}
      <div className="flex flex-col sm:flex-row gap-4 items-center justify-between mb-8 bg-white p-4 md:p-6 rounded-panel border border-gray-100 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
        <div className="relative w-full sm:max-w-xl">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
          <input type="search" aria-label="Search venues by name, location, or type" placeholder="Search venues by name, location, or type..." value={filters.q} onChange={(e) => handleFilterChange("q", e.target.value)} className="w-full pl-12 pr-4 py-4 bg-gray-50 border border-gray-200 rounded-2xl text-sm font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92] outline-none transition-all" />
        </div>
        <button onClick={() => setDrawerOpen(true)} className="lg:hidden w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-4 bg-gray-900 text-white font-black text-sm rounded-2xl shadow-md">
          <SlidersHorizontal className="w-4 h-4" /> Filters
        </button>
      </div>

      <div className="flex flex-col lg:flex-row gap-8">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-72 shrink-0">
          <div className="sticky top-24 bg-white rounded-panel border border-gray-100 p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
            <h2 className="font-black text-xl text-gray-900 mb-6 pb-4 border-b border-gray-100">Filter Portfolio</h2>
            {filterPanel}
          </div>
        </aside>

        {/* Main Grid */}
        <div className="flex-1 min-w-0">
          <div className="mb-6 flex items-center justify-between bg-blue-50/50 p-4 rounded-2xl border border-blue-100">
            <h2 className="text-sm font-black text-gray-900" aria-live="polite" aria-atomic="true">
              Showing <span className="text-[#0A4D92]">{filteredVenues.length}</span> listings
            </h2>
          </div>

          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6" aria-label="Venue Results">
            {displayedVenues.length > 0 ? (
              displayedVenues.map((venue: any) => <VenueCard key={venue.id} venue={venue} />)
            ) : (
              <div className="col-span-full py-20 text-center bg-white rounded-panel border border-gray-100 shadow-sm">
                <div className="w-20 h-20 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Search className="w-8 h-8 text-gray-500" />
                </div>
                {inventoryState === "empty" ? (
                  <>
                    <h3 className="text-xl font-black text-gray-900 mb-2">No host-claimed listings are currently published</h3>
                    <p className="text-gray-500 font-medium max-w-xl mx-auto">
                      There are no publicly bookable venue or stay listings available right now. We keep unclaimed records out of guest search rather than presenting them as available. Listing publication is not a physical inspection or identity verification.
                    </p>
                    <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
                      <Link href="/contact" className="px-6 py-3 bg-[#0A4D92] text-white font-bold text-sm rounded-xl hover:bg-[#083d75] transition-colors">
                        Tell us what you need
                      </Link>
                      <Link href="/host" className="px-6 py-3 border border-gray-300 text-gray-800 font-bold text-sm rounded-xl hover:bg-gray-50 transition-colors">
                        List or claim a property
                      </Link>
                    </div>
                  </>
                ) : inventoryState === "unavailable" ? (
                  <>
                    <h3 className="text-xl font-black text-gray-900 mb-2">Venue listings are temporarily unavailable</h3>
                    <p className="text-gray-500 font-medium max-w-xl mx-auto">
                      We could not load the public catalogue just now. This does not mean there are no listings. Please retry in a moment or contact support.
                    </p>
                    <button onClick={() => router.refresh()} className="mt-6 px-6 py-3 bg-gray-900 text-white font-black text-sm rounded-xl hover:bg-gray-800 transition-colors">
                      Retry catalogue
                    </button>
                  </>
                ) : (
                  <>
                    <h3 className="text-xl font-black text-gray-900 mb-2">No matching venues</h3>
                    <p className="text-gray-500 font-medium max-w-sm mx-auto">Adjust your filters to find spaces in this list.</p>
                    <button onClick={() => { setFilters(initialFilters.current); setPage(1); }} className="mt-6 px-6 py-3 bg-gray-900 text-white font-black text-sm rounded-xl hover:-translate-y-0.5 transition-all shadow-md">
                      Reset All Filters
                    </button>
                  </>
                )}
              </div>
            )}
            
            {displayedVenues.length < filteredVenues.length && (
              <div className="col-span-full mt-10 text-center">
                <button onClick={() => setPage((p) => p + 1)} className="px-8 py-4 bg-white border-2 border-gray-200 text-gray-900 font-black rounded-xl hover:border-[#0A4D92] hover:text-[#0A4D92] transition-colors shadow-sm">
                  Load More Properties
                </button>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-modal lg:hidden" aria-modal="true" role="dialog" aria-label="Filter options">
          <div className="absolute inset-0 bg-gray-900/40 backdrop-blur-sm transition-opacity" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
          <div className="absolute bottom-0 left-0 right-0 bg-white rounded-t-[2rem] p-6 max-h-[85vh] overflow-y-auto shadow-2xl transition-transform">
            <div className="flex items-center justify-between mb-6 pb-4 border-b border-gray-100">
              <h3 className="font-black text-xl text-gray-900">Filters</h3>
              <button autoFocus onClick={() => setDrawerOpen(false)} className="w-10 h-10 rounded-full bg-gray-50 flex items-center justify-center hover:bg-gray-200 transition-colors" aria-label="Close filters">
                <X className="w-5 h-5 text-gray-900" />
              </button>
            </div>
            {filterPanel}
            <div className="sticky bottom-0 bg-white pt-4 pb-2 mt-6 border-t border-gray-100">
              <button onClick={() => setDrawerOpen(false)} className="w-full py-4 bg-[#0A4D92] text-white font-black rounded-2xl shadow-lg active:scale-95 transition-transform">
                Apply Filters
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
