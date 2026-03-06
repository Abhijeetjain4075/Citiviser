import Link          from "next/link";
import Image         from "next/image";
import type { Blog }  from "@/types";
import { formatDate, truncate } from "@/lib/utils";
import { Clock }     from "lucide-react";

export default function BlogCard({ blog }: { blog: Blog }) {
  return (
    <article className="bg-white rounded-2xl border border-slate-200 overflow-hidden group hover:-translate-y-1 hover:shadow-card-hover transition-all duration-300">
      {blog.coverImage && (
        <div className="relative aspect-[16/9] overflow-hidden">
          <Image src={blog.coverImage} alt={blog.title} fill className="object-cover group-hover:scale-105 transition-transform duration-500"
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" />
          {blog.aiApproved && (
            <span className="absolute top-2.5 left-2.5 bg-blue/90 text-white text-[0.6rem] font-black px-2 py-0.5 rounded-full backdrop-blur-sm">
              ✓ AI Verified
            </span>
          )}
        </div>
      )}
      <div className="p-5">
        <div className="flex items-center gap-2 mb-2.5">
          <span className="bg-blue-soft text-blue text-[0.65rem] font-bold px-2 py-0.5 rounded-full">{blog.category}</span>
          <span className="flex items-center gap-1 text-xs text-slate-400 font-semibold">
            <Clock className="w-3 h-3" /> {blog.readTime}m read
          </span>
        </div>
        <h3 className="font-bold text-slate-900 text-base leading-snug mb-2 group-hover:text-blue transition-colors">
          {truncate(blog.title, 70)}
        </h3>
        <p className="text-sm text-slate-500 leading-relaxed mb-4">{truncate(blog.excerpt, 120)}</p>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-full bg-blue-soft flex items-center justify-center text-xs font-bold text-blue">
              {blog.authorName[0]}
            </div>
            <span className="text-xs font-semibold text-slate-600">{blog.authorName}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-400">{formatDate(blog.publishedAt ?? blog.createdAt)}</span>
            <Link href={`/blog/${blog.slug}`}
              className="text-xs font-bold text-blue hover:underline">
              Read →
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
