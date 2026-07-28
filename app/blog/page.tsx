/**
 * app/blog/page.tsx — Citiviser Enterprise Blog Index
 * ARCHITECTURE: force-dynamic, React cache() Memoization, ItemList Schema,
 * Programmatic Spiderweb Links, VSO/AEO Optimized, Enterprise UI.
 */

import { Suspense, cache } from "react";
import type { Metadata }   from "next";
import { adminDb }         from "@/lib/firebaseAdmin";
import BlogCard            from "@/components/BlogCard";
import type { Blog }       from "@/types";
import Link                from "next/link";
import { PenTool, ArrowRight, BookOpen, FileText } from "lucide-react";
import Footer              from "@/components/Footer";

// 🌟 FULL RANK ENGINE INTEGRATION
import { 
  generateRankMetadata, 
  generateGodLevelSchema, 
  compressPayload,
  getSpiderwebLinks,
  TARGET_CITIES,
  VENUE_CATEGORIES_SEO,
  generateVoiceProps
} from "@/lib/rankEngine";

// 🌟 ABSOLUTE DYNAMISM: Server-rendered to handle searchParams flawlessly
export const dynamic = "force-dynamic";

// 1. SEO: Enterprise Metadata Matrix
export const metadata: Metadata = generateRankMetadata({
  title:       "Venue Insights & Event Planning — Citiviser Journal",
  description: "Expert analysis, venue verification guides, and premium event planning strategies across India's Tier-2 markets. Direct owner booking insights.",
  urlPath:     "/blog",
  keywords:    [
    "premium venue booking guide", "corporate event planning india", 
    "verified banquet halls", "Citiviser journal", "zero commission venues",
  ],
});
const CATEGORIES = [
  "All", "Venue Guide", "Wedding Tips", "Corporate Events",
  "Travel & Stays", "Host Guide", "City Spotlights",
];

const DEFAULT_IMAGES: Record<string, string> = {
  "Wedding Tips":     "https://images.unsplash.com/photo-1519225421980-715cb0215aed?q=80&w=1200&auto=format&fit=crop",
  "Corporate Events": "https://images.unsplash.com/photo-1511578314322-379afb476865?q=80&w=1200&auto=format&fit=crop",
  "Travel & Stays":   "https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=1200&auto=format&fit=crop",
  "Venue Guide":      "https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?q=80&w=1200&auto=format&fit=crop",
  "City Spotlights":  "https://images.unsplash.com/photo-1524492412937-b28074a5d7da?q=80&w=1200&auto=format&fit=crop",
  "Host Guide":       "https://images.unsplash.com/photo-1556761175-4b46a572b786?q=80&w=1200&auto=format&fit=crop",
  "Default":          "https://images.unsplash.com/photo-1511795409834-ef04bbd61622?q=80&w=1200&auto=format&fit=crop",
};

// 2. DATA: Secure Edge-Optimized Fetching with React cache()
const getBlogs = cache(async (category?: string): Promise<Blog[]> => {
  try {
    const snap = await adminDb
      .collection("blogs")
      .where("status", "==", "published")
      .orderBy("publishedAt", "desc")
      .limit(24)
      .get();

    const rawBlogs = snap.docs.map((d: any) => {
      const data = d.data();
      const rawDate = data.publishedAt?.toDate?.() || data.publishedAt || data.createdAt?.toDate?.() || new Date();
      const safeDate = new Date(rawDate).toISOString();
      const safeCategory = data.category || "Default";
      
      return {
        id: d.id,
        ...data,
        publishedAt: safeDate,
        createdAt:   safeDate,
        coverImage:  data.coverImage || DEFAULT_IMAGES[safeCategory] || DEFAULT_IMAGES["Default"],
      } as Blog;
    });

    const filtered = category && category !== "All"
      ? rawBlogs.filter((b: any) => b.category === category)
      : rawBlogs;

    return (compressPayload(filtered) as Blog[]) || [];
  } catch (err: any) {
    console.error("Blog feed fetch error:", err);
    return [];
  }
});

