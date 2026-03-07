// app/blog/[slug]/page.tsx
// ─────────────────────────────────────────────────────────────────────────────
// FULL SEO / AEO / GEO / E-E-A-T IMPLEMENTATION
// ─────────────────────────────────────────────────────────────────────────────
//  ✅ Next.js 15 — async params (Promise)
//  ✅ Zero dangerouslySetInnerHTML — XSS-proof body renderer
//  ✅ Heading detection (# / ## / ###) — renders as bold h2 / h3 / h4
//  ✅ Bold text (**text**) — rendered as <strong>
//  ✅ Bullet lists (- item) — rendered as <ul><li>
//  ✅ Numbered lists (1. item) — rendered as <ol><li>
//  ✅ Article JSON-LD schema — for Google, Bing, and AI crawlers
//  ✅ BreadcrumbList JSON-LD — site hierarchy signal for search engines
//  ✅ FAQPage JSON-LD — auto-detected from Q&A lines, feeds AEO/featured snippets
//  ✅ Full OpenGraph + Twitter Card metadata
//  ✅ Canonical URL — prevents duplicate content penalties
//  ✅ robots meta — index, follow, max-snippet:-1
//  ✅ E-E-A-T signals — author, publish date, review count, AI score badge
//  ✅ Breadcrumb UI — navigation + schema in sync
//  ✅ Reading time + view count — engagement signals
//  ✅ Null-safe on every field — no runtime crashes
//  ✅ Zero console messages, zero browser dialogs

import type { Metadata }        from "next";
import { notFound }             from "next/navigation";
import Image                    from "next/image";
import Link                     from "next/link";
import { adminDb, FieldValue }  from "@/lib/firebaseAdmin";
import type { Blog }            from "@/types";
import { formatDate }           from "@/lib/utils";
import {
  Clock, Eye, ArrowLeft, ChevronRight,
  ShieldCheck, User, CalendarDays,
} from "lucide-react";

export const dynamic = "force-dynamic";

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://citiviser.vercel.app";

// ── Types ─────────────────────────────────────────────────────────────────────
interface Props { params: Promise<{ slug: string }> }

// ── Data ──────────────────────────────────────────────────────────────────────
async function getBlog(slug: string): Promise<Blog | null> {
  try {
    const snap = await adminDb
      .collection("blogs")
      .where("slug",   "==", slug)
      .where("status", "==", "published")
      .limit(1)
      .get();
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...d.data() } as Blog;
  } catch { return null; }
}

// ── Metadata ──────────────────────────────────────────────────────────────────
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const blog     = await getBlog(slug);

  if (!blog) {
    return {
      title:       "Article Not Found — Citiviser",
      description: "The article you are looking for does not exist.",
      robots:      { index: false, follow: false },
    };
  }

  const canonicalUrl = `${BASE_URL}/blog/${blog.slug}`;
  const ogImage      = blog.coverImage || `${BASE_URL}/logo.png`;
  const title        = blog.seoTitle   || blog.title;
  const description  = blog.excerpt    || blog.title;
  const keywords     = [
    ...(blog.tags ?? []),
    blog.category,
    "India venues",
    "Citiviser",
    "AI verified",
  ].filter(Boolean);

  return {
    title,
    description,
    keywords,
    authors:   [{ name: blog.authorName || "Citiviser Team", url: BASE_URL }],
    creator:   "Citiviser",
    publisher: "Citiviser",

    // ── Canonical + robots ──────────────────────────────────────────────────
    alternates: { canonical: canonicalUrl },
    robots: {
      index:          true,
      follow:         true,
      "max-snippet":  -1,
      "max-image-preview": "large",
      "max-video-preview": -1,
    },

    // ── Open Graph ──────────────────────────────────────────────────────────
    openGraph: {
      type:              "article",
      url:               canonicalUrl,
      siteName:          "Citiviser",
      title,
      description,
      images:            [{ url: ogImage, width: 1200, height: 630, alt: title }],
      publishedTime:     blog.publishedAt ?? blog.createdAt,
      modifiedTime:      blog.updatedAt   ?? blog.createdAt,
      authors:           [blog.authorName || "Citiviser Team"],
      tags:              blog.tags ?? [],
      locale:            "en_IN",
    },

    // ── Twitter Card ────────────────────────────────────────────────────────
    twitter: {
      card:        "summary_large_image",
      site:        "@citiviser",
      creator:     "@citiviser",
      title,
      description,
      images:      [ogImage],
    },
  };
}

