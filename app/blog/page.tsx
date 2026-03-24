/**
 * CITIVISER | OMNI-MATRIX BLOG INDEX (SERVER-SIDE EDITION)
 * ─────────────────────────────────────────────────────────────────────────────
 * STRICT SEQUENCE: SEO -> AEO -> GEO -> VEO -> EEAT -> Local SEO -> VSO -> ASO 
 * -> MO -> SSO -> CRO -> Programmatic SEO -> CRO -> GHO -> TECHNICAL SEO
 * ─────────────────────────────────────────────────────────────────────────────
 */

// 15. TECHNICAL SEO: Hoisted Server-Safe Dependencies
import type { Metadata } from "next";
import { adminDb } from "@/lib/firebaseAdmin";
import BlogCard from "@/components/BlogCard";
import type { Blog } from "@/types";
import Link from "next/link";
import { PenTool, ArrowRight } from "lucide-react";

// 4. VEO & 2. AEO: RankEngine specific extraction
import { generateRankMetadata, generateGodLevelSchema, compressPayload } from "@/lib/rankEngine";

// 14. GHO: Edge Caching for instant TTFB
export const revalidate = 60; 

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://citiviser.vercel.app";

// 1. SEO: Static Metadata Matrix
export const metadata: Metadata = generateRankMetadata({
  title: "Citiviser Insights | Venue Guides & Event Tips",
  description: "AI-verified guides on event venues, wedding planning, corporate events and travel stays across India.",
  urlPath: "/blog",
  keywords: ["venue guide", "wedding tips india", "corporate event venues", "Citiviser blog", "travel stays"],
});

const CATEGORIES = [
  "All", "Venue Guide", "Wedding Tips", "Corporate Events",
  "Travel & Stays", "Host Guide", "City Spotlights",
];

const DEFAULT_IMAGES: Record<string, string> = {
  "Wedding Tips": "https://images.unsplash.com/photo-1519225421980-715cb0215aed?q=80&w=1200&auto=format&fit=crop",
  "Corporate Events": "https://images.unsplash.com/photo-1511578314322-379afb476865?q=80&w=1200&auto=format&fit=crop",
  "Travel & Stays": "https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=1200&auto=format&fit=crop",
  "Venue Guide": "https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?q=80&w=1200&auto=format&fit=crop",
  "City Spotlights": "https://images.unsplash.com/photo-1524492412937-b28074a5d7da?q=80&w=1200&auto=format&fit=crop",
  "Host Guide": "https://images.unsplash.com/photo-1556761175-4b46a572b786?q=80&w=1200&auto=format&fit=crop",
  "Default": "https://images.unsplash.com/photo-1511795409834-ef04bbd61622?q=80&w=1200&auto=format&fit=crop"
};

// ── 14. GHO: SECURE DATA FETCHING ─────────────────────────────────────────────
async function getBlogs(category?: string): Promise<Blog[]> {
  try {
    const snap = await adminDb.collection("blogs")
      .where("status", "==", "published")
      .limit(24)
      .get();

    const rawBlogs = snap.docs.map(d => {
      const data = d.data();
      const rawDate = (data.publishedAt?.toDate?.()) || data.publishedAt || (data.createdAt?.toDate?.()) || new Date();
      const safeDate = new Date(rawDate).toISOString();

      return {
        id: d.id,
        ...data,
        publishedAt: safeDate,
        createdAt: safeDate, 
        coverImage: data.coverImage || DEFAULT_IMAGES[data.category || "Default"] || DEFAULT_IMAGES["Default"]
      } as Blog;
    });
    
    rawBlogs.sort((a, b) => new Date(b.publishedAt || 0).getTime() - new Date(a.publishedAt || 0).getTime());

    const blogs = category && category !== "All" ? rawBlogs.filter(b => b.category === category) : rawBlogs;
    return compressPayload(blogs) || [];

  } catch (error) { 
    console.error("CRITICAL: Main Blog Feed Failed to Fetch:", error);
    return []; 
  }
}

