import type { Metadata }  from "next";
import { notFound }        from "next/navigation";
import Image               from "next/image";
import Link                from "next/link";
import { adminDb, FieldValue } from "@/lib/firebaseAdmin";
import type { Blog }       from "@/types";
import { formatDate }      from "@/lib/utils";
import { Clock, ArrowLeft } from "lucide-react";

export const dynamic = "force-dynamic";

interface Props { params: Promise<{ slug: string }> }

async function getBlog(slug: string): Promise<Blog | null> {
  try {
    const snap = await adminDb
      .collection("blogs")
      .where("slug", "==", slug)
      .where("status", "==", "published")
      .limit(1)
      .get();
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...d.data() } as Blog;
  } catch (error) {
    console.error("FIREBASE CRASH DETECTED:", error);
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const blog = await getBlog(slug);
  if (!blog) return { title: "Article Not Found" };
  return {
    title: blog.seoTitle || blog.title,
    description: blog.excerpt,
    keywords: blog.tags,
    openGraph: {
      title: blog.seoTitle || blog.title,
      description: blog.excerpt,
      images: blog.coverImage ? [blog.coverImage] : [],
      type: "article",
    },
  };
}

export default async function BlogDetailPage({ params }: Props) {
  const { slug } = await params;
  const blog = await getBlog(slug);
  if (!blog) notFound();

  try {
    await adminDb.collection("blogs").doc(blog.id).update({
      views: FieldValue.increment(1),
    });
  } catch { /* non-critical */ }

  return (
    <article className="min-h-screen">
      {/* Cover image */}
      {blog.coverImage && (
        <div className="relative h-64 md:h-96 bg-slate-900 overflow-hidden">
          <Image 
            src={blog.coverImage} 
            alt={blog.title} 
            fill 
            className="object-cover opacity-85" 
            sizes="100vw" 
            priority 
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent" />
        </div>
      )}

      <div className="container max-w-3xl py-10">
        <Link href="/blog" className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-500 hover:text-blue transition-colors mb-6">
          <ArrowLeft className="w-4 h-4" /> Back to Blog
        </Link>

        {/* Meta tags */}
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <span className="bg-blue-soft text-blue text-xs font-bold px-3 py-1 rounded-full">{blog.category}</span>
          {blog.aiApproved && <span className="bg-green-50 text-green-700 text-xs font-bold px-3 py-1 rounded-full">✓ AI Verified</span>}
          <span className="flex items-center gap-1 text-xs text-slate-400 font-semibold">
            <Clock className="w-3 h-3" /> {blog.readTime} min read
          </span>
        </div>

        <h1 className="font-display font-black text-3xl md:text-4xl text-slate-900 leading-tight mb-4 text-balance">
          {blog.title}
        </h1>

        {/* Author info */}
        <div className="flex items-center gap-3 pb-6 border-b border-slate-200 mb-8">
          <div className="w-10 h-10 rounded-full bg-blue-soft flex items-center justify-center font-black text-blue text-sm flex-shrink-0">
            {blog.authorName[0]}
          </div>
          <div>
            <p className="font-bold text-slate-900 text-sm">{blog.authorName}</p>
            <p className="text-xs text-slate-400">
              {formatDate((blog.publishedAt as any)?.toDate?.() || (blog.createdAt as any)?.toDate?.() || blog.publishedAt || blog.createdAt || new Date())} · {blog.views} views
            </p>
          </div>
          {blog.aiFeedback?.overall > 0 && (
            <div className="ml-auto bg-slate-50 rounded-xl px-3 py-2 text-center">
              <p className="text-xs text-slate-400 font-semibold">AI Score</p>
              <p className="font-black text-blue">{blog.aiFeedback.overall}/100</p>
            </div>
          )}
        </div>

        {/* The Body with forced Global Selector styling */}
        <div 
          className="prose prose-slate max-w-none text-slate-700 leading-relaxed 
            [&_h2]:font-black [&_h2]:text-slate-900 [&_h2]:text-2xl [&_h2]:mt-10 [&_h2]:mb-4 [&_h2]:block
            [&_h3]:font-black [&_h3]:text-slate-900 [&_h3]:text-xl [&_h3]:mt-8 [&_h3]:mb-3
            [&_p]:mb-6 [&_strong]:text-slate-900 [&_strong]:font-bold" 
          dangerouslySetInnerHTML={{ __html: blog.body }} 
        />

        {/* Tags list */}
        {blog.tags?.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-10 pt-6 border-t border-slate-200">
            {blog.tags.map(t => (
              <Link key={t} href={`/blog?q=${t}`} className="text-xs font-bold bg-slate-100 text-slate-600 px-3 py-1.5 rounded-full hover:bg-blue-soft hover:text-blue transition-all">
                #{t}
              </Link>
            ))}
          </div>
        )}

        {/* AI Content Scores */}
        {blog.aiFeedback && blog.aiFeedback.overall > 0 && (
          <div className="mt-8 p-5 bg-slate-50 rounded-2xl border border-slate-200">
            <h3 className="font-bold text-sm text-slate-700 mb-3">AI Content Scores</h3>
            <div className="grid grid-cols-3 gap-3">
              {Object.entries(blog.aiFeedback).filter(([k]) => k !== "overall").map(([k, v]) => (
                <div key={k} className="text-center">
                  <div className="font-black text-lg text-blue">{v as any}</div>
                  <div className="text-xs text-slate-500 font-semibold uppercase tracking-wide">{k}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </article>
  );
      }
          
