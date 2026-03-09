import type { Metadata }  from "next";
import { adminDb }         from "@/lib/firebaseAdmin";
import BlogCard            from "@/components/BlogCard";
import type { Blog }       from "@/types";
import WriteBlogClient     from "@/components/WriteBlogClient";
import SchemaBuilder       from '@/components/SchemaBuilder';

// ── 1. CONFIG & METADATA ──────────────────────────────────────────────────
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Blog — Venue Guides, Wedding Tips & Travel India | Citiviser",
  description: "AI-verified guides on event venues, wedding planning, corporate events and travel stays across India.",
  alternates: { canonical: "/blog" },
};

// ── 2. SECURE DATA FETCHING ───────────────────────────────────────────────
async function getBlogs(category?: string): Promise<Blog[]> {
  try {
    // We query by 'status' only to ensure all published posts appear
    const snap = await adminDb.collection("blogs")
      .where("status", "==", "published")
      .limit(24)
      .get();

    const blogs = snap.docs.map(d => ({ id: d.id, ...d.data() } as Blog));
    
    // Sort manually in memory to prevent Firestore from hiding posts with missing dates
    blogs.sort((a, b) => {
      const dateA = new Date((a.publishedAt as any)?.toDate?.() || a.publishedAt || 0).getTime();
      const dateB = new Date((b.publishedAt as any)?.toDate?.() || b.publishedAt || 0).getTime();
      return dateB - dateA;
    });

    if (!category || category === "All") return blogs;
    return blogs.filter(b => b.category === category);
  } catch (error) { 
    console.error("CRITICAL: Main Blog Feed Failed to Fetch:", error);
    return []; 
  }
}

// ── 3. CONSTANTS ──────────────────────────────────────────────────────────
const CATEGORIES = [
  "All", "Venue Guide", "Wedding Tips", "Corporate Events",
  "Travel & Stays", "Host Guide", "City Spotlights",
];

// ── 4. MAIN PAGE COMPONENT ────────────────────────────────────────────────
interface Props { searchParams: Promise<{ category?: string }> }

export default async function BlogPage({ searchParams }: Props) {
  // 🚨 Awaiting the Next.js 16 Promise correctly
  const { category: activeCategory } = await searchParams;
  const blogs = await getBlogs(activeCategory);

  return (
    <main className="min-h-screen bg-slate-50/40">
      
      {/* 🤖 AEO/GEO Schema Injection */}
      <SchemaBuilder type="blog_directory" />

      {/* ── HEADER WITH HIGH-END BRANDING ────────────────────────────────── */}
      <div className="bg-gradient-to-br from-slate-900 via-[#0A4D92] to-blue-800 py-20">
        <div className="container max-w-7xl mx-auto px-4 text-center">
          <h1 className="font-display font-black text-4xl md:text-5xl lg:text-6xl text-white mb-6 tracking-tight drop-shadow-sm">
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
                    ? "bg-[#0A4D92] text-white shadow-lg shadow-blue-900/20 scale-105" 
                    : "bg-white border border-slate-200 text-slate-500 hover:border-[#0A4D92] hover:text-[#0A4D92] hover:shadow-md"
                }`}
              >
                {cat}
              </a>
            );
          })}
        </div>

        {/* ── BLOG GRID WITH ERROR HANDLING ──────────────────────────────── */}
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
            <a href="/blog" className="inline-flex items-center justify-center px-8 py-4 bg-slate-900 text-white rounded-2xl font-bold hover:bg-[#0A4D92] transition-colors shadow-md hover:shadow-xl hover:-translate-y-0.5">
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
