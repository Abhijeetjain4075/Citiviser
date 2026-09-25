/**
 * app/[city]/page.tsx — Citiviser Omni-Matrix City Hub (pSEO Edition)
 * ARCHITECTURE: Programmatic SEO (pSEO), Server-Side Rendering, Strict 404 Validation.
 * PROTECTIONS: Anti-Spam Gatekeeper, ItemList Schema, Admin SDK.
 */

import { cache }    from "react";
import { getBaseUrl } from "@/lib/site";
import Image        from "next/image";
import Link         from "next/link";
import { notFound } from "next/navigation";
import { listVenues } from "@/db/repo/venues";
import type { Venue } from "@/types";
import { formatINR }  from "@/lib/utils";
import { MapPin, Star, ShieldCheck, Building2, ArrowRight, CheckCircle2, TrendingUp, HelpCircle } from "lucide-react";

// 🌟 FULL RANK ENGINE INTEGRATION
import { 
  generateVoiceProps, 
  generateGodLevelSchema, 
  generateRankMetadata,
  getSpiderwebLinks,
  TARGET_CITIES,
  VENUE_CATEGORIES_SEO
} from "@/lib/rankEngine";
import { INDIAN_CITIES } from "@/lib/utils";
import citiesJson from "@/public/cities.json";

