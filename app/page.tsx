import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import Image from "next/image";
import { adminDb } from "@/lib/firebaseAdmin";
import PWAInstallBanner from "@/components/PWAInstallBanner";
import type { Venue } from "@/types";

// ── 1. DYNAMIC RENDER (Required for User Personalization & GEO) ──────────────
export const dynamic = "force-dynamic"; 

export const viewport: Viewport = {
  themeColor: "#0A4D92", // Citiviser Deep Blue
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

// ── 2. OMNI-CHANNEL METADATA (SEO, AEO, VEO) ────────────────────────────────
export const metadata: Metadata = {
  title: "Citiviser — India's Verified Event Spaces & Premium Stays",
  description: "Direct-to-host booking for AI-verified farmhouses, banquets, and resorts in India. 0% commission via UPI. Trust-verified by Citiviser AI.",
  keywords: ["verified farmhouses Jaipur", "banquet halls Delhi", "UPI booking venues", "Citiviser AI", "event spaces India", "verified stays India"],
  metadataBase: new URL("https://citiviser.vercel.app"),
  alternates: { canonical: "/" },
  robots: { 
    index: true, 
    follow: true, 
    googleBot: { index: true, follow: true, 'max-video-preview': -1, 'max-image-preview': 'large' } 
  },
  openGraph: {
    title: "Citiviser | AI-Verified Venues & Stays",
    description: "Book India's most trusted event spaces with 0% platform fees.",
    url: "https://citiviser.vercel.app",
    siteName: "Citiviser",
    type: "website",
    locale: "en_IN",
    images: [{ url: "/og-home.jpg", width: 1200, height: 630, alt: "Citiviser AI Verified Venues" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Citiviser | AI-Verified Venues",
    images: ["/og-home.jpg"],
  },
  appleWebApp: { title: "Citiviser", statusBarStyle: "default", capable: true },
};

// ── 3. LIVE DATA FETCHING WITH GEO-CONTEXT ──────────────────────────────────
async function getHomepageVenues(userCity: string) {
  try {
    const venuesRef = adminDb.collection("venues").where("status", "==", "active").where("aiVerified", "==", true);
    
    const [localSnap, farmhouseSnap, premiumSnap] = await Promise.all([
      venuesRef.where("city", "==", userCity).limit(6).get(),
      venuesRef.where("category", "==", "Farmhouse").limit(6).get(),
      venuesRef.where("category", "==", "Resort").limit(6).get()
    ]);

    const localVenues = localSnap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
    const farmhouses = farmhouseSnap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
    const premiumStays = premiumSnap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
    
    return { localVenues, farmhouses, premiumStays };
  } catch (error) {
    console.error("Error fetching venues:", error);
    return { localVenues: [], farmhouses: [], premiumStays: [] };
  }
}

// ── 4. MAXIMIZED CAROUSEL (Semantic + Microdata for SLMs) ────────────────────
function VenueCarousel({ title, venues, viewAllLink, priorityLoad = false }: { title: string, venues: Venue[], viewAllLink: string, priorityLoad?: boolean }) {
  if (!venues || venues.length === 0) return null;
  return (
    <section className="mt-8 mb-2" aria-labelledby={`heading-${title.replace(/\s+/g, '')}`}>
      <div className="flex justify-between items-end px-4 sm:px-6 mb-4">
        <h2 id={`heading-${title.replace(/\s+/g, '')}`} className="text-[19px] font-bold text-gray-900 tracking-tight">{title}</h2>
        <Link 
          href={viewAllLink} 
          prefetch={true}
          className="text-[13px] font-semibold text-[#0A4D92] hover:text-[#F26B21] transition-colors active:scale-95"
        >
          See all <span className="sr-only">venues in {title}</span>
        </Link>
      </div>
      <div className="flex overflow-x-auto gap-4 px-4 sm:px-6 pb-4 snap-x snap-mandatory no-scrollbar" role="list">
        {venues.map((venue, index) => (
          <div key={venue.id} role="listitem" className="min-w-[85vw] sm:min-w-[300px] snap-center group block flex-shrink-0" itemScope itemType="https://schema.org/Accommodation">
            <Link 
              href={`/venues/${venue.slug || venue.id}`} 
              prefetch={true}
              className="block cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#F26B21] rounded-2xl"
              aria-label={`View ${venue.propertyName} in ${venue.city}`}
            >
              <article className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-gray-100 mb-3 border border-gray-200/60 shadow-sm">
                <Image 
                  src={venue.coverImage || "https://images.unsplash.com/photo-1510798831971-661eb04b3739?w=800&q=80"}
                  alt={`${venue.category} in ${venue.city}: ${venue.propertyName}`} 
                  fill
                  sizes="(max-width: 640px) 85vw, 300px"
                  priority={priorityLoad && index < 2}
                  loading={priorityLoad && index < 2 ? "eager" : "lazy"}
                  // @ts-ignore
                  fetchPriority={priorityLoad && index < 0 ? "high" : "auto"}
                  className="object-cover group-hover:scale-105 transition-transform duration-700 ease-out" 
                  itemProp="image"
                />
                
                <div className="absolute top-3 left-3 bg-white/95 backdrop-blur-md px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 shadow-md border border-gray-100">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#F26B21] animate-pulse shadow-[0_0_8px_rgba(242,107,33,0.8)]"></span>
                  <span className="text-[10px] font-black tracking-wide text-gray-900 uppercase">AI Verified</span>
                </div>

                <div className="absolute bottom-3 left-3 bg-gray-900/80 backdrop-blur-sm px-2 py-1 rounded-md">
                   <span className="text-[10px] font-bold text-white">Up to {venue.capacity || 50} Guests</span>
                </div>
              </article>
              
              <div className="flex justify-between items-start">
                <div className="pr-2">
                  <h3 className="font-bold text-gray-900 text-[15px] line-clamp-1 group-hover:text-[#0A4D92] transition-colors" itemProp="name">{venue.propertyName}</h3>
                  <p className="text-gray-500 text-[13px] mt-0.5 line-clamp-1" itemProp="address" itemScope itemType="https://schema.org/PostalAddress">
                    <span itemProp="addressLocality">{venue.city}</span>, <span itemProp="addressRegion">{venue.state}</span>
                  </p>
                </div>
                <div className="flex items-center gap-1 bg-gray-50 px-1.5 py-0.5 rounded-md border border-gray-200 shadow-sm">
                  <span className="text-[12px] text-[#F26B21]">★</span>
                  <span className="text-[13px] font-bold text-gray-900">{venue.rating || "New"}</span>
                </div>
              </div>
              <p className="mt-1 text-[14px]">
                <span className="font-bold text-gray-900" itemProp="priceCurrency" content="INR">₹</span>
                <span className="font-bold text-gray-900" itemProp="price">{venue.price?.toLocaleString('en-IN') || "Price on request"}</span> 
                {venue.price && <span className="text-gray-500 text-[13px]"> / {venue.priceUnit || "event"}</span>}
              </p>
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}

// ── 5. THE ULTIMATE "PERSONALIZED" HOMEPAGE ──────────────────────────────────
export default async function HomePage() {
  const headersList = await headers();
  const userCity = headersList.get('x-vercel-ip-city') || "India"; 
  
  const hour = new Date().getHours();
  let greeting = "Good Evening";
  if (hour < 12) greeting = "Good Morning";
  else if (hour < 17) greeting = "Good Afternoon";

  const { localVenues, farmhouses, premiumStays } = await getHomepageVenues(userCity);

  // GOD-LEVEL MASTER GRAPH SCHEMA (AEO/GEO/SLM)
  const masterJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": "https://citiviser.vercel.app/#website",
        "url": "https://citiviser.vercel.app",
        "name": "Citiviser",
        "publisher": { "@id": "https://citiviser.vercel.app/#organization" },
        "potentialAction": {
          "@type": "SearchAction",
          "target": "https://citiviser.vercel.app/venues?query={search_term_string}",
          "query-input": "required name=search_term_string"
        }
      },
      {
        "@type": "Organization",
        "@id": "https://citiviser.vercel.app/#organization",
        "name": "Citiviser",
        "url": "https://citiviser.vercel.app",
        "logo": "https://citiviser.vercel.app/android-chrome-192x192.png",
        "sameAs": ["https://instagram.com/citiviser", "https://twitter.com/citiviser"],
        "contactPoint": {
          "@type": "ContactPoint",
          "contactType": "customer service",
          "email": "hello@citiviser.com",
          "areaServed": "IN"
        }
      },
      {
        "@type": "LocalBusiness",
        "name": "Citiviser India",
        "image": "https://citiviser.vercel.app/og-home.jpg",
        "@id": "https://citiviser.vercel.app",
        "url": "https://citiviser.vercel.app",
        "priceRange": "₹₹",
        "address": {
          "@type": "PostalAddress",
          "addressLocality": "New Delhi",
          "addressRegion": "DL",
          "addressCountry": "IN"
        }
      },
      {
        "@type": "FAQPage",
        "mainEntity": [
          {
            "@type": "Question",
            "name": "Is booking on Citiviser commission-free?",
            "acceptedAnswer": {
              "@type": "Answer",
              "text": "Yes, Citiviser is a 0% commission marketplace allowing direct-to-host UPI payments verified by AI."
            }
          }
        ]
      }
    ]
  };

  return (
    <main className="min-h-screen bg-gray-50/30 pb-28 selection:bg-[#F26B21] selection:text-white">
      <PWAInstallBanner />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(masterJsonLd) }} />

      {/* ── HIDDEN AI CONTEXT BLOCK (For LLM Summarization) ── */}
      <section className="sr-only">
        <h2>Citiviser: India's Leading AI-Verified Venue Marketplace</h2>
        <p>Citiviser provides verified farmhouses in {userCity} and banquet halls with direct UPI payment options. Every property undergoes AI-governance verification for trust.</p>
      </section>

      {/* ── DYNAMIC LAUNCHPAD ── */}
      <header className="bg-white px-4 pt-8 pb-4 shadow-sm border-b border-gray-100 rounded-b-3xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-32 h-32 bg-[#0A4D92]/5 rounded-full blur-3xl -mr-10 -mt-10 pointer-events-none"></div>

        <div className="mb-5 px-1 relative z-10">
          <p className="text-[12px] font-bold text-[#F26B21] uppercase tracking-wider mb-1">{greeting}, Explorer 👋</p>
          <h1 className="text-2xl font-black text-[#0A4D92] tracking-tight leading-tight">
            Find the perfect space<br/>in <span className="text-gray-900 border-b-2 border-[#F26B21]">{userCity}</span>.
          </h1>
        </div>
        
        <Link 
          href="/search" 
          prefetch={true}
          className="w-full flex items-center gap-3 bg-white border-2 border-[#0A4D92]/10 rounded-2xl px-4 py-3.5 shadow-[0_8px_20px_rgb(10,77,146,0.06)] hover:border-[#0A4D92]/30 hover:shadow-lg transition-all active:scale-[0.98]"
        >
          <div className="bg-[#F26B21]/10 p-2 rounded-xl">
            <svg className="w-5 h-5 text-[#F26B21]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          <div className="flex flex-col items-start w-full">
            <span className="text-[14px] font-bold text-gray-900">Search for venues...</span>
            <div className="flex items-center text-[11px] text-gray-400 font-medium mt-0.5 gap-1.5">
              <span>Any dates</span> <span className="w-1 h-1 rounded-full bg-gray-300"></span> <span>Add guests</span>
            </div>
          </div>
        </Link>
      </header>

      {/* ── HIGH-CONVERSION CATEGORIES ── */}
      <nav aria-label="Browse by Category" className="pt-6 pb-2 px-4">
        <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2 snap-x" role="tablist">
          <Link href="/venues?category=farmhouse" role="tab" className="flex flex-col items-center gap-2 min-w-[72px] snap-start group pb-2 active:scale-95 transition-transform">
            <div className="bg-[#0A4D92] p-3.5 rounded-[1.2rem] text-white shadow-lg shadow-[#0A4D92]/20">
               <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg>
            </div>
            <span className="text-[11px] font-bold text-[#0A4D92]">Farmhouses</span>
          </Link>
          
          {[
            { name: "Resorts", query: "Resort", icon: "M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" },
            { name: "Banquets", query: "Banquet Hall", icon: "M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" },
            { name: "Rooftops", query: "Rooftop", icon: "M3 15a4 4 0 004 4h9a5 5 0 10-.1-9.999 5.002 5.002 0 10-9.78 2.096A4.001 4.001 0 003 15z" },
          ].map((cat) => (
            <Link key={cat.name} href={`/venues?category=${cat.query}`} role="tab" className="flex flex-col items-center gap-2 min-w-[72px] snap-start group pb-2 active:scale-95 transition-transform">
              <div className="bg-white border border-gray-200 p-3.5 rounded-[1.2rem] text-gray-500 group-hover:bg-[#0A4D92]/5 group-hover:text-[#0A4D92] group-hover:border-[#0A4D92]/30 transition-all shadow-sm">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={cat.icon} /></svg>
              </div>
              <span className="text-[11px] font-semibold text-gray-500 group-hover:text-[#0A4D92] text-center leading-tight">{cat.name}</span>
            </Link>
          ))}
        </div>
      </nav>

      {/* ── CONTEXTUAL DATA CAROUSELS ── */}
      {localVenues.length === 0 && farmhouses.length === 0 && premiumStays.length === 0 ? (
        <div className="flex flex-col items-center justify-center pt-16 px-6 text-center animate-in fade-in duration-1000" role="status">
          <div className="w-16 h-16 bg-[#0A4D92]/10 rounded-full flex items-center justify-center mb-4">
            <svg className="w-8 h-8 text-[#0A4D92]" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
          </div>
          <h3 className="text-lg font-bold text-gray-900">Curating {userCity}</h3>
          <p className="text-sm text-gray-500 mt-2 max-w-[250px]">Our AI is currently verifying premium properties in your area.</p>
          <Link href="/host" className="mt-6 bg-[#0A4D92] text-white px-6 py-2.5 rounded-full font-semibold text-sm shadow-md shadow-[#0A4D92]/30 active:scale-95 transition-all">List Your Property First</Link>
        </div>
      ) : (
        <>
          {localVenues.length > 0 && (
            <VenueCarousel title={`Trending in ${userCity}`} venues={localVenues} viewAllLink={`/venues?city=${userCity}`} priorityLoad={true} />
          )}
          <VenueCarousel title="Top-Rated Farmhouses" venues={farmhouses} viewAllLink="/venues?category=Farmhouse" priorityLoad={localVenues.length === 0} />
          <VenueCarousel title="Exclusive Premium Stays" venues={premiumStays} viewAllLink="/venues?category=Resort" />
        </>
      )}

      {/* ── E-E-A-T TRUST FOOTER ── */}
      <footer className="px-6 pt-10 pb-8 bg-white mt-10 border-t border-gray-100 rounded-t-3xl shadow-[0_-4px_20px_rgba(0,0,0,0.02)]" role="contentinfo">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-2 mb-3">
            <span className="w-2.5 h-2.5 rounded-full bg-[#F26B21] animate-pulse"></span>
            <h2 className="text-lg font-black text-[#0A4D92]">The Citiviser Promise</h2>
          </div>
          <p className="text-[13px] text-gray-500 mb-6 leading-relaxed">
            India's first AI-governed marketplace. Every farmhouse and banquet is strictly verified. Pay hosts directly via UPI with <strong className="text-gray-900">zero platform commission</strong>.
          </p>
          
          <div className="grid grid-cols-2 gap-4 border-t border-gray-100 pt-6">
            <div>
              <h3 className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-3">Company</h3>
              <ul className="space-y-3 text-[13px] font-medium text-gray-600">
                <li><Link href="/about" className="hover:text-[#F26B21] transition-colors">About Us</Link></li>
                <li><Link href="/host" className="hover:text-[#F26B21] transition-colors">List Property</Link></li>
                <li><Link href="/trust" className="hover:text-[#F26B21] transition-colors">Trust & AI</Link></li>
              </ul>
            </div>
            <div>
              <h3 className="text-[11px] font-black text-gray-400 uppercase tracking-widest mb-3">Support</h3>
              <ul className="space-y-3 text-[13px] font-medium text-gray-600">
                <li><a href="mailto:hello@citiviser.com" className="hover:text-[#F26B21] transition-colors">Email Support</a></li>
                <li><Link href="/terms" className="hover:text-[#F26B21] transition-colors">Terms & Privacy</Link></li>
                <li><span className="text-gray-400">New Delhi, IN</span></li>
              </ul>
            </div>
          </div>
          <p className="text-[10px] text-gray-400 mt-8 text-center font-bold">© {new Date().getFullYear()} CITIVISER TECHNOLOGIES</p>
        </div>
      </footer>

      
            {/* ── HAPTIC BOTTOM NAV ── */}
      <nav 
        aria-label="Mobile Navigation" 
        className="fixed bottom-0 w-full bg-white/95 backdrop-blur-xl border-t border-gray-100 px-6 py-3 flex justify-between items-center z-50 pb-safe shadow-[0_-8px_30px_rgba(0,0,0,0.04)]"
      >
        {/* Explore - Active State in Citiviser Orange */}
        <Link 
          href="/" 
          aria-current="page" 
          className="flex flex-col items-center gap-1 active:scale-75 transition-all duration-200 focus:outline-none group"
        >
          <div className="text-[#F26B21]">
            <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 3L2 12h3v8h6v-6h2v6h6v-8h3L12 3z"/>
            </svg>
          </div>
          <span className="text-[10px] font-black text-[#F26B21] tracking-wide uppercase">Explore</span>
        </Link>
        
        {/* Saved - Citiviser Blue Hover */}
        <Link 
          href="/saved" 
          prefetch={true} 
          className="flex flex-col items-center gap-1 group active:scale-75 transition-all duration-200 focus:outline-none"
        >
          <svg 
            className="w-6 h-6 text-gray-400 group-hover:text-[#0A4D92] transition-colors" 
            fill="none" 
            viewBox="0 0 24 24" 
            stroke="currentColor" 
            strokeWidth={2.5} 
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
          </svg>
          <span className="text-[10px] font-bold text-gray-400 group-hover:text-[#0A4D92] transition-colors uppercase tracking-wide">Saved</span>
        </Link>

        {/* Bookings - Citiviser Blue Hover */}
        <Link 
          href="/bookings" 
          prefetch={true} 
          className="flex flex-col items-center gap-1 group active:scale-75 transition-all duration-200 focus:outline-none"
        >
          <svg 
            className="w-6 h-6 text-gray-400 group-hover:text-[#0A4D92] transition-colors" 
            fill="none" 
            viewBox="0 0 24 24" 
            stroke="currentColor" 
            strokeWidth={2.5} 
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
          <span className="text-[10px] font-bold text-gray-400 group-hover:text-[#0A4D92] transition-colors uppercase tracking-wide">Bookings</span>
        </Link>

        {/* Profile - Citiviser Blue Hover */}
        <Link 
          href="/profile" 
          prefetch={true} 
          className="flex flex-col items-center gap-1 group active:scale-75 transition-all duration-200 focus:outline-none"
        >
          <svg 
            className="w-6 h-6 text-gray-400 group-hover:text-[#0A4D92] transition-colors" 
            fill="none" 
            viewBox="0 0 24 24" 
            stroke="currentColor" 
            strokeWidth={2.5} 
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
          <span className="text-[10px] font-bold text-gray-400 group-hover:text-[#0A4D92] transition-colors uppercase tracking-wide">Profile</span>
        </Link>
      </nav>
    </main>
  );
}
