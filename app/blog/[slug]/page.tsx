import type { Metadata }  from "next";
import { notFound }        from "next/navigation";
import Image               from "next/image";
import Link                from "next/link";
import { adminDb, FieldValue } from "@/lib/firebaseAdmin";
import type { Blog }       from "@/types";
import { formatDate }      from "@/lib/utils";
import { Clock, ArrowLeft, Calendar, Share2 } from "lucide-react";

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
  } catch { 
    return null; 
  }
}

// ── 1. METADATA GENERATOR (Runs completely separate from the page UI) ──
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const blog = await getBlog(slug);
  
  if (!blog) return { title: "Article Not Found" };
  
  const seoTitle = blog.seoTitle || blog.title || "Citiviser Expert Guide";
  const seoDesc = blog.excerpt || "Read the latest expert venue guide on Citiviser.";
  const url = `https://citiviser.vercel.app/blog/${slug}`;

  return {
    title: seoTitle,
    description: seoDesc,
    keywords: blog.tags || ["venue booking", "Citiviser", "events"],
    alternates: { canonical: url },
    openGraph: {
      title: seoTitle,
      description: seoDesc,
      url,
      images: blog.coverImage ? [{ url: blog.coverImage }] : [],
      type: "article",
      publishedTime: blog.publishedAt || blog.createdAt,
      authors: [blog.authorName || "Citiviser"],
    },
    twitter: {
      card: "summary_large_image",
      title: seoTitle,
      description: seoDesc,
      images: blog.coverImage ? [blog.coverImage] : [],
    },
  };
}

// ── 2. MAIN PAGE COMPONENT ──
export default async function BlogDetailPage({ params }: Props) {
  const { slug } = await params;
  const blog = await getBlog(slug);
  
  if (!blog) notFound();

  // Increment view count safely
  try {
    await adminDb.collection("blogs").doc(blog.id).update({
      views: FieldValue.increment(1),
    });
  } catch { /* non-critical */ }

  // 🛡️ SAFE FALLBACKS (Prevents crashes if database fields are missing)
  const authorName = blog.authorName || "Citiviser Team";
  const authorInitial = authorName.charAt(0).toUpperCase();
  const safeBody = blog.body || "";
  const safeTags = Array.isArray(blog.tags) ? blog.tags : [];
  const safeDate = blog.publishedAt || blog.createdAt || new Date().toISOString();
  
  // 🚨 THE FIX: Variables are explicitly defined here so the JSX below can read them!
  const displayTitle = blog.seoTitle || blog.title || "Citiviser Expert Guide";
  const shareUrl = `https://citiviser.vercel.app/blog/${slug}`;
  const shareText = encodeURIComponent(`${displayTitle} - Read more at: ${shareUrl}`);

  // Google Rich Snippet JSON-LD
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: displayTitle,
    description: blog.excerpt || "",
    image: blog.coverImage ? [blog.coverImage] : [],
    datePublished: safeDate,
    dateModified: blog.updatedAt || safeDate,
    author: [{ "@type": "Person", name: authorName }]
  };

  return (
    <article className="min-h-screen bg-white">
      {/* Inject JSON-LD Schema directly into the page */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* Cover image */}
      {blog.coverImage && (
        <div className="relative h-[40vh] md:h-[50vh] bg-slate-900 overflow-hidden">
          <Image 
            src={blog.coverImage} 
            alt={displayTitle} 
            fill 
            className="object-cover opacity-85"
            sizes="100vw" 
            priority 
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
        </div>
      )}

      <div className="container max-w-3xl py-10 px-4 -mt-10 relative z-10">
        <Link href="/blog" className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-100 md:text-slate-500 hover:text-white md:hover:text-blue-600 transition-colors mb-6 drop-shadow-md md:drop-shadow-none">
          <ArrowLeft className="w-4 h-4" /> Back to Guides
        </Link>

        {/* Content Wrapper */}
        <div className="bg-white md:bg-transparent rounded-3xl md:rounded-none p-6 md:p-0 shadow-xl md:shadow-none border border-slate-100 md:border-none">
          
          {/* Meta */}
          <div className="flex flex-wrap items-center gap-3 mb-6">
            <span className="bg-blue-50 text-blue-600 text-xs font-bold px-4 py-1.5 rounded-full uppercase tracking-wider">
              {blog.category || "General"}
            </span>
            {blog.aiApproved && (
              <span className="bg-green-50 text-green-700 text-xs font-bold px-4 py-1.5 rounded-full">✓ AI Verified</span>
            )}
            <span className="flex items-center gap-1.5 text-xs text-slate-400 font-bold ml-auto">
              <Clock className="w-3.5 h-3.5" /> {blog.readTime || 1} min read
            </span>
          </div>

          <h1 className="font-display font-black text-3xl md:text-5xl text-slate-900 leading-[1.15] mb-6 text-balance tracking-tight">
            {displayTitle}
          </h1>

          {/* Author Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-8 border-b border-slate-100 mb-8">
            <div className="flex items-center gap-3">
              {blog.authorPhoto ? (
                <Image src={blog.authorPhoto} alt={authorName} width={44} height={44} className="rounded-full object-cover border-2 border-slate-100" />
              ) : (
                <div className="w-11 h-11 rounded-full bg-blue-50 flex items-center justify-center font-black text-blue-600 text-lg flex-shrink-0 border-2 border-blue-100">
                  {authorInitial}
                </div>
              )}
              <div>
                <p className="font-bold text-slate-900">{authorName}</p>
                <div className="flex items-center gap-2 text-xs text-slate-500 font-medium mt-0.5">
                  <Calendar className="w-3 h-3" />
                  {formatDate(safeDate)} · {blog.views || 0} views
                </div>
              </div>
            </div>

            {/* AI Score & Share */}
            <div className="flex items-center gap-3">
              {blog.aiFeedback && blog.aiFeedback.overall > 0 && (
                <div className="bg-slate-50 border border-slate-100 rounded-xl px-4 py-2 text-center">
                  <p className="text-[9px] text-slate-400 font-black uppercase tracking-widest">Trust Score</p>
                  <p className="font-black text-blue-600 text-sm">{blog.aiFeedback.overall}/100</p>
                </div>
              )}
              {/* Native Web Share Button - Bug Fixed Here! */}
              <a href={`whatsapp://send?text=${shareText}`} className="md:hidden flex items-center justify-center w-10 h-10 bg-green-50 text-green-600 rounded-xl hover:bg-green-100 transition-colors">
                <Share2 className="w-4 h-4" />
              </a>
            </div>
          </div>

          {/* Body */}
          <div className="prose prose-lg prose-slate max-w-none text-slate-700 leading-relaxed font-medium prose-headings:font-black prose-headings:tracking-tight prose-a:text-blue-600">
            {safeBody
              .replace(/<script[\s\S]*?<\/script>/gi, "")
              .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
              .replace(/<object[\s\S]*?<\/object>/gi, "")
              .split(/\n{2,}/)
              .map((para, i) => {
                const cleaned = para.replace(/<[^>]+>/g, "").trim();
                return cleaned ? <p key={i}>{cleaned}</p> : null;
              })}
          </div>

          {/* Tags */}
          {safeTags.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-12 pt-8 border-t border-slate-100">
              {safeTags.map((t: string) => (
                <Link key={t} href={`/blog?q=${t}`}
                  className="text-xs font-bold bg-slate-50 text-slate-500 px-4 py-2 rounded-full hover:bg-blue-600 hover:text-white transition-all border border-slate-100 hover:border-blue-600">
                  #{t}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </article>
  );
    }
                
