/**
 * CITIVISER | OFFICIAL ANNOUNCEMENTS & NEWSROOM
 * ─────────────────────────────────────────────────────────────────────────────
 * ARCHITECTURE & BRANDING:
 * - Editorial Grid: Featured Hero Article + Historic Grid (Airbnb-style).
 * - Brand Identity: "Citiviser Clothes" (Deep Blue, ShieldCheck, Corporate UI).
 * - Social Share: Zero-JS native sharing capability returned to all cards.
 * - Build Fix: Bypasses strict TypeScript schema limits with native JSON-LD.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import type { Metadata } from "next";
import { getBaseUrl } from "@/lib/site";
import Link from "next/link";
import Image from "next/image";
import { listPublishedBlogs } from "@/db/repo/blogs";
import { generateRankMetadata, serializeJsonLd } from "@/lib/rankEngine";
import { Share2, ArrowRight, ShieldCheck, Building2, ArrowUpRight } from "lucide-react";

// ── 1. TECHNICAL SEO & EDGE CACHING ──────────────────────────────────────────
// ISR: announcements change only when an admin publishes one, and that action
// calls revalidatePath. One render per 5 minutes serves every reader in
// between instead of one database render per reader.
//
// A database read is NOT required at build time: if it fails, the page renders
// its empty state and the next request after the window re-renders.
export const revalidate = 300;
const BASE_URL = getBaseUrl();
const FALLBACK_IMAGE = "https://images.unsplash.com/photo-1497366216548-37526070297c?q=80&w=1200&auto=format&fit=crop";

// ── 2. METADATA: PROGRAMMATIC SEO ────────────────────────────────────────────
export async function generateMetadata(): Promise<Metadata> {
  // Thin-page guard: an empty newsroom must not be indexed (same pattern as
  // city hubs). Re-indexes automatically once the first update publishes.
  try {
    const rows = await listPublishedBlogs({ limit: 1 });
    if (rows.length === 0) {
      return { title: "Official Announcements & Newsroom", robots: { index: false, follow: false } };
    }
  } catch { /* fail open to indexed on DB errors */ }
  return generateRankMetadata({
    title: "Official Announcements & Newsroom",
    description: "Read the latest official announcements, platform updates, and compliance directives directly from the Citiviser authority team.",
    urlPath: "/announcements",
    type: "website",
    keywords: ["Citiviser announcements", "venue compliance India", "hospitality platform updates", "official news", "event planning updates"],
    imagePath: "/og-home.jpg",
    authorName: "Citiviser Authority Board"
  });
}

// ── 3. DATA ENGINE: BULLETPROOF DATE PARSING ─────────────────────────────────
function getIsoDate(dateField: unknown): string {
  if (!dateField) return new Date().toISOString();
  const d = dateField instanceof Date ? dateField : new Date(String(dateField));
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function getDisplayDate(isoString: string): string {
  return new Date(isoString).toLocaleDateString("en-IN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Asia/Kolkata"
  });
}

async function getAnnouncements() {
  // The blog_category enum doesn't include "Official Announcement", so
  // we pull all published blogs and filter to those with the
  // "Platform Updates" category (the canonical home for official news)
  // or with title/subtitle containing "Announcement".
  //
  // The page is prerendered at build and then cached. A database that is
  // unreachable at build time must not fail the whole deploy: it renders the
  // empty state, and the next request after the revalidation window retries.
  let rows: Awaited<ReturnType<typeof listPublishedBlogs>>;
  try {
    rows = await listPublishedBlogs({ limit: 50 });
  } catch (error) {
    console.error("[announcements] read failed; rendering empty state.", error);
    return [];
  }
  return rows.filter((b) =>
    b.category === "Platform Updates" ||
    /announcement/i.test(b.title ?? "") ||
    /announcement/i.test(b.subtitle ?? "")
  );
}

