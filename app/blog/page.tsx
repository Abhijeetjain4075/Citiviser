import type { Metadata }  from "next";
import { adminDb }         from "@/lib/firebaseAdmin";
import BlogCard            from "@/components/BlogCard";
import type { Blog }       from "@/types";
import WriteBlogClient     from "@/components/WriteBlogClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Blog — Venue Guides, Wedding Tips & Travel India",
  description: "AI-verified guides on event venues, wedding planning, corporate events and travel stays across India.",
};

async function getBlogs(category?: string): Promise<Blog[]> {
  try {
    const snap = await adminDb.collection("blogs")
      .where("status", "==", "published")
      .orderBy("publishedAt", "desc")
      .limit(24)
      .get();
    const blogs = snap.docs.map(d => ({ id: d.id, ...d.data() } as Blog));
    return category ? blogs.filter(b => b.category === category) : blogs;
  } catch { return []; }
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
    <div className="min-h-screen">
      {/* Header */}
      <div className="bg-gradient-to-r from-navy to-blue py-14">
        <div className="container text-center">
          <h1 className="font-display font-black text-4xl text-white mb-3">Citiviser Blog</h1>
          <p className="text-slate-300 text-lg max-w-xl mx-auto">AI-verified guides for venues, events &amp; travel across India</p>
        </div>
      </div>

      <div className="container py-10">
        {/* Category tabs */}
        <div className="flex flex-wrap gap-2 mb-8 justify-center">
          {CATEGORIES.map(cat => {
            const href = cat === "All" ? "/blog" : `/blog?category=${encodeURIComponent(cat)}`;
            const active = cat === "All" ? !activeCategory : activeCategory === cat;
            return (
              <a key={cat} href={href}
                className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${
                  active ? "bg-blue text-white shadow-blue" : "bg-white border border-slate-200 text-slate-600 hover:border-blue hover:text-blue"
                }`}>
                {cat}
              </a>
            );
          })}
        </div>

        {/* Blog grid */}
        {blogs.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-12">
            {blogs.map(b => <BlogCard key={b.id} blog={b} />)}
          </div>
        ) : (
          <div className="text-center py-16">
            <p className="text-4xl mb-4">📝</p>
            <h3 className="font-bold text-slate-700 text-lg mb-2">No articles yet</h3>
            <p className="text-slate-500 text-sm">Be the first to write about venues and events in India.</p>
          </div>
        )}

        {/* Write blog section */}
        <WriteBlogClient />
      </div>
    </div>
  );
}
