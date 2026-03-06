import Link from "next/link";
import Image from "next/image";
import { formatDate, truncate } from "@/lib/utils";
import { Clock, Eye } from "lucide-react";
import type { Blog } from "@/types";

export default function BlogCard({ blog }: { blog: Blog }) {
  return (
    <article className="bg-white rounded-3xl border border-slate-100 overflow-hidden group hover:-translate-y-2 hover:shadow-2xl transition-all duration-500 flex flex-col h-full">
      {blog.coverImage && (
        <div className="relative aspect-[16/9] overflow-hidden bg-slate-100">
          <Image 
            src={blog.coverImage} 
            alt={blog.title} 
            fill 
            className="object-cover group-hover:scale-110 transition-transform duration-700"
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" 
          />
          {blog.aiApproved && (
            <span className="absolute top-3 left-3 bg-blue/90 text-white text-[10px] font-black px-2.5 py-1 rounded-full backdrop-blur-md shadow-lg border border-white/20">
              ✓ AI Verified
            </span>
          )}
        </div>
      )}
      
      <div className="p-6 flex flex-col flex-1">
        <div className="flex items-center gap-3 mb-4">
          <span className="bg-blue-soft text-blue text-[11px] font-black uppercase tracking-wider px-2.5 py-1 rounded-lg">
            {blog.category}
          </span>
          <span className="flex items-center gap-1.5 text-[11px] text-slate-400 font-bold uppercase tracking-tight">
            <Clock className="w-3 h-3 text-blue/60" /> {blog.readTime} min read
          </span>
        </div>

        {/* Forced Bold Title to match Article Page */}
        <h3 className="font-black text-slate-900 text-lg leading-tight mb-3 group-hover:text-blue transition-colors line-clamp-2">
          {blog.title}
        </h3>

        <p className="text-sm text-slate-500 leading-relaxed mb-6 line-clamp-2 flex-1">
          {blog.excerpt}
        </p>

        <div className="mt-auto pt-5 border-t border-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-full bg-blue-soft flex items-center justify-center text-[10px] font-black text-blue shadow-sm border border-white">
              {blog.authorName[0]}
            </div>
            <span className="text-xs font-bold text-slate-700">{blog.authorName}</span>
          </div>

          <div className="flex flex-col items-end gap-1">
             {/* UNIVERSAL DATE FIX: Prevents "Invalid Time" crash */}
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tighter">
              {formatDate(
                (blog.publishedAt as any)?.toDate?.() || 
                (blog.createdAt as any)?.toDate?.() || 
                blog.publishedAt || 
                blog.createdAt || 
                new Date()
              )}
            </span>
            <Link 
              href={`/blog/${blog.slug}`}
              className="text-[11px] font-black text-blue hover:text-navy uppercase tracking-widest flex items-center gap-1"
            >
              Read Article <span className="group-hover:translate-x-1 transition-transform">→</span>
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