export default async function AnnouncementsPage() {
  const announcements = await getAnnouncements();
  
  // Split data into "Featured" (Newest) and "Grid" (Older)
  const featuredPost = announcements.length > 0 ? announcements[0] : null;
  const gridPosts = announcements.length > 1 ? announcements.slice(1) : [];

  // ── 4. KNOWLEDGE GRAPH: RAW JSON-LD ──────────────────────────────────────
  // SCHEMA STRATEGY (de-duplicated): only the page-unique CollectionPage
  // entity is emitted here — the Organization entity comes from the root
  // layout exactly once per page.
  const collectionSchema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "name": "Citiviser Announcements",
    "description": announcements.length ? "Published updates and announcements from Citiviser." : "No Citiviser announcements are currently published.",
    "url": `${BASE_URL}/announcements`,
    "mainEntity": {
      "@type": "ItemList",
      "itemListElement": announcements.map((ann, index) => ({
        "@type": "ListItem",
        "position": index + 1,
        "name": ann.title,
        "url": `${BASE_URL}/blog/${ann.slug}`
      }))
    }
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(collectionSchema) }} />
      
      {/* ── 5. UI/UX: CITIVISER CORPORATE THEME + EDITORIAL GRID ── */}
      <main className="min-h-screen bg-[#f8fafc] pb-32" itemScope itemType="https://schema.org/CollectionPage">
        
        {/* CORPORATE HERO SECTION */}
        <header className="bg-slate-900 border-b border-slate-800 pt-24 pb-20 px-6 md:px-12 relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-full opacity-10 pointer-events-none" style={{ backgroundImage: "radial-gradient(circle at center, rgba(255,255,255,0.2) 2px, transparent 2px)", backgroundSize: "32px 32px" }} />
          
          <div className="max-w-[1400px] mx-auto relative z-10 text-center md:text-left flex flex-col md:flex-row items-center justify-between gap-8">
            <div>
              <div className="w-16 h-16 bg-[#0A4D92]/20 rounded-2xl flex items-center justify-center mb-6 border border-[#0A4D92]/30 shadow-inner mx-auto md:mx-0">
                <Building2 className="w-8 h-8 text-blue-400" />
              </div>
              <h1 
                className="text-4xl md:text-6xl font-black text-white tracking-tight mb-4"
                itemProp="name"
              >
                Newsroom & Announcements
              </h1>
              <p className="text-slate-500 text-lg md:text-xl max-w-2xl leading-relaxed" itemProp="description">
                Public updates posted by Citiviser. We will show published announcements here.
              </p>
            </div>
          </div>
        </header>

        <div className="max-w-[1400px] mx-auto px-6 md:px-12 -mt-8 relative z-20">
          
          {/* TRUST SIGNAL BANNER */}
          <div className="bg-white rounded-2xl shadow-xl shadow-blue-900/5 border border-slate-200 px-6 py-4 flex flex-wrap items-center justify-between mb-16 gap-4">
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-6 h-6 text-green-600" />
              <span className="font-black text-slate-800 uppercase tracking-widest text-sm">Citiviser announcements</span>
            </div>
            <span className="text-xs font-bold text-[#0A4D92] bg-blue-50 px-4 py-1.5 rounded-full uppercase tracking-wider">
              Live Feed
            </span>
          </div>

          {/* EMPTY STATE */}
          {announcements.length === 0 && (
            <div className="py-20 text-center text-slate-500 bg-white rounded-3xl border border-slate-200 shadow-sm">
              <Building2 className="w-16 h-16 text-slate-200 mx-auto mb-4" />
              <p className="font-black text-2xl mb-2 text-slate-800">No announcements yet.</p>
              <p className="text-lg">There are no public updates to display right now.</p>
            </div>
          )}

          {/* 🌟 FEATURED HERO ARTICLE (The Newest Post) */}
          {featuredPost && (
            <section aria-label="Featured Announcement" className="mb-20">
              <div className="bg-white rounded-panel p-4 lg:p-6 shadow-sm border border-slate-200 hover:shadow-xl hover:border-[#0A4D92]/30 transition-all duration-500 group">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-stretch">
                  
                  {/* Hero Image */}
                  <Link href={`/blog/${featuredPost.slug}`} className="relative aspect-[4/3] lg:aspect-auto w-full rounded-3xl overflow-hidden bg-slate-100 block h-full min-h-[300px]">
                    <Image 
                      src={featuredPost.coverImage || FALLBACK_IMAGE} 
                      alt={featuredPost.title} 
                      fill 
                      priority
                      className="object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
                      sizes="(max-width: 1024px) 100vw, 50vw"
                    />
                  </Link>

                  {/* Hero Content */}
                  <div className="flex flex-col justify-center py-6 pr-6">
                    <div className="flex items-center gap-3 mb-6">
                      <span className="font-black text-micro tracking-widest uppercase text-white bg-[#0A4D92] px-3 py-1.5 rounded-md shadow-sm">
                        Latest Release
                      </span>
                      <time className="text-sm font-bold text-slate-500" itemProp="datePublished" dateTime={getIsoDate(featuredPost.publishedAt || featuredPost.createdAt)}>
                        {getDisplayDate(getIsoDate(featuredPost.publishedAt || featuredPost.createdAt))}
                      </time>
                    </div>

                    <Link href={`/blog/${featuredPost.slug}`} className="block">
                      <h2 
                        className="text-3xl md:text-5xl font-black text-slate-900 tracking-tight leading-[1.1] mb-6 group-hover:text-[#0A4D92] transition-colors"
                        itemProp="headline"
                      >
                        {featuredPost.title}
                      </h2>
                      <p className="text-slate-500 text-lg leading-relaxed mb-10 line-clamp-3" itemProp="description">
                        {featuredPost.excerpt}
                      </p>
                    </Link>

                    {/* SHARE & CTA ROW */}
                    <div className="flex items-center justify-between mt-auto pt-8 border-t border-slate-100">
                      <div className="flex items-center gap-2">
                        <a href={`https://api.whatsapp.com/send?text=${encodeURIComponent(featuredPost.title)}%20-%20${encodeURIComponent(`${BASE_URL}/blog/${featuredPost.slug}`)}`} target="_blank" rel="noopener noreferrer" className="w-10 h-10 rounded-full bg-green-50 text-green-600 hover:bg-green-100 flex items-center justify-center transition-colors">
                          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>
                        </a>
                      </div>
                      <Link href={`/blog/${featuredPost.slug}`} className="flex items-center gap-2 text-sm font-black uppercase tracking-widest text-[#0A4D92] hover:text-blue-800 transition-colors">
                        Read Announcement <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                      </Link>
                    </div>
                  </div>

                </div>
              </div>
            </section>
          )}

          {/* 🌟 THE EDITORIAL GRID (Older Posts) */}
          {gridPosts.length > 0 && (
            <section aria-label="Previous Announcements">
              <h3 className="text-2xl font-black text-slate-900 mb-10 pb-4 border-b border-slate-200 tracking-tight">
                More Updates
              </h3>
              
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
                {gridPosts.map((post) => {
                  const isoDate = getIsoDate(post.publishedAt || post.createdAt);
                  const displayDate = getDisplayDate(isoDate);

                  return (
                    <div key={post.id} className="group flex flex-col h-full bg-white rounded-3xl p-4 shadow-sm border border-slate-100 hover:shadow-lg hover:border-[#0A4D92]/20 transition-all duration-300">
                      
                      {/* Grid Image */}
                      <Link href={`/blog/${post.slug}`} className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-slate-100 mb-5 block">
                        <Image 
                          src={post.coverImage || FALLBACK_IMAGE} 
                          alt={post.title} 
                          fill 
                          className="object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
                          sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        />
                      </Link>
                      
                      {/* Grid Content */}
                      <div className="flex flex-col flex-grow px-2 pb-2">
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-micro font-black text-slate-500 uppercase tracking-widest border border-slate-200 px-2 py-0.5 rounded">
                            Official
                          </span>
                          <time className="text-xs font-bold text-slate-500" itemProp="datePublished" dateTime={isoDate}>
                            {displayDate}
                          </time>
                        </div>
                        
                        <Link href={`/blog/${post.slug}`} className="block flex-grow">
                          <h2 className="text-xl font-black text-slate-900 tracking-tight leading-snug mb-3 group-hover:text-[#0A4D92] transition-colors line-clamp-2" itemProp="headline">
                            {post.title}
                          </h2>
                          <p className="text-slate-500 leading-relaxed line-clamp-2 mb-4" itemProp="description">
                            {post.excerpt}
                          </p>
                        </Link>

                        <div className="mt-auto pt-4 border-t border-slate-100 flex items-center justify-between">
                          <a href={`https://api.whatsapp.com/send?text=${encodeURIComponent(post.title)}%20-%20${encodeURIComponent(`${BASE_URL}/blog/${post.slug}`)}`} target="_blank" rel="noopener noreferrer" className="text-slate-500 hover:text-green-600 transition-colors">
                            <Share2 className="w-4 h-4" />
                          </a>
                          <Link href={`/blog/${post.slug}`} className="text-xs font-black text-[#0A4D92] uppercase tracking-wider group-hover:text-blue-800 transition-colors inline-flex items-center gap-1">
                            Read <ArrowUpRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                          </Link>
                        </div>
                      </div>

                    </div>
                  );
                })}
              </div>
            </section>
          )}

        </div>
      </main>
    </>
  );
}
