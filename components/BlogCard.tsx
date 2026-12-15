import Link from "next/link";
import Image from "next/image";
import { formatDate } from "@/lib/utils";
import { Clock, ShieldCheck } from "lucide-react";
import type { Blog } from "@/types";
import { resolveCover } from "@/lib/cover";

// 🌟 THE RANK ENGINE IMPORT

// ── Bulletproof Date Helper ──
function getSafeDate(val: unknown): string {
  if (!val) return new Date().toISOString();
  const d = val instanceof Date ? val : new Date(String(val));
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

// `headingLevel` keeps the card's place in the document outline correct in
// both places it is used: under the homepage's "Industry Insights" <h2> the
// title is an <h3>, while the /blog index (page <h1> and no section heading)
// would otherwise jump straight from h1 to h3.
export default function BlogCard({ blog, headingLevel = 3 }: { blog: Blog; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const safeDate = getSafeDate(blog.publishedAt || blog.createdAt);
  const authorName = blog.authorName || "Citiviser Team";
  const authorInitial = authorName.charAt(0).toUpperCase();
  const cover = resolveCover(blog.coverImage, blog.category, blog.slug, blog.title);

  return (
    // 1. TECHNICAL SEO & ASO + 6. VEO & CRO
    // Mobile-first tap target wrapping the entire card. VEO props for Siri/Screen readers.
    <Link 
      href={`/blog/${blog.slug}`} 
      className="group block h-full focus:outline-none focus:ring-2 focus:ring-blue focus:ring-offset-2 rounded-3xl"
    >
      {/* 2. SEO, AEO & GEO + 4. SSO (Semantic Search) */}
      <article 
        className="bg-white rounded-3xl border border-slate-100 overflow-hidden hover:-translate-y-2 hover:shadow-2xl transition-all duration-500 flex flex-col h-full cursor-pointer will-change-transform"
        itemScope 
        itemType="https://schema.org/BlogPosting"
      >
        {/* 5. VSO (Visual Search) & MO (Mobile Optimization) */}
        {
          <div className="relative aspect-[16/9] overflow-hidden bg-slate-100">
            <Image
              src={cover} 
              alt={`Cover image for ${blog.title}`} 
              fill 
              className="object-cover group-hover:scale-110 transition-transform duration-700 ease-out"
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" 
              loading="lazy" // 7. GHO (Green Hosting) - Saves bandwidth offscreen
              itemProp="image"
            />
            {/* 3. EEAT (Trust Signals) */}
            {blog.verifiedBy && (
              <span 
                className="absolute top-3 left-3 bg-blue/90 text-white text-micro font-black px-2.5 py-1 rounded-full backdrop-blur-md shadow-lg border border-white/20 flex items-center gap-1"
                aria-label="Reviewed by an editor"
              >
                <ShieldCheck className="w-3 h-3" /> Editor reviewed
              </span>
            )}
          </div>
        }
        
        <div className="p-6 flex flex-col flex-1">
          <header className="mb-3">
            <div className="flex items-center gap-3 mb-4">
              {/* 4. PROGRAMMATIC SEO */}
              <span 
                className="bg-blue-soft text-blue text-micro font-black uppercase tracking-wider px-2.5 py-1 rounded-lg"
                itemProp="articleSection"
              >
                {blog.category}
              </span>
              <span className="flex items-center gap-1.5 text-micro text-slate-500 font-bold uppercase tracking-tight">
                <Clock className="w-3 h-3 text-blue/60" aria-hidden="true" /> 
                <span itemProp="timeRequired">{blog.readTimeMin || 1} min read</span>
              </span>
            </div>

            {/* 2. SEO & AEO (Headline Extraction) */}
            <Heading
              className="font-black text-slate-900 text-lg leading-tight group-hover:text-blue transition-colors line-clamp-2"
              itemProp="headline"
            >
              {blog.title}
            </Heading>
          </header>

          {/* 4. SSO (Semantic Context extraction for LLMs) */}
          <p 
            className="text-sm text-slate-500 leading-relaxed mb-6 line-clamp-2 flex-1"
            itemProp="abstract"
          >
            {blog.excerpt}
          </p>

          <footer className="mt-auto pt-5 border-t border-slate-50 flex items-center justify-between">
            {/* 3. EEAT & LOCAL SEO (Author Entity mapping) */}
            <div 
              className="flex items-center gap-2.5" 
              itemProp="author" 
              itemScope 
              itemType="https://schema.org/Person"
            >
              <div className="w-7 h-7 rounded-full bg-blue-soft flex items-center justify-center text-micro font-black text-blue shadow-sm border border-white" aria-hidden="true">
                {authorInitial}
              </div>
              <span className="text-xs font-bold text-slate-700" itemProp="name">{authorName}</span>
            </div>

            <div className="flex flex-col items-end gap-1">
              {/* 1. TECHNICAL SEO (Valid DateTime format for parsers) */}
              <time 
                dateTime={safeDate} 
                className="text-micro font-bold text-slate-500 uppercase tracking-tighter"
                itemProp="datePublished"
              >
                {formatDate(safeDate)}
              </time>
              {/* 6. CRO (High converting micro-interaction) */}
              <span className="text-micro font-black text-blue group-hover:text-navy uppercase tracking-widest flex items-center gap-1" aria-hidden="true">
                Read Article <span className="group-hover:translate-x-1 transition-transform">→</span>
              </span>
            </div>
          </footer>
        </div>
      </article>
    </Link>
  );
}
