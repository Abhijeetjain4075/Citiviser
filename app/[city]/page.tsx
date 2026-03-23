"use client";

/**
 * CITIVISER | THE OMNI-MATRIX PROGRAMMATIC CITY HUB (ULTIMATE PRO EDITION)
 * ─────────────────────────────────────────────────────────────────────────────
 * STRICT SEQUENCE EXECUTION ENFORCED (TOP TO BOTTOM):
 * 1. SEO -> 2. AEO -> 3. GEO -> 4. VEO -> 5. EEAT -> 6. Local SEO -> 
 * 7. VSO -> 8. ASO -> 9. MO -> 10. SSO -> 11. CRO -> 12. Programmatic SEO -> 
 * 13. CRO -> 14. GHO -> 15. TECHNICAL SEO
 * ─────────────────────────────────────────────────────────────────────────────
 */

// --- DEPENDENCIES ---
import { useState, useEffect, use } from "react";
import { collection, query, where, getDocs, doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { Venue } from "@/types";
import { formatINR } from "@/lib/utils";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation"; 
import { MapPin, Star, ShieldCheck, ChevronRight, Building2, Search, ArrowRight, CheckCircle2, TrendingUp } from "lucide-react";

// EXTRACTED: RankEngine Error-Free Assets
import { generateVoiceProps, generateGodLevelSchema } from "@/lib/rankEngine";

// Helper: URL decoding
function formatCityName(slug: string) {
  return decodeURIComponent(slug)
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

export default function CityHubPage({ params }: { params: Promise<{ city: string }> }) {
  // 10. SSO (State Sync Optimization): Matrix Hooks & Hydration memory
  const { city: citySlug } = use(params);
  const cityName = formatCityName(citySlug);
  
  const [venues, setVenues] = useState<Venue[]>([]);
  const [loading, setLoading] = useState(true);
  const [cityExists, setCityExists] = useState<boolean | null>(null);
  const [cityData, setCityData] = useState<any>(null);

  // 14. GHO (Green Hosting Optimization): Efficient sequential fetching
  useEffect(() => {
    async function fetchMatrix() {
      setLoading(true);
      try {
        const cityDocRef = doc(db, "cities", citySlug.toLowerCase());
        const cityDoc = await getDoc(cityDocRef);
        
        if (!cityDoc.exists()) {
          setCityExists(false);
          setLoading(false);
          return;
        }

        setCityExists(true);
        setCityData(cityDoc.data());

        const q = query(
          collection(db, "venues"),
          where("city", "==", cityName),
          where("status", "==", "active")
        );
        const snap = await getDocs(q);
        setVenues(snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue)));
      } catch (error) {
        console.error("Matrix Sync Error", error);
      } finally {
        setLoading(false);
      }
    }
    fetchMatrix();
  }, [citySlug, cityName]);

  // 15. TECHNICAL SEO: Ghost Page executioner (e.g., kills /bathroom)
  if (cityExists === false) return notFound(); 

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";
  const canonicalUrl = `${baseUrl}/${citySlug}`;

  // GHO: Layout Shift Preventer
  if (loading) return (
    <main className="min-h-screen bg-slate-50/50 pt-24 pb-20">
      <div className="container max-w-7xl mx-auto px-5 animate-pulse">
        <div className="bg-slate-200 h-12 w-3/4 md:w-1/2 rounded-xl mb-4" />
      </div>
    </main>
  );

  return (
    // 1. SEO: Semantic HTML wrapper and precise aria-labels
    <main className="min-h-screen bg-slate-50/50 pb-20" aria-label={`Event Venues in ${cityName}`}>
      
      {/* 2. AEO (Answer Engine Optimization): Schema Injection */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            "url": canonicalUrl,
            "name": cityData?.seoTitle || `Top Verified Venues in ${cityName}`,
            "description": cityData?.aiDescription || `Book 0% commission venues in ${cityName}.`,
            "provider": generateGodLevelSchema("organization" as any)
          })
        }}
      />

      {/* 3. GEO (Generative Engine Optimization): LLM-readable contextual headers */}
      <header className="bg-gradient-to-br from-[#0b1120] to-[#1e293b] pt-24 pb-16 md:py-24 relative overflow-hidden mb-12">
        <div className="container px-5 mx-auto max-w-7xl relative z-10 text-center md:text-left">
          <h1 className="font-display font-black text-4xl md:text-6xl text-white tracking-tight mb-5 leading-tight">
            Discover Verified <br className="hidden md:block" />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-[#0A4D92]">Venues in {cityName}</span>
          </h1>
          <p className="text-slate-400 text-sm md:text-lg max-w-2xl font-medium leading-relaxed mx-auto md:mx-0">
            {cityData?.aiDescription || `Skip the middlemen. Browse exclusive AI-verified banquet halls in ${cityName}.`}
          </p>

          {/* 4. VEO & 5. EEAT: Voice-ready text coupled with Trust Signals */}
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-4 mt-8" {...generateVoiceProps("Verification", "Citiviser AI Verification Status")}>
            <span className="flex items-center gap-2 text-xs font-bold text-slate-300 bg-white/5 border border-white/10 px-4 py-2 rounded-xl backdrop-blur-md">
              <ShieldCheck className="w-4 h-4 text-green-400" /> AI Verified Hosts
            </span>
            <span className="flex items-center gap-2 text-xs font-bold text-slate-300 bg-white/5 border border-white/10 px-4 py-2 rounded-xl backdrop-blur-md">
              <CheckCircle2 className="w-4 h-4 text-blue-400" /> Direct UPI Contracts
            </span>
          </div>
        </div>
      </header>

      {/* 6. Local SEO & 8. ASO: Hyper-local grids wrapped in App-friendly containers */}
      <section className="container px-5 mx-auto max-w-7xl">
        
        {/* 11. CRO: The primary conversion trap for zero-results */}
        {venues.length === 0 ? (
          <div className="w-full py-24 bg-white rounded-[2.5rem] border border-slate-200 flex flex-col items-center justify-center text-center px-6 shadow-xl shadow-slate-200/40">
            <h2 className="text-3xl font-black text-slate-900 tracking-tight mb-4">Demand is high in {cityName}!</h2>
            <Link 
              href="/host" 
              className="px-8 py-4 bg-[#0A4D92] text-white font-black text-base rounded-xl hover:-translate-y-1 shadow-lg transition-all flex items-center justify-center gap-2 mt-4"
            >
              List a Venue in {cityName} <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            
            {/* 12. Programmatic SEO: Algorithmic rendering of local inventory */}
            {venues.map((venue) => (
              <Link 
                href={`/venue/${venue.slug || venue.id}`} 
                key={venue.id}
                // 9. MO: Tailwind mobile-first touch targets
                className="bg-white rounded-[2rem] border border-slate-100 overflow-hidden hover:shadow-2xl transition-all duration-300 flex flex-col group cursor-pointer"
                {...generateVoiceProps("View Venue", `View ${venue.propertyName}`)}
              >
                
                {/* 7. VSO (Visual Search Optimization): Next/Image engine with priorities */}
                <div className="relative h-64 bg-slate-100 overflow-hidden">
                  {venue.coverImage || (venue.images || [])[0] ? (
                    <Image 
                      src={venue.coverImage || (venue.images || [])[0]} 
                      alt={`${venue.propertyName} located in ${cityName}`} 
                      fill 
                      className="object-cover group-hover:scale-105 transition-transform duration-700" 
                      sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                      priority={venues.indexOf(venue) < 3}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-300">
                      <Building2 className="w-10 h-10" />
                    </div>
                  )}
                </div>
                
                <div className="p-6 lg:p-8 flex-1 flex flex-col">
                  <h2 className="font-display font-black text-xl text-slate-900 tracking-tight line-clamp-1 group-hover:text-[#0A4D92] transition-colors">
                    {venue.propertyName}
                  </h2>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-6 flex items-center gap-1.5 mt-2 line-clamp-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-300 shrink-0" /> 
                    {venue.location ? `${venue.location}, ${cityName}` : cityName}
                  </p>
                  
                  {/* 13. CRO (Secondary): Pricing psychology and final action triggers */}
                  <div className="mt-auto pt-6 border-t border-slate-100 flex items-end justify-between">
                    <div>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Direct Contract</p>
                      <p className="font-black text-slate-900 text-2xl tracking-tight">
                        {formatINR(venue.price)}
                      </p>
                    </div>
                    <div className="w-10 h-10 rounded-full bg-slate-50 group-hover:bg-[#0A4D92] flex items-center justify-center transition-colors shrink-0 shadow-sm border border-slate-100">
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