// ── MAIN COMPONENT ────────────────────────────────────────────────────────────
interface Props { searchParams: Promise<{ category?: string }> }

export default async function BlogPage({ searchParams }: Props) {
  const { category: activeCategory } = await searchParams;
  const blogs = await getBlogs(activeCategory);

  // 2. AEO: SCHEMA GENERATION FOR DIRECTORY 
  const blogDirectorySchema = generateGodLevelSchema({
    type: "Breadcrumb", 
    title: "Citiviser Blog Directory",
    description: "Browse AI-verified guides for event planning and venues.",
    urlPath: "/blog",
    breadcrumbs: [
      { name: "Home", url: "/" },
      { name: "Blog", url: "/blog" }
    ]
  });

  return (
    <main className="min-h-screen bg-slate-50/40 pb-20">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(blogDirectorySchema) }} />

      {/* 3. GEO: Contextual Header */}
      <div className="bg-gradient-to-br from-[#0d2137] via-[#0A4D92] to-[#0b4a7d] pt-32 pb-20 relative overflow-hidden">
        <div className="container max-w-7xl mx-auto px-4 text-center relative z-10">
          <h1 className="font-heading font-black text-4xl md:text-5xl lg:text-6xl text-white mb-6 tracking-tight drop-shadow-sm">
            Citiviser Journal
          </h1>
          <p className="text-blue-100 text-lg md:text-xl max-w-2xl mx-auto font-medium leading-relaxed mb-10">
            AI-verified insights for the most trusted event venues and travel stays in India.
          </p>
          
          {/* 11. CRO: Community Writing CTA */}
          <Link href="/blog/write" className="inline-flex items-center gap-2 px-8 py-4 bg-white text-[#0A4D92] font-black rounded-xl hover:-translate-y-1 hover:shadow-2xl transition-all duration-300">
            <PenTool className="w-5 h-5" /> Share Your Event Story <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>

      <div className="container max-w-7xl mx-auto py-12 px-4">
        
        {/* 12. Programmatic SEO: Category Routing */}
        <div className="flex flex-wrap gap-2.5 mb-16 justify-center">
          {CATEGORIES.map(cat => {
            const href = cat === "All" ? "/blog" : `/blog?category=${encodeURIComponent(cat)}`;
            const active = (!activeCategory && cat === "All") || activeCategory === cat;
            
            return (
              <a 
                key={cat} 
                href={href}
                className={`px-6 py-2.5 rounded-2xl text-sm font-black transition-all duration-300 ${
                  active 
                    ? "bg-[#0A4D92] text-white shadow-lg shadow-[#0d2137]/20 scale-105" 
                    : "bg-white border border-slate-200 text-slate-500 hover:border-[#F26B21] hover:text-[#F26B21] hover:shadow-md"
                }`}
              >
                {cat}
              </a>
            );
          })}
        </div>

        {/* 7. VSO & 9. MO: Dynamic Blog Grid */}
        {blogs.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 mb-20">
            {blogs.map((b: any) => (
              <BlogCard key={b.id} blog={b} />
            ))}
          </div>
        ) : (
          <div className="text-center py-24 bg-white rounded-[3rem] border border-dashed border-slate-200 shadow-sm mb-16 max-w-4xl mx-auto">
            <div className="text-6xl mb-6 grayscale opacity-80">📑</div>
            <h3 className="font-black text-slate-800 text-2xl mb-3">Feed is currently quiet</h3>
            <p className="text-slate-500 text-base max-w-sm mx-auto mb-8 leading-relaxed">
              Check back soon for new AI-verified venue guides or try a different category.
            </p>
            <a href="/blog" className="inline-flex items-center justify-center px-8 py-4 bg-[#0d2137] text-white rounded-2xl font-bold hover:bg-[#F26B21] transition-colors shadow-md hover:shadow-xl hover:-translate-y-0.5">
              Refresh All Articles
            </a>
          </div>
        )}
      </div>
    </main>
  );
}
