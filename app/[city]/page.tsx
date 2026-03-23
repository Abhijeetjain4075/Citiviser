"use client";

/**
 * CITIVISER | PROGRAMMATIC SEO CITY HUBS (V1.0 - THE SCALER)
 * ─────────────────────────────────────────────────────────────────────────────
 * STRICT SEQUENCE EXECUTION:
 * 1. SEO -> 2. AEO -> 3. GEO -> 4. VEO -> 5. EEAT -> 6. Local SEO -> 
 * 7. VSO -> 8. ASO -> 9. MO -> 10. SSO -> 11. CRO -> 12. Programmatic SEO -> 
 * 13. CRO -> 14. GHO -> 15. TECHNICAL SEO
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { useState, useEffect, use } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { Venue } from "@/types";
import { formatINR } from "@/lib/utils";
import Image from "next/image";
import Link from "next/link";

// 1. SEO & 7. VSO: Safely imported icons for high-performance rendering
import { 
  MapPin, Star, ShieldCheck, ChevronRight, 
  Building2, Search, ArrowRight, CheckCircle2 
} from "lucide-react";

// 4. VEO & 15. TECHNICAL SEO: RankEngine capabilities
import { generateVoiceProps, generateGodLevelSchema } from "@/lib/rankEngine";

// 12. Programmatic SEO: Helper to convert URL slugs to database-friendly text (e.g., "new-delhi" -> "New Delhi")
function formatCityName(slug: string) {
  return decodeURIComponent(slug)
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

export default function CityHubPage({ params }: { params: Promise<{ city: string }> }) {
  // 15. TECHNICAL SEO: Next 16+ Edge-compatible param unwrapping
  const { city: citySlug } = use(params);
  const cityName = formatCityName(citySlug);
  
  // 15. TECHNICAL SEO: Dynamic canonical domain handling
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";
  const canonicalUrl = `${baseUrl}/${citySlug}`;

  // 10. SSO (State Sync Optimization): Client data matrix
  const [venues, setVenues] = useState<Venue[]>([]);
  const [loading, setLoading] = useState(true);

  // 14. GHO (Green Hosting Optimization): Fetch only what is needed, strictly indexed
  useEffect(() => {
    async function fetchCityVenues() {
      setLoading(true);
      try {
        // Querying exactly for the active venues in this specific programmatic city
        const q = query(
          collection(db, "venues"),
          where("city", "==", cityName),
          where("status", "==", "active")
        );
        const snap = await getDocs(q);
        setVenues(snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Venue)));
      } catch (error) {
        console.error("GHO Error: Failed to fetch city matrix", error);
      } finally {
        setLoading(false);
      }
    }
    fetchCityVenues();
  }, [cityName]);

  // 14. GHO: Skeleton Loaders to prevent Layout Shift (Cumulative Layout Shift optimization)
  if (loading) return (
    <main className="min-h-screen bg-slate-50/50 pt-24 pb-20">
      <div className="container max-w-7xl mx-auto px-5">
        <div className="animate-pulse bg-slate-200 h-12 w-3/4 md:w-1/2 rounded-xl mb-4" />
        <div className="animate-pulse bg-slate-200 h-6 w-1/2 md:w-1/3 rounded-md mb-12" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="bg-white rounded-[2rem] border border-slate-100 overflow-hidden shadow-sm h-96">
              <div className="animate-pulse bg-slate-100 h-56 w-full" />
              <div className="p-6 space-y-4">
                <div className="animate-pulse bg-slate-100 h-6 w-3/4 rounded-md" />
                <div className="animate-pulse bg-slate-100 h-4 w-1/2 rounded-md" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
    return (
    <main className="min-h-screen bg-slate-50/50 pb-20 pt-8" aria-label={`Venues in ${cityName}`}>
      
      {/* 2. AEO, 6. Local SEO & 15. TECHNICAL SEO INJECTION */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            "url": canonicalUrl,
            "name": `Top Verified Venues and Banquet Halls in ${cityName}`,
            "description": `Book the best 0% commission venues in ${cityName}. Direct UPI payments to hosts, AI-verified properties, and instant booking.`,
            "provider": generateGodLevelSchema("organization" as any)
          })
        }}
      />

      {/* 1. SEO & 3. GEO: Hyper-Localized Header */}
      <header className="bg-gradient-to-br from-[#0b1120] to-[#1e293b] py-16 md:py-24 relative overflow-hidden mb-12">
        <div className="absolute inset-0 bg-[url('/noise.png')] opacity-[0.03] mix-blend-overlay"></div>
        <div className="container px-5 mx-auto max-w-7xl relative z-10 text-center md:text-left">
          
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 mb-6">
            <Link href="/" className="text-slate-400 hover:text-white text-[10px] md:text-xs font-bold uppercase tracking-widest transition-colors">India</Link>
            <ChevronRight className="w-3 h-3 text-slate-600" />
            <span className="text-white text-[10px] md:text-xs font-black uppercase tracking-widest bg-[#0A4D92] px-3 py-1 rounded-md shadow-sm">{cityName}</span>
          </div>
          
          <h1 className="font-display font-black text-4xl md:text-6xl text-white tracking-tight mb-5 leading-tight">
            Discover Verified <br className="hidden md:block" />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-[#0A4D92]">Venues in {cityName}</span>
          </h1>
          
          <p className="text-slate-400 text-sm md:text-lg max-w-2xl font-medium leading-relaxed mx-auto md:mx-0">
            Skip the middlemen. Browse {venues.length > 0 ? venues.length : 'exclusive'} AI-verified banquet halls, farmhouses, and event spaces in {cityName}. <strong>0% Platform Commission.</strong>
          </p>

          {/* 5. EEAT: Local Trust Signals */}
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-4 mt-8">
            <span className="flex items-center gap-2 text-xs font-bold text-slate-300 bg-white/5 border border-white/10 px-4 py-2 rounded-xl backdrop-blur-md">
              <ShieldCheck className="w-4 h-4 text-green-400" /> AI Verified Hosts
            </span>
            <span className="flex items-center gap-2 text-xs font-bold text-slate-300 bg-white/5 border border-white/10 px-4 py-2 rounded-xl backdrop-blur-md">
              <CheckCircle2 className="w-4 h-4 text-blue-400" /> Direct UPI Contracts
            </span>
          </div>

        </div>
      </header>

      <section className="container px-5 mx-auto max-w-7xl">
        {/* 13. CRO: Zero-Result Trap (If no venues exist in this programmatic city yet) */}
        {venues.length === 0 ? (
          <div className="w-full py-24 bg-white rounded-[2.5rem] border border-slate-200 flex flex-col items-center justify-center text-center px-6 shadow-xl shadow-slate-200/40">
            <div className="w-24 h-24 bg-blue-50 rounded-full flex items-center justify-center mb-6 shadow-inner">
              <MapPin className="w-10 h-10 text-[#0A4D92]" />
            </div>
            <h2 className="text-3xl font-black text-slate-900 tracking-tight mb-4">We are expanding to {cityName}!</h2>
            <p className="text-base font-medium text-slate-500 mb-8 max-w-lg leading-relaxed">
              We haven't onboarded AI-verified hosts in {cityName} just yet, but our network is growing rapidly. Are you a venue owner here?
            </p>
            <div className="flex flex-col sm:flex-row gap-4 w-full justify-center">
              <Link 
                href="/" 
                className="px-8 py-4 bg-slate-100 text-slate-700 font-black text-base rounded-xl hover:bg-slate-200 transition-all flex items-center justify-center gap-2"
                {...generateVoiceProps("Search", "Go back to main search")}
              >
                <Search className="w-4 h-4" /> Search other cities
              </Link>
              <Link 
                href="/host" 
                className="px-8 py-4 bg-[#0A4D92] text-white font-black text-base rounded-xl hover:-translate-y-1 shadow-lg hover:shadow-[#0A4D92]/30 transition-all flex items-center justify-center gap-2"
                {...generateVoiceProps("List Venue", `List your venue in ${cityName}`)}
              >
                List a Venue in {cityName} <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8" role="list">
            {/* 12. Programmatic SEO & 11. CRO: Dynamic Grid Injection */}
            {venues.map((venue) => (
              <Link 
                href={`/venue/${venue.slug || venue.id}`} 
                key={venue.id}
                role="listitem"
                className="bg-white rounded-[2rem] border border-slate-100 overflow-hidden hover:shadow-2xl hover:border-[#0A4D92]/30 transition-all duration-300 flex flex-col group cursor-pointer"
                {...generateVoiceProps("View Venue", `View details for ${venue.propertyName}`)}
              >
                
                {/* 7. VSO & 9. MO: Highly optimized visual anchor */}
                <div className="relative h-64 bg-slate-100 overflow-hidden">
                  {/* 15. TECHNICAL SEO: Safe (images || []) fallback applied strictly */}
                  {venue.coverImage || (venue.images || [])[0] ? (
                    <Image 
                      src={venue.coverImage || (venue.images || [])[0]} 
                      alt={`${venue.propertyName} located in ${cityName}`} 
                      fill 
                      className="object-cover group-hover:scale-105 transition-transform duration-700" 
                      sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                      priority={venues.indexOf(venue) < 3} // LCP Optimization for first 3 images
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-300">
                      <Building2 className="w-10 h-10" />
                    </div>
                  )}
                  
                  {/* 5. EEAT Badge */}
                  {venue.aiVerified && (
                    <div className="absolute top-4 left-4 z-10">
                      <span className="bg-[#0A4D92]/90 backdrop-blur-md text-white text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-lg shadow-lg flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5" /> AI Verified
                      </span>
                    </div>
                  )}
                </div>
                
                {/* Data Matrix */}
                <div className="p-6 lg:p-8 flex-1 flex flex-col">
                  <div className="flex justify-between items-start mb-2 gap-4">
                    <h2 className="font-display font-black text-xl text-slate-900 tracking-tight line-clamp-1 group-hover:text-[#0A4D92] transition-colors">
                      {venue.propertyName}
                    </h2>
                    {venue.rating && (
                      <span className="flex items-center gap-1 text-sm font-black text-slate-700 bg-amber-50 px-2 py-1 rounded-md shrink-0">
                        <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" /> {venue.rating}
                      </span>
                    )}
                  </div>
                  
                  {/* 6. Local SEO Density */}
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-6 flex items-center gap-1.5 line-clamp-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-300 shrink-0" /> 
                    {venue.location ? `${venue.location}, ${cityName}` : cityName} · {venue.category}
                  </p>
                  
                  {/* Financial & Booking Meta */}
                  <div className="mt-auto pt-6 border-t border-slate-100 flex items-end justify-between">
                    <div>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Direct Contract Rate</p>
                      <p className="font-black text-slate-900 text-2xl tracking-tight">
                        {formatINR(venue.price)} <span className="text-xs font-bold text-slate-400 ml-0.5">/{venue.priceUnit || 'day'}</span>
                      </p>
                    </div>
                    <div className="w-10 h-10 rounded-full bg-slate-50 group-hover:bg-[#0A4D92] flex items-center justify-center transition-colors shrink-0 shadow-sm border border-slate-100 group-hover:border-[#0A4D92]">
                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-white transition-colors" />
                    </div>
                  </div>
                </div>

              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  );
          }
                    
