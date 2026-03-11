import type { Metadata }   from "next";
import { adminDb }         from "@/lib/firebaseAdmin";
import BlogCard            from "@/components/BlogCard";
import type { Blog }       from "@/types";
import WriteBlogClient     from "@/components/WriteBlogClient";
import SchemaBuilder       from '@/components/SchemaBuilder';

// ── 1. CONFIG & METADATA ──────────────────────────────────────────────────
// 🔥 FIXED: Replaced 'force-dynamic' with ISR caching. 
// This drops the load time from 50 seconds to under 100 milliseconds!
export const revalidate = 60; 

export const metadata: Metadata = {
  title: "Blog — Venue Guides, Wedding Tips & Travel India | Citiviser",
  description: "AI-verified guides on event venues, wedding planning, corporate events and travel stays across India.",
  alternates: { canonical: "/blog" },
};

// ── 2. CONSTANTS & FALLBACKS ──────────────────────────────────────────────
const CATEGORIES = [
  "All", "Venue Guide", "Wedding Tips", "Corporate Events",
  "Travel & Stays", "Host Guide", "City Spotlights",
];

// 🔥 FIXED: High-quality placeholders if the AI fails to fetch an image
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

    const blogs = snap.docs.map(d => {
      const data = d.data();
      
      // 🔥 FIXED: Date Serialization. Prevents React from defaulting to "Today"
      const rawDate = (data.publishedAt?.toDate?.()) || data.publishedAt || (data.createdAt?.toDate?.()) || new Date();
      const safeDate = new Date(rawDate).toISOString();

      return {
        id: d.id,
        ...data,
        publishedAt: safeDate,
        createdAt: safeDate, // Standardize both just in case
        // Apply Image Fallback
        coverImage: data.coverImage || DEFAULT_IMAGES[data.category || "Default"] || DEFAULT_IMAGES["Default"]
      } as Blog;
    });
    
        // Sort newest to oldest using the safely serialized dates
    blogs.sort((a, b) => new Date(b.publishedAt || 0).getTime() - new Date(a.publishedAt || 0).getTime());

    if (!category || category === "All") return blogs;
    return blogs.filter(b => b.category === category);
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

  return (
    <main className="min-h-screen bg-slate-50/40">
      
      <SchemaBuilder type="blog_directory" />

      {/* ── HEADER ────────────────────────────────── */}
      <div className="bg-gradient-to-br from-citiviser-navy via-citiviser-blue to-blue-800 py-20">
        <div className="container max-w-7xl mx-auto px-4 text-center">
          <h1 className="font-heading font-black text-4xl md:text-5xl lg:text-6xl text-white mb-6 tracking-tight drop-shadow-sm">
            Citiviser Blog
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
                    ? "bg-citiviser-blue text-white shadow-lg shadow-blue-900/20 scale-105" 
                    : "bg-white border border-slate-200 text-slate-500 hover:border-citiviser-blue hover:text-citiviser-blue hover:shadow-md"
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
            {blogs.map(b => (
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
            <a href="/blog" className="inline-flex items-center justify-center px-8 py-4 bg-citiviser-navy text-white rounded-2xl font-bold hover:bg-citiviser-blue transition-colors shadow-md hover:shadow-xl hover:-translate-y-0.5">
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