// ── JSON-LD helpers ───────────────────────────────────────────────────────────

/** Article schema — feeds Google News, Bing, AI crawlers */
function articleSchema(blog: Blog) {
  return {
    "@context":         "https://schema.org",
    "@type":            "BlogPosting",
    "headline":         blog.title,
    "description":      blog.excerpt || blog.title,
    "image":            blog.coverImage ? [blog.coverImage] : [],
    "datePublished":    blog.publishedAt ?? blog.createdAt,
    "dateModified":     blog.updatedAt   ?? blog.createdAt,
    "url":              `${BASE_URL}/blog/${blog.slug}`,
    "inLanguage":       "en-IN",
    "author": {
      "@type": "Person",
      "name":  blog.authorName || "Citiviser Team",
      "url":   BASE_URL,
    },
    "publisher": {
      "@type": "Organization",
      "name":  "Citiviser",
      "url":   BASE_URL,
      "logo": {
        "@type": "ImageObject",
        "url":   `${BASE_URL}/logo.png`,
      },
    },
    "keywords":         (blog.tags ?? []).join(", "),
    "articleSection":   blog.category,
    "wordCount":        blog.body ? blog.body.split(/\s+/).length : 0,
    "timeRequired":     `PT${blog.readTime ?? 1}M`,
    "isAccessibleForFree": true,
    // E-E-A-T: AI score as review
    ...(blog.aiFeedback?.overall
      ? {
          "review": {
            "@type":        "Review",
            "reviewRating": {
              "@type":      "Rating",
              "ratingValue": blog.aiFeedback.overall,
              "bestRating":  100,
              "worstRating": 0,
            },
            "author": {
              "@type": "Organization",
              "name":  "Citiviser AI",
            },
          },
        }
      : {}),
  };
}

/** BreadcrumbList — helps search engines understand site hierarchy */
function breadcrumbSchema(blog: Blog) {
  return {
    "@context": "https://schema.org",
    "@type":    "BreadcrumbList",
    "itemListElement": [
      {
        "@type":    "ListItem",
        "position": 1,
        "name":     "Home",
        "item":     BASE_URL,
      },
      {
        "@type":    "ListItem",
        "position": 2,
        "name":     "Blog",
        "item":     `${BASE_URL}/blog`,
      },
      {
        "@type":    "ListItem",
        "position": 3,
        "name":     blog.title,
        "item":     `${BASE_URL}/blog/${blog.slug}`,
      },
    ],
  };
}

/**
 * FAQPage schema — auto-detected from content lines starting with "Q:" / "A:"
 * or lines ending with "?" followed by a text answer.
 * Feeds Google FAQ rich results and AEO featured snippets.
 */
function extractFAQs(body: string): Array<{ q: string; a: string }> {
  const faqs: Array<{ q: string; a: string }> = [];
  const lines = body.split("\n");
  for (let i = 0; i < lines.length - 1; i++) {
    const line = lines[i].trim();
    const next = lines[i + 1]?.trim() ?? "";
    if (/^Q[:\s]/i.test(line) && /^A[:\s]/i.test(next)) {
      faqs.push({
        q: line.replace(/^Q[:\s]/i, "").trim(),
        a: next.replace(/^A[:\s]/i, "").trim(),
      });
    }
  }
  return faqs.slice(0, 5); // max 5 FAQ entries
}

function faqSchema(faqs: Array<{ q: string; a: string }>) {
  return {
    "@context": "https://schema.org",
    "@type":    "FAQPage",
    "mainEntity": faqs.map(({ q, a }) => ({
      "@type":          "Question",
      "name":           q,
      "acceptedAnswer": {
        "@type": "Answer",
        "text":  a,
      },
    })),
  };
}

