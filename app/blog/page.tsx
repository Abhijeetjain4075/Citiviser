import type { Metadata }   from "next";
import { adminDb }         from "@/lib/firebaseAdmin";
import BlogCard            from "@/components/BlogCard";
import type { Blog }       from "@/types";
import WriteBlogClient     from "@/components/WriteBlogClient";

// 🌟 THE RANK ENGINE IMPORTS
import { generateRankMetadata, generateGodLevelSchema, compressPayload } from "@/lib/rankEngine";

// ── 1. CONFIG & METADATA ──────────────────────────────────────────────────
// 🔥 FIXED: Replaced 'force-dynamic' with ISR caching. 
export const revalidate = 60; 

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://citiviser.vercel.com";

export const metadata: Metadata = generateRankMetadata({
  title: "Blog — Venue Guides, Wedding Tips & Travel India",
  description: "AI-verified guides on event venues, wedding planning, corporate events and travel stays across India.",
  urlPath: "/blog",
  keywords: ["venue guide", "wedding tips india", "corporate event venues", "Citiviser blog", "travel stays"],
});

// ── 2. CONSTANTS & FALLBACKS ──────────────────────────────────────────────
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

// ── 3. SECURE DATA FETCHING ───────────────────────────────────────────────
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
    
    // Sort newest to oldest
    rawBlogs.sort((a, b) => new Date(b.publishedAt || 0).getTime() - new Date(a.publishedAt || 0).getTime());

    // 🌟 GHO Compression on the returned payload
    const blogs = category && category !== "All" ? rawBlogs.filter(b => b.category === category) : rawBlogs;
    return compressPayload(blogs) || [];

  } catch (error) { 
    console.error("CRITICAL: Main Blog Feed Failed to Fetch:", error);
    return []; 
  }
}

// ── 4. MAIN PAGE COMPONENT ────────────────────────────────────────────────
interface Props { searchParams: Promise<{ category?: string }> }

export default async function BlogPage({ searchParams }: Props) {
  const { category: activeCategory } = await searchParams;
  const blogs = await getBlogs(activeCategory);

  // 🌟 AEO/GEO SCHEMA GENERATION FOR DIRECTORY 
  const blogDirectorySchema = generateGodLevelSchema({
    type: "Breadcrumb", // Reusing breadcrumb for clean directory structure
    title: "Citiviser Blog Directory",
    description: "Browse AI-verified guides for event planning and venues.",
    urlPath: "/blog",
    breadcrumbs: [
      { name: "Home", url: "/" },
      { name: "Blog", url: "/blog" }
    ]
  });

  return (
    <main className="min-h-screen bg-slate-50/40">
      
      {/* 🌟 INJECTING THE GOD LEVEL SCHEMA (Replaces old SchemaBuilder) */}
      <script 
        type="application/ld+json" 
        dangerouslySetInnerHTML={{ __html: JSON.stringify(blogDirectorySchema) }} 
      />

      {/* ── HEADER ────────────────────────────────── */}
      <div className="bg-gradient-to-br from-[#0d2137] via-[#0A4D92] to-[#0b4a7d] py-20">
        <div className="container max-w-7xl mx-auto px-4 text-center">
          <h1 className="font-heading font-black text-4xl md:text-5xl lg:text-6xl text-white mb-6 tracking-tight drop-shadow-sm">
            Citiviser Journal
          </h1>
          <p className="text-blue-100 text-lg md:text-xl max-w-2xl mx-auto font-medium leading-relaxed">
            AI-verified insights for the most trusted event venues and travel stays in India.
          </p>
        </div>
      </div>

      <div className="container max-w-7xl mx-auto py-12 px-4">
        
        {/* ── CATEGORY TABS ──────────────────────────────────────────────── */}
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

        {/* ── BLOG GRID ──────────────────────────────── */}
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

        {/* ── COMMUNITY WRITE SECTION ────────────────────────────────────── */}
        <div className="pt-16 border-t border-slate-200">
          <WriteBlogClient />
        </div>
      </div>
    </main>
  );
}