// Force Next.js to evaluate this page dynamically on every request
export const dynamic = "force-dynamic";
// ── UTILITIES ─────────────────────────────────────────────────────────────────
function formatCityName(slug: string) {
  return decodeURIComponent(slug)
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

// Allowlist: cities.json slugs + launch + Tier-2/3 lists. Anything else is
// not a city — true 404 instead of an unbounded Coming-Soon URL space
// (verified live: /pricing, /statuses.txt etc. all rendered 200).
const KNOWN_CITY_SLUGS = new Set<string>([
  ...(citiesJson as { slug: string }[]).map((c) => c.slug),
  ...TARGET_CITIES.map(slugify),
  ...INDIAN_CITIES.map(slugify),
]);

function isKnownCitySlug(slug: string): boolean {
  return KNOWN_CITY_SLUGS.has(slugify(decodeURIComponent(slug)));
}

// ── SECURE DATA FETCHING (Memoized Edge Resolution) ───────────────────────────
const getCityVenues = cache(async (cityName: string): Promise<Venue[]> => {
  try {
    const rows = await listVenues({ city: cityName, status: "published", limit: 100 });
    return rows.map((v: any) => ({ ...v, id: v.id, status: v.status as Venue["status"] } as unknown as Venue));
  } catch (error: any) {
    console.error(`[City Hub] Server Fetch Error for ${cityName}:`, error);
    return [];
  }
});

// ── ANTI-THIN-CONTENT ENGINE (Forces Google to Index Empty Cities) ────────────
function generateCityFAQs(cityName: string) {
  return [
    {
      question: `How do I book a verified event venue in ${cityName} without brokers?`,
      answer: `Citiviser connects you directly with property owners in ${cityName}. You can browse verified photos, check real capacities, and bypass third-party brokers entirely, ensuring zero hidden commission fees.`
    },
    {
      question: `What is the standard advance payment required for venues in ${cityName}?`,
      answer: `Most premium banquet halls and farmhouses in ${cityName} require a standard 20% advance to lock in your dates. On Citiviser, this is paid directly to the owner's secure UPI ID, with the balance settled at the venue.`
    },
    {
      question: `Are the pricing and photos for ${cityName} venues verified?`,
      answer: `Not by default. Listings are marked verified only after a real check. Treat current prices as host-stated until then.`
    }
  ];
}
// ── 1. SEO & METADATA ENGINE ──────────────────────────────────────────────────
export async function generateMetadata({ params }: { params: Promise<{ city: string }> }) {
  const { city } = await params;
  // NOTE: never notFound() here — a metadata-phase notFound renders the
  // not-found UI with status 200 (verified live). Unknown slugs get a
  // noindex fallback; the page-level notFound() below yields the true 404.
  if (!isKnownCitySlug(city)) {
    return { title: "Page Not Found | Citiviser", robots: { index: false, follow: false } };
  }
  const cityName = formatCityName(city);

  // FIX (found during rankEngine deep-audit): this previously always
  // indexed every target-city page regardless of real inventory, with a
  // title/description promising "Top Verified Venues" and "Browse exclusive
  // AI-verified event venues" even when zero venues actually exist for that
  // city. With ~30 of 31 target cities currently empty, that's ~30 indexable
  // pages making a promise the page doesn't keep — the core pattern search
  // engines' thin-content policies target. getCityVenues is already wrapped
  // in React's cache(), so this costs no extra Firestore read: the page
  // component's own call below reuses the same deduplicated result.
  const venues = await getCityVenues(cityName);
  const hasInventory = venues.length > 0;

  return generateRankMetadata({
    title: hasInventory
      ? `Top Verified Venues & Banquet Halls in ${cityName} | Citiviser`
      : `Venues in ${cityName} (Coming Soon) | Citiviser`,
    description: hasInventory
      ? `Browse exclusive, AI-verified event venues and banquet halls in ${cityName}. Direct owner bookings. Zero commission. Secure UPI advance.`
      : `Citiviser is onboarding verified venue hosts in ${cityName}. Check back soon, or list your property to be first.`,
    urlPath: `/${city}`,
    type: "website",
    city: cityName,
    keywords: [`venues in ${cityName}`, `banquet halls in ${cityName}`, `wedding venues ${cityName}`, "zero commission venue"],
    noIndex: !hasInventory,
  });
}

// ── MAIN OMNI-MATRIX COMPONENT ────────────────────────────────────────────────
export default async function CityHubPage({ params }: { params: Promise<{ city: string }> }) {
  const { city: citySlug } = await params;
  if (!isKnownCitySlug(citySlug)) notFound();
  const cityName = formatCityName(citySlug);
  
  const venues = await getCityVenues(cityName);
  
  // 🌟 THE STRICT VALIDATION GATEKEEPER 🌟
  // Check if the requested URL matches a verified Target City
  const isTargetCity = TARGET_CITIES.some(c => c.toLowerCase() === cityName.toLowerCase());
  
  // SECURE SHIELD: If there are NO venues AND it is NOT in your Target Cities array...
  // Instant 404. Google drops it immediately.
  if (venues.length === 0 && !isTargetCity) {
    notFound(); 
  }

  const faqs = generateCityFAQs(cityName);
  const baseUrl = getBaseUrl();

  const itemListSchema = generateGodLevelSchema({
    type: "ItemList",
    title: `Verified Venues in ${cityName}`,
    urlPath: `/${citySlug}`,
    items: venues.slice(0, 15).map(v => ({
      name: v.propertyName,
      url: `${baseUrl}/venues/${v.slug || v.id}`,
      image: v.coverImage || (v.images && v.images[0]) || `${baseUrl}/logo.png`,
    }))
  });

  const faqSchema = generateGodLevelSchema({
    type: "FAQ",
    title: `FAQs about Venues in ${cityName}`,
    urlPath: `/${citySlug}`,
    faqs: faqs
  });
  return (
    <main className="min-h-screen bg-slate-50/50 pb-20" aria-label={`Event Venues in ${cityName}`}>
      
      {/* 🌟 INVISIBLE KNOWLEDGE GRAPH INJECTIONS */}
      {venues.length > 0 && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListSchema) }} />
      )}
      {/* FIX (found during rankEngine deep-audit): FAQPage schema previously
          fired unconditionally, even for target cities with zero real venues.
          With only a handful of real listings across 31 target cities today,
          this meant up to ~30 near-identical FAQ schema blocks (same 2
          questions, city name swapped) shipping on pages with no real
          inventory behind them — the exact pattern of thin/templated content
          at scale that search engines' spam policies are designed to catch.
          The page's honest "coming soon" empty state is fine as human-facing
          UX; the machine-readable FAQ schema claiming city-specific answers
          it doesn't actually have data for is now gated the same way the
          ItemList already was. */}
      {venues.length > 0 && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />
      )}

      <header className="bg-slate-900 pt-24 pb-16 md:py-24 relative overflow-hidden mb-12">
        <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-800 to-blue-900 opacity-90" />
        <div className="container px-5 mx-auto max-w-7xl relative z-10 text-center md:text-left">
          <h1 className="font-bold text-4xl md:text-6xl text-white tracking-tight mb-5 leading-tight">
            {venues.length > 0 ? <>Discover Verified <br className="hidden md:block" /></> : <>Venues Coming Soon <br className="hidden md:block" /></>}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-blue-200">in {cityName}</span>
          </h1>
          <p className="text-slate-300 text-sm md:text-lg max-w-2xl font-medium leading-relaxed mx-auto md:mx-0">
            {venues.length > 0
              ? <>Skip the middlemen. Browse banquet halls, resorts, and event spaces in {cityName}. Listings are not marked verified until we have actually checked them.</>
              : <>We are onboarding verified hosts in {cityName}. Check back soon, or list your property to be first.</>}
          </p>

          <div className="flex flex-wrap items-center justify-center md:justify-start gap-4 mt-8" {...generateVoiceProps("Verification", "Citiviser AI Verification Status")}>
            <span className="flex items-center gap-2 text-xs font-bold text-slate-100 bg-blue-900/40 border border-blue-400/30 px-4 py-2 rounded-xl backdrop-blur-md shadow-sm">
              <ShieldCheck className="w-4 h-4 text-green-400" /> {venues.length > 0 ? "Hosts Under Verification" : "Hosts Coming Soon"}
            </span>
            <span className="flex items-center gap-2 text-xs font-bold text-slate-100 bg-blue-900/40 border border-blue-400/30 px-4 py-2 rounded-xl backdrop-blur-md shadow-sm">
              <CheckCircle2 className="w-4 h-4 text-blue-300" /> Direct UPI Contracts
            </span>
          </div>
        </div>
      </header>

      <section className="container px-5 mx-auto max-w-7xl">
        
        {/* 11. CRO & pSEO: The Conversion Trap for valid empty cities */}
        {venues.length === 0 ? (
          <div className="w-full py-20 bg-white rounded-3xl border border-slate-200 flex flex-col items-center justify-center text-center px-6 shadow-sm mb-16">
            <div className="w-20 h-20 bg-slate-100 rounded-full flex items-center justify-center mb-6">
              <TrendingUp className="w-10 h-10 text-blue-600" aria-hidden="true" />
            </div>
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight mb-3">Demand is rising in {cityName}</h2>
            <p className="text-base text-slate-600 mb-8 max-w-md leading-relaxed">
              We haven&apos;t onboarded AI-verified hosts in {cityName} just yet. Capture the entire market by being the very first verified venue.
            </p>
            <Link 
              href="/host" 
              className="px-8 py-4 bg-slate-900 text-white font-bold text-sm rounded-xl hover:-translate-y-1 hover:bg-slate-800 shadow-md transition-all flex items-center justify-center gap-2"
            >
              List a Venue in {cityName} <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 mb-16">
            {venues.map((venue: any) => (
              <Link 
                href={`/venues/${venue.slug || venue.id}`} 
                key={venue.id}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden hover:border-blue-300 hover:shadow-lg transition-all duration-300 flex flex-col group cursor-pointer"
                {...generateVoiceProps("View Venue", `View ${venue.propertyName}`)}
              >
                <div className="relative h-64 bg-slate-100 overflow-hidden">
                  {venue.coverImage || (venue.images && venue.images[0]) ? (
                    <Image 
                      src={venue.coverImage || (venue.images && venue.images[0]) || ""} 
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
                      <span className="bg-slate-900/90 backdrop-blur-md text-white text-[10px] font-bold uppercase tracking-widest px-3 py-1.5 rounded-lg shadow-sm flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-green-400" /> AI Verified
                      </span>
                    </div>
                  )}
                </div>
                
                <div className="p-6 flex-1 flex flex-col">
                  <div className="flex justify-between items-start mb-2 gap-4">
                    <h2 className="font-bold text-lg text-slate-900 tracking-tight line-clamp-1 group-hover:text-blue-600 transition-colors">
                      {venue.propertyName}
                    </h2>
                    {venue.rating ? (
                      <span className="flex items-center gap-1 text-sm font-bold text-slate-700 bg-amber-50 border border-amber-100 px-2 py-1 rounded-md shrink-0">
                        <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" /> {venue.rating}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-6 flex items-center gap-1.5 mt-2 line-clamp-1">
                    <MapPin className="w-3.5 h-3.5 shrink-0" /> 
                    {venue.location ? `${venue.location}, ${cityName}` : cityName}
                  </p>
                  
                  <div className="mt-auto pt-5 border-t border-slate-100 flex items-end justify-between">
                    <div>
                      <p className="text-[10px] font-bold text-blue-600 uppercase tracking-widest mb-1">Zero Commission</p>
                      <p className="font-bold text-slate-900 text-xl tracking-tight">
                        {formatINR(venue.price)} <span className="text-xs font-semibold text-slate-500 ml-0.5">/{venue.priceUnit || 'day'}</span>
                      </p>
                    </div>
                    <div className="w-10 h-10 rounded-full bg-slate-50 group-hover:bg-blue-600 flex items-center justify-center transition-colors shrink-0 border border-slate-200 group-hover:border-blue-600">
                      <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-white transition-colors" />
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}

        {/* 🌟 pSEO TEXT TRAP: Rich Entity Data for Google */}
        <div className="max-w-4xl mx-auto py-12 border-t border-slate-200" aria-labelledby="faq-heading">
          <div className="flex items-center justify-center gap-3 mb-8">
            <HelpCircle className="w-6 h-6 text-blue-600" />
            <h2 id="faq-heading" className="text-2xl font-bold text-slate-900 tracking-tight text-center">
              Event Planning in {cityName}
            </h2>
          </div>
          <dl className="space-y-6">
            {faqs.map((faq, index) => (
              <div key={index} className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
                <dt className="text-base font-bold text-slate-900 mb-2">{faq.question}</dt>
                <dd className="text-sm text-slate-600 leading-relaxed">{faq.answer}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* 🌟 SPIDERWEB SEO DIRECTORY */}
        <nav className="mt-12 pt-12 border-t border-slate-200" aria-labelledby="topic-links-heading">
          <h2 id="topic-links-heading" className="text-xl font-bold text-slate-900 mb-6 tracking-tight text-center md:text-left">
            Explore Venues in Other Cities
          </h2>
          <div className="flex flex-wrap justify-center md:justify-start gap-3">
            {TARGET_CITIES.filter(c => c.toLowerCase() !== cityName.toLowerCase()).slice(0, 10).map(c => {
              const links = getSpiderwebLinks(c, VENUE_CATEGORIES_SEO[0]);
              return (
                <Link
                  key={c}
                  href={links[0].href}
                  className="text-sm font-semibold text-slate-700 bg-white border border-slate-200 px-5 py-2.5 rounded-full hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 transition-all shadow-sm"
                  {...generateVoiceProps("Explore", `venues in ${c}`)}
                >
                  Venues in {c}
                </Link>
              );
            })}
          </div>
        </nav>

      </section>
    </main>
  );
      }
                      