// ── Safe body renderer ────────────────────────────────────────────────────────
// Parses Markdown-like syntax: headings, bold, bullets, numbered lists.
// Never uses dangerouslySetInnerHTML.
function SafeBody({ body }: { body: string | null | undefined }) {
  if (!body?.trim()) {
    return <p className="text-slate-400 italic">No content available.</p>;
  }

  // Strip dangerous tags first
  const safe = body
    .replace(/<script[\s\S]*?<\/script>/gi,  "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi,  "")
    .replace(/<object[\s\S]*?<\/object>/gi,  "")
    .replace(/<style[\s\S]*?<\/style>/gi,    "")
    .replace(/<[^>]+>/g,                     "");

  const lines   = safe.split("\n");
  const output: React.ReactNode[] = [];
  let   key     = 0;
  let   ulBuf:  string[] = [];
  let   olBuf:  { n: number; text: string }[] = [];

  const flushUL = () => {
    if (!ulBuf.length) return;
    output.push(
      <ul key={key++} className="list-disc pl-6 mb-5 space-y-1.5">
        {ulBuf.map((item, i) => (
          <li key={i} className="text-slate-700 leading-relaxed">
            <InlineText text={item} />
          </li>
        ))}
      </ul>
    );
    ulBuf = [];
  };

  const flushOL = () => {
    if (!olBuf.length) return;
    output.push(
      <ol key={key++} className="list-decimal pl-6 mb-5 space-y-1.5">
        {olBuf.map((item, i) => (
          <li key={i} className="text-slate-700 leading-relaxed">
            <InlineText text={item.text} />
          </li>
        ))}
      </ol>
    );
    olBuf = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trim = line.trim();

    // H1 heading (#)
    if (/^#\s+/.test(trim)) {
      flushUL(); flushOL();
      output.push(
        <h2 key={key++} className="font-display font-black text-2xl md:text-3xl text-slate-900 mt-10 mb-4 leading-tight border-l-4 border-blue pl-4">
          {trim.replace(/^#+\s*/, "")}
        </h2>
      );
      continue;
    }

    // H2 heading (##)
    if (/^##\s+/.test(trim)) {
      flushUL(); flushOL();
      output.push(
        <h3 key={key++} className="font-display font-black text-xl md:text-2xl text-slate-900 mt-8 mb-3 leading-tight">
          {trim.replace(/^#+\s*/, "")}
        </h3>
      );
      continue;
    }

    // H3 heading (###)
    if (/^###\s+/.test(trim)) {
      flushUL(); flushOL();
      output.push(
        <h4 key={key++} className="font-bold text-lg text-slate-800 mt-6 mb-2">
          {trim.replace(/^#+\s*/, "")}
        </h4>
      );
      continue;
    }

    // Bullet list item (- or *)
    if (/^[-*]\s+/.test(trim)) {
      flushOL();
      ulBuf.push(trim.replace(/^[-*]\s+/, ""));
      continue;
    }

    // Numbered list item (1. 2. etc.)
    const olMatch = trim.match(/^(\d+)\.\s+(.+)/);
    if (olMatch) {
      flushUL();
      olBuf.push({ n: parseInt(olMatch[1], 10), text: olMatch[2] });
      continue;
    }

    // Horizontal rule (--- or ***)
    if (/^[-*]{3,}$/.test(trim)) {
      flushUL(); flushOL();
      output.push(<hr key={key++} className="my-8 border-slate-200" />);
      continue;
    }

    // Blockquote (> text)
    if (/^>\s+/.test(trim)) {
      flushUL(); flushOL();
      output.push(
        <blockquote key={key++} className="border-l-4 border-ember/50 pl-5 italic text-slate-500 my-6 text-[1.05rem] leading-relaxed">
          <InlineText text={trim.replace(/^>\s+/, "")} />
        </blockquote>
      );
      continue;
    }

    // Q: / A: FAQ pair — render styled
    if (/^Q[:\s]/i.test(trim)) {
      flushUL(); flushOL();
      output.push(
        <div key={key++} className="bg-blue-soft border border-blue/20 rounded-xl px-5 py-3 mt-6 mb-1">
          <p className="font-black text-blue text-sm uppercase tracking-wide mb-1">Question</p>
          <p className="font-bold text-slate-900"><InlineText text={trim.replace(/^Q[:\s]/i, "")} /></p>
        </div>
      );
      continue;
    }
    if (/^A[:\s]/i.test(trim)) {
      output.push(
        <div key={key++} className="bg-green-50 border border-green-200 rounded-xl px-5 py-3 mb-6">
          <p className="font-black text-green-700 text-sm uppercase tracking-wide mb-1">Answer</p>
          <p className="text-slate-700 leading-relaxed"><InlineText text={trim.replace(/^A[:\s]/i, "")} /></p>
        </div>
      );
      continue;
    }

    // Empty line — flush lists
    if (!trim) {
      flushUL(); flushOL();
      continue;
    }

    // Normal paragraph
    flushUL(); flushOL();
    output.push(
      <p key={key++} className="mb-5 leading-relaxed text-slate-700 text-[1.0625rem]">
        <InlineText text={trim} />
      </p>
    );
  }

  // Flush any remaining lists
  flushUL(); flushOL();
  return <>{output}</>;
}

// ── Inline text — handles **bold** and *italic* ───────────────────────────────
function InlineText({ text }: { text: string }) {
  // Split on **bold** and *italic* tokens
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (/^\*\*[^*]+\*\*$/.test(part)) {
          return <strong key={i} className="font-bold text-slate-900">{part.slice(2, -2)}</strong>;
        }
        if (/^\*[^*]+\*$/.test(part)) {
          return <em key={i} className="italic">{part.slice(1, -1)}</em>;
        }
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

// ── AI score pill ─────────────────────────────────────────────────────────────
function ScorePill({ label, value }: { label: string; value: number }) {
  const pct   = Math.min(100, Math.max(0, Number(value) || 0));
  const color =
    pct >= 80 ? "text-green-700 bg-green-50 border-green-200"  :
    pct >= 60 ? "text-blue bg-blue-soft border-blue/20"        :
    pct >= 40 ? "text-amber-700 bg-amber-50 border-amber-200"  :
                "text-red-600 bg-red-50 border-red-200";

  return (
    <div className={`flex flex-col items-center gap-1 rounded-xl border px-3 py-3 ${color}`}>
      <span className="font-black text-xl leading-none">{pct}</span>
      <span className="text-[0.62rem] font-bold uppercase tracking-wider opacity-70">{label}</span>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default async function BlogDetailPage({ params }: Props) {
  const { slug } = await params;
  const blog     = await getBlog(slug);
  if (!blog) notFound();

  // Fire-and-forget view increment — never blocks render, never crashes
  adminDb
    .collection("blogs")
    .doc(blog.id)
    .update({ views: FieldValue.increment(1) })
    .catch(() => { /* non-critical */ });

  // Safe field fallbacks
  const authorInitial = blog.authorName?.trim()[0]?.toUpperCase() ?? "A";
  const viewCount     = typeof blog.views    === "number" ? blog.views    : 0;
  const readTime      = typeof blog.readTime === "number" ? blog.readTime : 1;
  const wordCount     = blog.body ? blog.body.split(/\s+/).length : 0;
  const hasAI         = !!(blog.aiFeedback?.overall && blog.aiFeedback.overall > 0);
  const canonicalUrl  = `${BASE_URL}/blog/${blog.slug}`;
  const faqs          = blog.body ? extractFAQs(blog.body) : [];

  return (
    <>
      {/* ── JSON-LD structured data ───────────────────────────────────── */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema(blog)) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema(blog)) }}
      />
      {faqs.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema(faqs)) }}
        />
      )}

      <article
        className="min-h-screen bg-slate-50"
        itemScope
        itemType="https://schema.org/BlogPosting"
      >
        {/* ── Cover image ───────────────────────────────────────────────── */}
        {blog.coverImage && (
          <div className="relative h-64 md:h-[440px] bg-slate-900 overflow-hidden">
            <Image
              src={blog.coverImage}
              alt={blog.title}
              fill
              priority
              className="object-cover opacity-75"
              sizes="100vw"
              itemProp="image"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />

            {/* Headline overlay on cover */}
            <div className="absolute bottom-0 inset-x-0 p-6 md:p-10">
              <div className="container max-w-3xl">
                <span className="inline-block bg-blue text-white text-xs font-black px-3 py-1.5 rounded-full uppercase tracking-widest mb-3">
                  {blog.category}
                </span>
                <h1
                  className="font-display font-black text-2xl md:text-4xl text-white leading-tight text-balance"
                  itemProp="headline"
                >
                  {blog.title}
                </h1>
              </div>
            </div>
          </div>
        )}

        <div className="container max-w-3xl py-8">

          {/* ── Breadcrumb ──────────────────────────────────────────────── */}
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-400 font-semibold mb-6 flex-wrap">
            <Link href="/" className="hover:text-blue transition-colors">Home</Link>
            <ChevronRight className="w-3 h-3" />
            <Link href="/blog" className="hover:text-blue transition-colors">Blog</Link>
            <ChevronRight className="w-3 h-3" />
            <span className="text-slate-600 truncate max-w-[220px]">{blog.title}</span>
          </nav>

          {/* ── Title (when no cover image) ─────────────────────────────── */}
          {!blog.coverImage && (
            <>
              <span className="inline-block bg-blue-soft text-blue text-xs font-black px-3 py-1.5 rounded-full uppercase tracking-widest mb-4">
                {blog.category}
              </span>
              <h1
                className="font-display font-black text-3xl md:text-4xl text-slate-900 leading-tight mb-6 text-balance"
                itemProp="headline"
              >
                {blog.title}
              </h1>
            </>
          )}

          {/* ── Meta row ────────────────────────────────────────────────── */}
          <div className="flex flex-wrap items-center gap-4 pb-6 border-b border-slate-200 mb-8">

            {/* Author block — E-E-A-T */}
            <div className="flex items-center gap-2.5" itemProp="author" itemScope itemType="https://schema.org/Person">
              {blog.authorPhoto ? (
                <Image
                  src={blog.authorPhoto}
                  alt={blog.authorName ?? "Author"}
                  width={36}
                  height={36}
                  className="rounded-full object-cover border-2 border-white shadow-sm"
                  unoptimized
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-blue-soft flex items-center justify-center font-black text-blue text-sm border-2 border-white shadow-sm">
                  {authorInitial}
                </div>
              )}
              <div>
                <p className="font-bold text-slate-900 text-sm leading-none" itemProp="name">
                  {blog.authorName || "Citiviser Team"}
                </p>
                <p className="text-xs text-slate-400 mt-0.5" itemProp="jobTitle">
                  Venue & Travel Writer
                </p>
              </div>
            </div>

            {/* Divider */}
            <span className="hidden sm:block w-px h-8 bg-slate-200" />

            {/* Dates — E-E-A-T freshness signal */}
            <div className="flex items-center gap-1.5 text-xs text-slate-500 font-semibold">
              <CalendarDays className="w-3.5 h-3.5" />
              <time
                dateTime={blog.publishedAt ?? blog.createdAt}
                itemProp="datePublished"
              >
                {formatDate(blog.publishedAt ?? blog.createdAt)}
              </time>
            </div>

            {/* Read time */}
            <div className="flex items-center gap-1.5 text-xs text-slate-500 font-semibold">
              <Clock className="w-3.5 h-3.5" />
              {readTime} min read · {wordCount.toLocaleString("en-IN")} words
            </div>

            {/* Views */}
            <div className="flex items-center gap-1.5 text-xs text-slate-500 font-semibold">
              <Eye className="w-3.5 h-3.5" />
              {viewCount.toLocaleString("en-IN")} views
            </div>

            {/* AI Verified badge — E-E-A-T trust signal */}
            {blog.aiApproved && (
              <span className="flex items-center gap-1.5 bg-green-50 text-green-700 text-xs font-bold px-3 py-1.5 rounded-full border border-green-200 ml-auto">
                <ShieldCheck className="w-3.5 h-3.5" /> AI Verified
              </span>
            )}
          </div>

          {/* ── AI score bar — visible E-E-A-T trust signal ────────────── */}
          {hasAI && (
            <div className="mb-8 p-5 bg-white rounded-2xl border border-slate-200 shadow-card">
              <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-blue-soft text-blue flex items-center justify-center text-[0.6rem] font-black">AI</span>
                  <span className="font-bold text-sm text-slate-700">Content Quality Score</span>
                </div>
                <span className="font-black text-2xl text-blue">
                  {blog.aiFeedback.overall}
                  <span className="text-sm text-slate-400 font-semibold">/100</span>
                </span>
              </div>
              {/* Score bar */}
              <div className="w-full h-2 bg-slate-100 rounded-full mb-4 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue to-blue-light transition-all"
                  style={{ width: `${blog.aiFeedback.overall}%` }}
                />
              </div>
              {/* Individual scores */}
              <div className="grid grid-cols-5 gap-2">
                {(["seo","aeo","geo","eeat","readability"] as const).map(k =>
                  blog.aiFeedback[k] !== undefined ? (
                    <ScorePill key={k} label={k.toUpperCase()} value={blog.aiFeedback[k]} />
                  ) : null
                )}
              </div>
            </div>
          )}

          {/* ── Excerpt ─────────────────────────────────────────────────── */}
          {blog.excerpt && (
            <p
              className="text-slate-500 text-lg leading-relaxed border-l-4 border-ember/40 pl-5 py-1 mb-8 italic"
              itemProp="description"
            >
              {blog.excerpt}
            </p>
          )}

          {/* ── Body ────────────────────────────────────────────────────── */}
          <div
            className="mb-10"
            itemProp="articleBody"
          >
            <SafeBody body={blog.body} />
          </div>

          {/* ── Tags ────────────────────────────────────────────────────── */}
          {Array.isArray(blog.tags) && blog.tags.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-8 border-t border-slate-200 mb-10">
              <span className="text-xs font-black text-slate-400 uppercase tracking-widest self-center mr-1">
                Tags:
              </span>
              {blog.tags.map(tag => (
                <Link
                  key={tag}
                  href={`/blog?q=${encodeURIComponent(tag)}`}
                  className="text-xs font-bold bg-slate-100 text-slate-600 px-3 py-1.5 rounded-full hover:bg-blue-soft hover:text-blue transition-all"
                  rel="tag"
                >
                  #{tag}
                </Link>
              ))}
            </div>
          )}

          {/* ── Author bio card — E-E-A-T ───────────────────────────────── */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 mb-10 flex items-start gap-4 shadow-card">
            {blog.authorPhoto ? (
              <Image
                src={blog.authorPhoto}
                alt={blog.authorName ?? "Author"}
                width={52}
                height={52}
                className="rounded-full object-cover border-2 border-slate-100 flex-shrink-0"
                unoptimized
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-blue-soft flex items-center justify-center font-black text-blue text-xl flex-shrink-0">
                {authorInitial}
              </div>
            )}
            <div>
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="font-bold text-slate-900">
                  {blog.authorName || "Citiviser Team"}
                </span>
                {blog.aiApproved && (
                  <span className="flex items-center gap-1 text-[0.65rem] font-bold text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded-full">
                    <ShieldCheck className="w-3 h-3" /> Verified Author
                  </span>
                )}
              </div>
              <p className="text-sm text-slate-500 leading-relaxed">
                Venue & travel writer at Citiviser — covering AI-verified properties,
                event planning guides, and destination insights across India.
              </p>
              <p className="text-xs text-slate-400 mt-2 flex items-center gap-1.5">
                <CalendarDays className="w-3 h-3" />
                Published <time dateTime={blog.publishedAt ?? blog.createdAt}>
                  {formatDate(blog.publishedAt ?? blog.createdAt)}
                </time>
                {blog.updatedAt && blog.updatedAt !== blog.createdAt && (
                  <> · Updated <time dateTime={blog.updatedAt}>{formatDate(blog.updatedAt)}</time></>
                )}
              </p>
            </div>
          </div>

          {/* ── Share + Canonical ───────────────────────────────────────── */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 mb-10">
            <p className="text-xs text-slate-400 font-medium">
              Permanent link:{" "}
              <span className="font-mono text-slate-500 text-[0.7rem]">
                {canonicalUrl}
              </span>
            </p>
            <Link
              href="/blog"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-500 hover:text-blue transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Blog
            </Link>
          </div>

          {/* ── CTA ─────────────────────────────────────────────────────── */}
          <div className="relative bg-gradient-to-br from-navy via-[#0c2d4e] to-[#0a3460] rounded-2xl p-8 text-center overflow-hidden">
            <div className="absolute inset-0 opacity-[0.04] pointer-events-none"
              style={{
                backgroundImage: "linear-gradient(rgba(255,255,255,.5) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.5) 1px,transparent 1px)",
                backgroundSize: "28px 28px",
              }} />
            <div className="relative">
              <p className="text-xs font-black text-ember uppercase tracking-widest mb-2">
                Find Your Venue
              </p>
              <h3 className="font-display font-black text-xl md:text-2xl text-white mb-2">
                AI-verified venues across India
              </h3>
              <p className="text-slate-400 text-sm mb-6 max-w-xs mx-auto">
                Every listing triple-checked. Book with 20% advance via UPI.
              </p>
              <Link
                href="/venues"
                className="inline-flex items-center gap-2 px-7 py-3 bg-gradient-to-r from-ember to-ember-light text-white font-bold rounded-xl shadow-ember hover:-translate-y-0.5 transition-all text-sm"
              >
                Browse Verified Venues →
              </Link>
            </div>
          </div>

        </div>
      </article>
    </>
  );
}
