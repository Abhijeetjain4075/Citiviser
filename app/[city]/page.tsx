/**
 * CITIVISER | OMNI-MATRIX CITY HUB (SERVER-SIDE RENDERED EDITION)
 * ─────────────────────────────────────────────────────────────────────────────
 * FIX: Removed "use client". Converted to pure Server Component for instant TTFB.
 * STRICT SEQUENCE EXECUTION ENFORCED (TOP TO BOTTOM):
 * 1. SEO -> 2. AEO -> 3. GEO -> 4. VEO -> 5. EEAT -> 6. Local SEO -> 
 * 7. VSO -> 8. ASO -> 9. MO -> 10. SSO -> 11. CRO -> 12. Programmatic SEO -> 
 * 13. CRO -> 14. GHO -> 15. TECHNICAL SEO
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { Venue } from "@/types";
import { formatINR } from "@/lib/utils";
import Image from "next/image";
import Link from "next/link";
import { MapPin, Star, ShieldCheck, ChevronRight, Building2, ArrowRight, CheckCircle2, TrendingUp } from "lucide-react";
import { generateVoiceProps, generateGodLevelSchema } from "@/lib/rankEngine";

// Helper: URL decoding ("new-delhi" -> "New Delhi")
function formatCityName(slug: string) {
  return decodeURIComponent(slug)
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

// 1. SEO & 15. TECHNICAL SEO: Dynamic Server-Side Metadata Generation
export async function generateMetadata({ params }: { params: Promise<{ city: string }> }) {
  const { city } = await params;
  const cityName = formatCityName(city);
  return {
    title: `Top Verified Venues & Banquet Halls in ${cityName} | Citiviser`,
    description: `Book 0% commission venues in ${cityName}. Direct UPI payments to hosts.`,
    alternates: {
      canonical: `${process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app"}/${city}`,
    },
  };
}

// 14. GHO (Green Hosting Optimization): Asynchronous Server Fetching
// By making the component "async", we fetch data ON THE SERVER, sending pure HTML to the client instantly.
export default async function CityHubPage({ params }: { params: Promise<{ city: string }> }) {
  const { city: citySlug } = await params;
  const cityName = formatCityName(citySlug);
  
  // Fetch venues directly on the server (Zero client-side loading spinners)
  let venues: Venue[] = [];
  try {
    const q = query(
      collection(db, "venues"),
      where("city", "==", cityName),
      where("status", "==", "active")
    );
    const snap = await getDocs(q);
    venues = snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
  } catch (error) {
    console.error("Server Fetch Error:", error);
  }

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";
  const canonicalUrl = `${baseUrl}/${citySlug}`;

  return (
    // 1. SEO: Semantic HTML wrapper with strict ARIA labels
    <main className="min-h-screen bg-slate-50/50 pb-20" aria-label={`Event Venues in ${cityName}`}>
      
      {/* 2. AEO: Schema Injection rendered directly into the source code */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            "url": canonicalUrl,
            "name": `Top Verified Venues in ${cityName}`,
            "description": `Book 0% commission venues in ${cityName}. Direct UPI payments to hosts.`,
            "provider": generateGodLevelSchema("organization" as any)
          })
        }}
      />

      {/* 3. GEO: Contextual headers readable by LLMs */}
      <header className="bg-gradient-to-br from-[#0b1120] to-[#1e293b] pt-24 pb-16 md:py-24 relative overflow-hidden mb-12">
        <div className="container px-5 mx-auto max-w-7xl relative z-10 text-center md:text-left">
          <h1 className="font-display font-black text-4xl md:text-6xl text-white tracking-tight mb-5 leading-tight">
            Discover Verified <br className="hidden md:block" />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-[#0A4D92]">Venues in {cityName}</span>
          </h1>
          <p className="text-slate-400 text-sm md:text-lg max-w-2xl font-medium leading-relaxed mx-auto md:mx-0">
            Skip the middlemen. Browse exclusive AI-verified banquet halls in {cityName}.
          </p>

          {/* 4. VEO & 5. EEAT: Voice targets and Trust Markers */}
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

      {/* 6. Local SEO & 8. ASO: Content grid */}
      <section className="container px-5 mx-auto max-w-7xl">
        
        {/* 11. CRO: The primary conversion trap for ghost pages */}
        {venues.length === 0 ? (
          <div className="w-full py-24 bg-white rounded-[2.5rem] border border-slate-200 flex flex-col items-center justify-center text-center px-6 shadow-xl shadow-slate-200/40">
            <div className="w-24 h-24 bg-blue-50 rounded-full flex items-center justify-center mb-6 shadow-inner">
              <TrendingUp className="w-10 h-10 text-[#0A4D92]" />
            </div>
            <h2 className="text-3xl font-black text-slate-900 tracking-tight mb-4">Demand is high in {cityName}!</h2>
            <p className="text-base font-medium text-slate-500 mb-8 max-w-lg leading-relaxed">
              We haven't onboarded AI-verified hosts in {cityName} yet. Capture the market by being the first verified venue.
            </p>
            <Link 
              href="/host" 
              className="px-8 py-4 bg-[#0A4D92] text-white font-black text-base rounded-xl hover:-translate-y-1 shadow-lg transition-all flex items-center justify-center gap-2"
            >
              List a Venue in {cityName} <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            
            {/* 12. Programmatic SEO: Server-side generated mapped elements */}
            {venues.map((venue) => (
              <Link 
                href={`/venue/${venue.slug || venue.id}`} 
                key={venue.id}
                // 9. MO & 10. SSO: Mobile touch targets
                className="bg-white rounded-[2rem] border border-slate-100 overflow-hidden hover:shadow-2xl transition-all duration-300 flex flex-col group cursor-pointer"
                {...generateVoiceProps("View Venue", `View ${venue.propertyName}`)}
              >
                
                {/* 7. VSO: Visual mapping */}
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
                  {venue.aiVerified && (
                    <div className="absolute top-4 left-4 z-10">
                      <span className="bg-[#0A4D92]/90 backdrop-blur-md text-white text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-lg shadow-lg flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5" /> AI Verified
                      </span>
                    </div>
                  )}
                </div>
                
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
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-6 flex items-center gap-1.5 mt-2 line-clamp-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-300 shrink-0" /> 
                    {venue.location ? `${venue.location}, ${cityName}` : cityName}
                  </p>
                  
                  {/* 13. CRO: Pricing components */}
                  <div className="mt-auto pt-6 border-t border-slate-100 flex items-end justify-between">
                    <div>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Direct Contract</p>
                      <p className="font-black text-slate-900 text-2xl tracking-tight">
                        {formatINR(venue.price)} <span className="text-xs font-bold text-slate-400 ml-0.5">/{venue.priceUnit || 'day'}</span>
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
        
