import Link from "next/link";
import Image from "next/image";
import { formatDate } from "@/lib/utils";
import { Clock, ShieldCheck } from "lucide-react";
import type { Blog } from "@/types";

// 🌟 THE RANK ENGINE IMPORT
import { generateVoiceProps } from "@/lib/rankEngine";

// ── Bulletproof Date Helper ──
function getSafeDate(val: any): string {
  if (!val) return new Date().toISOString();
  if (val.toDate && typeof val.toDate === 'function') return val.toDate().toISOString();
  const d = new Date(val);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

export default function BlogCard({ blog }: { blog: Blog }) {
  const safeDate = getSafeDate(blog.publishedAt || blog.createdAt);
  const authorName = blog.authorName || "Citiviser Team";
  const authorInitial = authorName.charAt(0).toUpperCase();

  return (
    // 1. TECHNICAL SEO & ASO + 6. VEO & CRO
    // Mobile-first tap target wrapping the entire card. VEO props for Siri/Screen readers.
    <Link 
      href={`/blog/${blog.slug}`} 
      className="group block h-full focus:outline-none focus:ring-2 focus:ring-blue focus:ring-offset-2 rounded-3xl"
      {...generateVoiceProps("Read article", blog.title)}
    >
      {/* 2. SEO, AEO & GEO + 4. SSO (Semantic Search) */}
      // Microdata tags (itemScope, itemType) tell LLMs exactly what this DOM node is.
      <article 
        className="bg-white rounded-3xl border border-slate-100 overflow-hidden hover:-translate-y-2 hover:shadow-2xl transition-all duration-500 flex flex-col h-full cursor-pointer will-change-transform"
        itemScope 
        itemType="https://schema.org/BlogPosting"
      >
        {/* 5. VSO (Visual Search) & MO (Mobile Optimization) */}
        {blog.coverImage && (
          <div className="relative aspect-[16/9] overflow-hidden bg-slate-100">
            <Image 
              src={blog.coverImage} 
              alt={`Cover image for ${blog.title}`} 
              fill 
              className="object-cover group-hover:scale-110 transition-transform duration-700 ease-out"
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" 
              unoptimized // User-specified fix for Vercel AI image timeouts
              loading="lazy" // 7. GHO (Green Hosting) - Saves bandwidth offscreen
              itemProp="image"
            />
            {/* 3. EEAT (Trust Signals) */}
            {blog.aiApproved && (
              <span 
                className="absolute top-3 left-3 bg-blue/90 text-white text-[10px] font-black px-2.5 py-1 rounded-full backdrop-blur-md shadow-lg border border-white/20 flex items-center gap-1"
                aria-label="Content is AI Verified for Accuracy"
              >
                <ShieldCheck className="w-3 h-3" /> AI Verified
              </span>
            )}
          </div>
        )}
        
        <div className="p-6 flex flex-col flex-1">
          <header className="mb-3">
            <div className="flex items-center gap-3 mb-4">
              {/* 4. PROGRAMMATIC SEO */}
              <span 
                className="bg-blue-soft text-blue text-[11px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg"
                itemProp="articleSection"
              >
                {blog.category}
              </span>
              <span className="flex items-center gap-1.5 text-[11px] text-slate-400 font-bold uppercase tracking-tight">
                <Clock className="w-3 h-3 text-blue/60" aria-hidden="true" /> 
                <span itemProp="timeRequired">{blog.readTime || 1} min read</span>
              </span>
            </div>

            {/* 2. SEO & AEO (Headline Extraction) */}
            <h3 
              className="font-black text-slate-900 text-lg leading-tight group-hover:text-blue transition-colors line-clamp-2"
              itemProp="headline"
            >
              {blog.title}
            </h3>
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
              <div className="w-7 h-7 rounded-full bg-blue-soft flex items-center justify-center text-[10px] font-black text-blue shadow-sm border border-white" aria-hidden="true">
                {authorInitial}
              </div>
              <span className="text-xs font-bold text-slate-700" itemProp="name">{authorName}</span>
            </div>

            <div className="flex flex-col items-end gap-1">
              {/* 1. TECHNICAL SEO (Valid DateTime format for parsers) */}
              <time 
                dateTime={safeDate} 
                className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter"
                itemProp="datePublished"
              >
                {formatDate(safeDate)}
              </time>
              {/* 6. CRO (High converting micro-interaction) */}
              <span className="text-[11px] font-black text-blue group-hover:text-navy uppercase tracking-widest flex items-center gap-1" aria-hidden="true">
                Read Article <span className="group-hover:translate-x-1 transition-transform">→</span>
              </span>
            </div>
          </footer>
        </div>
      </article>
    </Link>
  );
}