interface Props { searchParams: Promise<{ category?: string }> }
        export default async function BlogPage({ searchParams }: Props) {
  const resolvedParams = await searchParams;
  const activeCategory = resolvedParams.category;
  
  const blogs = await getBlogs(activeCategory);

  // 3. SEO: Knowledge Graph & Breadcrumb Construction
  const breadcrumbSchema = generateGodLevelSchema({
    type:        "Breadcrumb",
    urlPath:     "/blog",
    breadcrumbs: [
      { name: "Home", url: "/" },
      { name: "Journal", url: "/blog" },
    ],
  });

  const itemListSchema = generateGodLevelSchema({
    type: "ItemList",
    title: "Citiviser Venue & Event Insights",
    urlPath: "/blog",
    items: blogs.slice(0, 10).map((b: any) => ({
      name: b.title,
      url: `/blog/${(b as Blog & { slug?: string }).slug || b.id}`,
      image: b.coverImage
    }))
  });

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListSchema) }} />

      <main className="min-h-screen bg-slate-50 pb-20 selection:bg-blue-600 selection:text-white" id="main-content">

        {/* ── PROFESSIONAL HERO SECTION ── */}
        <section className="bg-slate-900 pt-32 pb-24 relative overflow-hidden" aria-labelledby="journal-title">
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-800 to-blue-900 opacity-90" />
          
          <div className="container max-w-7xl mx-auto px-5 text-center relative z-10">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-blue-900/50 border border-blue-400/30 text-blue-100 text-xs font-bold uppercase tracking-widest mb-6 backdrop-blur-md">
              <BookOpen className="w-3.5 h-3.5" /> Empirical Venue Insights
            </div>
            <h1 id="journal-title" className="font-bold text-4xl md:text-6xl text-white mb-6 tracking-tight drop-shadow-sm">
              The Citiviser Journal
            </h1>
            <p className="text-slate-300 text-base md:text-xl max-w-2xl mx-auto leading-relaxed mb-10 font-medium">
              Data-driven analysis, verified venue guides, and premium event planning strategies for the Indian market.
            </p>
            <Link
              href="/blog/write"
              className="inline-flex items-center gap-2 px-8 py-4 bg-white text-slate-900 font-bold rounded-xl hover:-translate-y-1 shadow-xl hover:shadow-blue-900/20 transition-all"
              {...generateVoiceProps("Submit", "a venue insight or article")}
            >
              <PenTool className="w-5 h-5" /> Become a Contributor <ArrowRight className="w-5 h-5" />
            </Link>
          </div>
        </section>
                <section className="container max-w-7xl mx-auto py-12 px-5">

          {/* ── CATEGORY TABS (WCAG & VSO Navigation) ── */}
          <nav aria-label="Blog Categories" className="flex flex-wrap gap-3 mb-12 justify-center">
            {CATEGORIES.map((cat: any) => {
              const href   = cat === "All" ? "/blog" : `/blog?category=${encodeURIComponent(cat)}`;
              const active = (!activeCategory && cat === "All") || activeCategory === cat;
              return (
                <Link
                  key={cat}
                  href={href}
                  className={`px-6 py-2.5 rounded-full text-sm font-bold transition-all ${
                    active
                      ? "bg-slate-900 text-white shadow-md shadow-slate-900/20"
                      : "bg-white border border-slate-200 text-slate-600 hover:border-blue-600 hover:text-blue-600 shadow-sm"
                  }`}
                  aria-current={active ? "page" : undefined}
                  {...generateVoiceProps("Filter articles by", cat)}
                >
                  {cat}
                </Link>
              );
            })}
          </nav>

          {/* ── DYNAMIC BLOG GRID ── */}
          {blogs.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {blogs.map((b: Blog) => (
                <BlogCard key={b.id} blog={b} />
              ))}
            </div>
          ) : (
            <div className="text-center py-32 bg-white rounded-3xl border border-slate-200 shadow-sm">
              <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-6">
                <FileText className="w-8 h-8 text-slate-400" aria-hidden="true" />
              </div>
              <h3 className="font-bold text-slate-900 text-2xl mb-3 tracking-tight">No published insights yet</h3>
              <p className="text-slate-500 text-base mb-8 font-medium">Check back soon for verified venue analysis and market guides.</p>
              <Link
                href="/blog"
                className="inline-flex items-center px-8 py-4 bg-slate-900 text-white rounded-xl font-bold hover:bg-slate-800 hover:-translate-y-1 shadow-md transition-all"
              >
                Clear Filters
              </Link>
            </div>
          )}

          {/* ── PROGRAMMATIC SPIDERWEB SEO DIRECTORY ── */}
          <nav className="mt-20 pt-12 border-t border-slate-200" aria-labelledby="topic-links-heading">
            <h2 id="topic-links-heading" className="text-xl font-bold text-slate-900 mb-6 tracking-tight text-center md:text-left">
              Explore Verified Venues Nationwide
            </h2>
            <div className="flex flex-wrap justify-center md:justify-start gap-3">
              {TARGET_CITIES.slice(0, 14).map((city: any) => {
                const links = getSpiderwebLinks(city, VENUE_CATEGORIES_SEO[0]);
                const primaryLink = links[0]; // Automatically grabs "Banquet Halls in [City]"
                
                return (
                  <Link
                    key={city}
                    href={primaryLink.href}
                    className="text-sm font-semibold text-slate-700 bg-white border border-slate-200 px-5 py-2.5 rounded-full hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 transition-all shadow-sm"
                    {...generateVoiceProps("Explore", `venues in ${city}`)}
                  >
                    {city} Venues
                  </Link>
                );
              })}
            </div>
          </nav>

        </section>
      </main>
      <Footer />
    </>
  );
        }
