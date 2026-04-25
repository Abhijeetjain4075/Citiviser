// app/blog/page.tsx — Citiviser Blog Index
// ARCHITECTURE: Omni-Matrix Strict Sequence (Peak Optimization)
// COMPLIANCE: Next.js 15+ Async SearchParams, WCAG AAA, ItemList Schema

import type { Metadata }  from "next";
import { adminDb }        from "@/lib/firebaseAdmin";
import BlogCard           from "@/components/BlogCard";
import type { Blog }      from "@/types";
import Link               from "next/link";
import { PenTool, ArrowRight, BookOpen } from "lucide-react";

// 🌟 THE RANK ENGINE IMPORTS
import { generateRankMetadata, generateGodLevelSchema, compressPayload } from "@/lib/rankEngine";
import Footer from "@/components/Footer";

// ISR: Cache page at the edge, refresh every 60 seconds for high velocity
export const revalidate = 60; 

// 1. SEO: Static Metadata Matrix
export const metadata: Metadata = generateRankMetadata({
  title:       "Venue Guides, Wedding Tips & Event Planning — Citiviser Journal",
  description: "Expert guides on booking banquet halls, farmhouses, and event venues across India. Wedding tips, corporate event planning, city spotlights, and more.",
  urlPath:     "/blog",
  keywords:    [
    "venue booking guide india", "wedding venue tips", "banquet hall guide",
    "corporate event planning india", "Citiviser blog", "event planning tier 2 cities",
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
// 2. GHO: Secure Edge-Optimized Fetching
async function getBlogs(category?: string): Promise<Blog[]> {
  try {
    const snap = await adminDb
      .collection("blogs")
      .where("status", "==", "published")
      .orderBy("publishedAt", "desc")
      .limit(24)
      .get();

    const rawBlogs = snap.docs.map(d => {
      const data = d.data();
      // Triple-fallback for safe date parsing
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
      ? rawBlogs.filter(b => b.category === category)
      : rawBlogs;

    return (compressPayload(filtered) as Blog[]) || [];
  } catch (err) {
    console.error("Blog feed fetch error:", err);
    return []; // Graceful degradation, prevents 500 errors
  }
}

// Strict interface for Next.js 15+ Async Params
interface Props { searchParams: Promise<{ category?: string }> }

export default async function BlogPage({ searchParams }: Props) {
  // Await searchParams to strictly comply with Next.js constraints
  const resolvedParams = await searchParams;
  const activeCategory = resolvedParams.category;
  
  const blogs = await getBlogs(activeCategory);

  // 3. SEO: Breadcrumb Structure
  const breadcrumbSchema = generateGodLevelSchema({
    type:        "Breadcrumb",
    urlPath:     "/blog",
    breadcrumbs: [
      { name: "Home", url: "/" },
      { name: "Blog", url: "/blog" },
    ],
  });

  // 4. LLMO: ItemList E-Commerce Grid SEO
  const itemListSchema = generateGodLevelSchema({
    type: "ItemList",
    title: "Citiviser Blog Posts",
    urlPath: "/blog",
    items: blogs.slice(0, 10).map((b) => ({
      name: b.title,
      url: `/blog/${(b as Blog & { slug?: string }).slug || b.id}`,
      image: b.coverImage
    }))
  });
          return (
    <>
      {/* ── SEO JSON-LD INJECTIONS ── */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListSchema) }} />

      <main className="min-h-screen bg-slate-50/40 pb-20 selection:bg-[#F26B21] selection:text-white">

        {/* ── HERO SECTION ── */}
        <section className="bg-gradient-to-br from-[#0b1120] via-[#0A4D92] to-[#083d75] pt-32 pb-24 relative overflow-hidden">
          <div className="absolute inset-0 bg-[url('/noise.png')] opacity-[0.03] mix-blend-overlay"></div>
          <div className="container max-w-7xl mx-auto px-5 text-center relative z-10">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 border border-white/20 text-white text-xs font-bold uppercase tracking-widest mb-6 backdrop-blur-md">
              <BookOpen className="w-3.5 h-3.5" /> Topical Authority — Venue Booking
            </div>
            <h1 className="font-display font-black text-4xl md:text-6xl text-white mb-6 tracking-tight">
              Citiviser Journal
            </h1>
            <p className="text-white/80 text-base md:text-xl max-w-2xl mx-auto leading-relaxed mb-10 font-medium">
              AI-verified guides on event venues, wedding planning, and finding the perfect
              space in Tier-2 India.
            </p>
            <Link
              href="/blog/write"
              className="inline-flex items-center gap-2 px-8 py-4 bg-white text-[#0A4D92] font-black rounded-xl hover:-translate-y-1 shadow-xl hover:shadow-white/20 transition-all"
            >
              <PenTool className="w-5 h-5" /> Share Your Story <ArrowRight className="w-5 h-5" />
            </Link>
          </div>
        </section>

        <section className="container max-w-7xl mx-auto py-12 px-5">

          {/* ── CATEGORY TABS (WCAG Navigation) ── */}
          <nav aria-label="Blog Categories" className="flex flex-wrap gap-3 mb-12 justify-center">
            {CATEGORIES.map(cat => {
              const href   = cat === "All" ? "/blog" : `/blog?category=${encodeURIComponent(cat)}`;
              const active = (!activeCategory && cat === "All") || activeCategory === cat;
              return (
                <Link
                  key={cat}
                  href={href}
                  className={`px-6 py-2.5 rounded-full text-sm font-bold transition-all ${
                    active
                      ? "bg-[#0A4D92] text-white shadow-lg shadow-[#0A4D92]/30"
                      : "bg-white border border-slate-200 text-slate-600 hover:border-[#0A4D92] hover:text-[#0A4D92]"
                  }`}
                  aria-current={active ? "page" : undefined}
                >
                  {cat}
                </Link>
              );
            })}
          </nav>
                    {/* ── BLOG GRID ── */}
          {blogs.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {blogs.map((b: Blog) => (
                <BlogCard key={b.id} blog={b} />
              ))}
            </div>
          ) : (
            <div className="text-center py-32 bg-white rounded-[2.5rem] border-2 border-dashed border-slate-200 shadow-sm">
              <p className="text-5xl mb-6" aria-hidden="true">📑</p>
              <h3 className="font-black text-slate-900 text-2xl mb-3 tracking-tight">No posts yet</h3>
              <p className="text-slate-500 text-base mb-8 font-medium">Check back soon for venue guides and tips.</p>
              <Link
                href="/blog"
                className="inline-flex items-center px-8 py-4 bg-[#0b1120] text-white rounded-xl font-bold hover:bg-[#0A4D92] hover:-translate-y-1 shadow-lg transition-all"
              >
                View All Posts
              </Link>
            </div>
          )}

          {/* ── TOPICAL PSEO SPIDERWEB ── */}
          <nav className="mt-20 pt-12 border-t border-slate-200" aria-labelledby="topic-links-heading">
            <h2 id="topic-links-heading" className="text-xl font-black text-slate-900 mb-6 tracking-tight">
              Explore Venues by City
            </h2>
            <div className="flex flex-wrap gap-3">
              {["Indore", "Lucknow", "Jaipur", "Surat", "Nagpur", "Bhopal", "Varanasi", "Agra"].map(city => (
                <Link
                  key={city}
                  href={`/venues?city=${encodeURIComponent(city)}`}
                  className="text-sm font-bold text-[#0A4D92] bg-[#0A4D92]/5 border border-[#0A4D92]/10 px-5 py-2.5 rounded-full hover:bg-[#0A4D92] hover:text-white transition-all shadow-sm"
                  aria-label={`Explore verified venues in ${city}`}
                >
                  Venues in {city}
                </Link>
              ))}
            </div>
          </nav>

        </section>
      </main>
      <Footer />
    </>
  );
}
