import type { Metadata }  from "next";
import { adminDb }         from "@/lib/firebaseAdmin";
import BlogCard            from "@/components/BlogCard";
import type { Blog }       from "@/types";
import WriteBlogClient     from "@/components/WriteBlogClient";
import SchemaBuilder from '@/components/SchemaBuilder';

export default function BlogDirectory() {
  return (
    <div>
      <SchemaBuilder type="blog_directory" />
      {/* Blog list UI */}
    </div>
  );
}

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Blog — Venue Guides, Wedding Tips & Travel India",
  description: "AI-verified guides on event venues, wedding planning, corporate events and travel stays across India.",
};

async function getBlogs(category?: string): Promise<Blog[]> {
  try {
    // We query by 'status' only to ensure all published posts appear
    // Note: If you add .orderBy('publishedAt'), posts missing that field will be hidden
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

const CATEGORIES = [
  "All", "Venue Guide", "Wedding Tips", "Corporate Events",
  "Travel & Stays", "Host Guide", "City Spotlights",
];

interface Props { searchParams: Promise<{ category?: string }> }

export default async function BlogPage({ searchParams }: Props) {
  const { category: activeCategory } = await searchParams;
  const blogs = await getBlogs(activeCategory);

  return (
    <div className="min-h-screen bg-slate-50/40">
      {/* Header with High-End Branding */}
      <div className="bg-gradient-to-br from-slate-900 via-blue-900 to-blue-800 py-20">
        <div className="container text-center px-4">
          <h1 className="font-display font-black text-4xl md:text-5xl text-white mb-4 tracking-tight">
            Citiviser Blog
          </h1>
          <p className="text-blue-100 text-lg md:text-xl max-w-2xl mx-auto opacity-90 font-medium leading-relaxed">
            AI-verified insights for the most trusted event venues and travel stays in India.
          </p>
        </div>
      </div>

      <div className="container py-12 px-4">
        {/* Category tabs - Optimized for Mobile & Desktop */}
        <div className="flex flex-wrap gap-2 mb-12 justify-center">
          {CATEGORIES.map(cat => {
            const href = cat === "All" ? "/blog" : `/blog?category=${encodeURIComponent(cat)}`;
            const active = (!activeCategory && cat === "All") || activeCategory === cat;
            
            return (
              <a 
                key={cat} 
                href={href}
                className={`px-6 py-2.5 rounded-2xl text-sm font-black transition-all duration-300 ${
                  active 
                    ? "bg-blue-600 text-white shadow-xl shadow-blue-200 scale-105" 
                    : "bg-white border border-slate-200 text-slate-500 hover:border-blue-400 hover:text-blue-600 hover:shadow-md"
                }`}
              >
                {cat}
              </a>
            );
          })}
        </div>

        {/* Blog Grid with Error Handling */}
        {blogs.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 mb-20">
            {blogs.map(b => (
              <BlogCard key={b.id} blog={b} />
            ))}
          </div>
        ) : (
          <div className="text-center py-24 bg-white rounded-[3rem] border border-dashed border-slate-200 shadow-sm mb-12">
            <div className="text-6xl mb-6 grayscale">📑</div>
            <h3 className="font-black text-slate-800 text-2xl mb-2">Feed is currently quiet</h3>
            <p className="text-slate-500 text-base max-w-sm mx-auto mb-8">
              Check back soon for new AI-verified venue guides or try a different category.
            </p>
            <a href="/blog" className="px-8 py-3 bg-slate-900 text-white rounded-full font-bold hover:bg-blue-600 transition-colors">
              Refresh All Articles
            </a>
          </div>
        )}

        {/* Community Write Section */}
        <div className="pt-16 border-t border-slate-200">
          <WriteBlogClient />
        </div>
      </div>
    </div>
  );
}
