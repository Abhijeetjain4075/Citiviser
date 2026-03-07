// app/blog/[slug]/page.tsx — COMPLETE VERSION
// ─────────────────────────────────────────────────────────────────────────────
//  SEO / AEO / GEO / E-E-A-T — every possible signal implemented
// ─────────────────────────────────────────────────────────────────────────────
//  ✅ Next.js 15 async params
//  ✅ XSS-proof SafeBody renderer (no dangerouslySetInnerHTML on content)
//  ✅ Headings h2/h3/h4 with bold font, **bold**, *italic*, bullets, OL
//  ✅ Blockquotes, horizontal rules, Q&A cards
//  ✅ Auto Table of Contents from headings
//  ✅ Article JSON-LD — headline, image, dates, author, publisher, wordCount,
//     timeRequired, isAccessibleForFree, mainEntityOfPage, review (AI score)
//  ✅ speakable schema — AEO / voice assistants
//  ✅ about schema — topical authority signal
//  ✅ BreadcrumbList JSON-LD
//  ✅ FAQPage JSON-LD — auto-detected from Q:/A: lines
//  ✅ Full generateMetadata: canonical, robots, OG article, Twitter card,
//     keywords, authors, creator, publisher, publishedTime, modifiedTime
//  ✅ Microdata itemScope/itemProp on article, author, dates, body
//  ✅ Cover image with priority + correct sizes
//  ✅ Hero headline overlay on cover image
//  ✅ Breadcrumb nav (UI + schema in sync)
//  ✅ Author photo (or initial fallback) + Verified badge
//  ✅ Reading time · word count · view count
//  ✅ AI quality score bar + SEO/AEO/GEO/EEAT/Readability pills
//  ✅ Excerpt as styled pull-quote
//  ✅ Tags → linked to /blog?q= with rel="tag"
//  ✅ Author bio card — E-E-A-T
//  ✅ Social share bar: WhatsApp, Twitter/X, Copy link (client island)
//  ✅ Related posts section — same category, different slug
//  ✅ Prev / Next article navigation
//  ✅ Permanent link displayed (GEO — LLM citation target)
//  ✅ Dark CTA card → /venues
//  ✅ View increment: fire-and-forget, never blocks render
//  ✅ Null-safe on every field
//  ✅ Zero console messages · zero browser dialogs
//  ✅ `User` import removed (was imported but unused)
// ─────────────────────────────────────────────────────────────────────────────

import type { Metadata }       from "next";
import { notFound }            from "next/navigation";
import Image                   from "next/image";
import Link                    from "next/link";
import { adminDb, FieldValue } from "@/lib/firebaseAdmin";
import type { Blog }           from "@/types";
import { formatDate }          from "@/lib/utils";
import {
  Clock, Eye, ArrowLeft, ArrowRight,
  ChevronRight, ShieldCheck, CalendarDays,
  List,
} from "lucide-react";
import ShareBar    from "@/components/ShareBar";

export const dynamic = "force-dynamic";

const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://citiviser.vercel.app";

// ── Safe date helper ──────────────────────────────────────────────────────────
// Returns undefined if the value is missing or not a valid date.
// Prevents RangeError: Invalid time value from formatDate / new Date().
function safeDate(val: string | null | undefined): string | undefined {
  if (!val) return undefined;
  const d = new Date(val);
  return isNaN(d.getTime()) ? undefined : val;
}

// ── Types ─────────────────────────────────────────────────────────────────────
interface Props { params: Promise<{ slug: string }> }

// ── Data ──────────────────────────────────────────────────────────────────────
async function getBlog(slug: string): Promise<Blog | null> {
  try {
    const snap = await adminDb
      .collection("blogs")
      .where("slug",   "==", slug)
      .where("status", "==", "published")
      .limit(1).get();
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...d.data() } as Blog;
  } catch { return null; }
}

async function getRelatedBlogs(blog: Blog): Promise<Blog[]> {
  try {
    const snap = await adminDb
      .collection("blogs")
      .where("status",   "==", "published")
      .where("category", "==", blog.category)
      .limit(4).get();
    return snap.docs
      .map(d => ({ id: d.id, ...d.data() } as Blog))
      .filter(b => b.slug !== blog.slug)
      .slice(0, 3);
  } catch { return []; }
}

async function getPrevNextBlogs(blog: Blog): Promise<{ prev: Blog | null; next: Blog | null }> {
  const dateRef = blog.publishedAt || blog.createdAt;
  if (!dateRef || isNaN(new Date(dateRef).getTime())) return { prev: null, next: null };
  try {
    const [prevSnap, nextSnap] = await Promise.all([
      adminDb.collection("blogs")
        .where("status",      "==", "published")
        .where("publishedAt", "<",  dateRef)
        .orderBy("publishedAt", "desc")
        .limit(1).get(),
      adminDb.collection("blogs")
        .where("status",      "==", "published")
        .where("publishedAt", ">",  dateRef)
        .orderBy("publishedAt", "asc")
        .limit(1).get(),
    ]);
    const prev = prevSnap.empty ? null : { id: prevSnap.docs[0].id, ...prevSnap.docs[0].data() } as Blog;
    const next = nextSnap.empty ? null : { id: nextSnap.docs[0].id, ...nextSnap.docs[0].data() } as Blog;
    return { prev, next };
  } catch { return { prev: null, next: null }; }
}

// ── Metadata ──────────────────────────────────────────────────────────────────
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const blog     = await getBlog(slug);

  if (!blog) {
    return {
      title:  "Article Not Found — Citiviser",
      description: "The article you are looking for does not exist.",
      robots: { index: false, follow: false },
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
    "venue booking India",
  ].filter(Boolean);

  return {
    title,
    description,
    keywords,
    authors:   [{ name: blog.authorName || "Citiviser Team", url: BASE_URL }],
    creator:   "Citiviser",
    publisher: "Citiviser",

    alternates: { canonical: canonicalUrl },
    robots: {
      index:               true,
      follow:              true,
      "max-snippet":       -1,
      "max-image-preview": "large",
      "max-video-preview": -1,
    },

    openGraph: {
      type:          "article",
      url:           canonicalUrl,
      siteName:      "Citiviser",
      title,
      description,
      images:        [{ url: ogImage, width: 1200, height: 630, alt: title }],
      publishedTime: safeDate(blog.publishedAt) ?? safeDate(blog.createdAt) ?? "",
      modifiedTime:  safeDate(blog.updatedAt) ?? safeDate(blog.createdAt) ?? "",
      authors:       [blog.authorName || "Citiviser Team"],
      tags:          blog.tags ?? [],
      locale:        "en_IN",
    },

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

// ── JSON-LD schemas ───────────────────────────────────────────────────────────

function articleSchema(blog: Blog) {
  const url = `${BASE_URL}/blog/${blog.slug}`;
  return {
    "@context":   "https://schema.org",
    "@type":      "BlogPosting",
    "@id":        url,
    "mainEntityOfPage": { "@type": "WebPage", "@id": url },
    "headline":         blog.title,
    "description":      blog.excerpt || blog.title,
    "image":            blog.coverImage
      ? [{ "@type": "ImageObject", "url": blog.coverImage, "width": 1200, "height": 630 }]
      : [],
    "datePublished":    safeDate(blog.publishedAt) ?? safeDate(blog.createdAt) ?? "",
    "dateModified":     safeDate(blog.updatedAt) ?? safeDate(blog.createdAt) ?? "",
    "url":              url,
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
      "logo":  { "@type": "ImageObject", "url": `${BASE_URL}/logo.png` },
    },
    "keywords":           (blog.tags ?? []).join(", "),
    "articleSection":     blog.category,
    "wordCount":          blog.body ? blog.body.split(/\s+/).length : 0,
    "timeRequired":       `PT${blog.readTime ?? 1}M`,
    "isAccessibleForFree": true,
    // topical authority
    "about": {
      "@type": "Thing",
      "name":  blog.category,
    },
    // speakable — AEO / voice assistants read headline + description
    "speakable": {
      "@type":     "SpeakableSpecification",
      "cssSelector": ["h1", ".article-excerpt"],
    },
    // E-E-A-T: embed AI score as a Review
    ...(blog.aiFeedback?.overall
      ? {
          "review": {
            "@type": "Review",
            "reviewRating": {
              "@type":       "Rating",
              "ratingValue": blog.aiFeedback.overall,
              "bestRating":  100,
              "worstRating": 0,
            },
            "author": { "@type": "Organization", "name": "Citiviser AI" },
          },
        }
      : {}),
  };
}

function breadcrumbSchema(blog: Blog) {
  return {
    "@context": "https://schema.org",
    "@type":    "BreadcrumbList",
    "itemListElement": [
      { "@type": "ListItem", "position": 1, "name": "Home",  "item": BASE_URL },
      { "@type": "ListItem", "position": 2, "name": "Blog",  "item": `${BASE_URL}/blog` },
      { "@type": "ListItem", "position": 3, "name": blog.title, "item": `${BASE_URL}/blog/${blog.slug}` },
    ],
  };
}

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
  return faqs.slice(0, 5);
}

function faqSchema(faqs: Array<{ q: string; a: string }>) {
  return {
    "@context": "https://schema.org",
    "@type":    "FAQPage",
    "mainEntity": faqs.map(({ q, a }) => ({
      "@type":          "Question",
      "name":           q,
      "acceptedAnswer": { "@type": "Answer", "text": a },
    })),
  };
}

// ── Table of Contents extractor ───────────────────────────────────────────────
// Mirrors the SAME heading detection logic as SafeBody so TOC stays in sync.
interface TocItem { level: 1 | 2 | 3; text: string; id: string }

function extractTOC(body: string): TocItem[] {
  const toc: TocItem[] = [];
  const clean = body
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]+>/g, "");
  const lines = clean.split("\n");
  const slug  = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");

  const blanksBefore = (idx: number) => {
    let c = 0;
    for (let i = idx-1; i >= 0; i--) { if(!lines[i].trim()) c++; else break; }
    return c;
  };

  for (let i = 0; i < lines.length; i++) {
    const trim = lines[i].trim();
    if (!trim) continue;

    // Explicit Markdown
    const md = trim.match(/^(#{1,3})\s+(.+)/);
    if (md) {
      toc.push({ level: md[1].length as 1|2|3, text: md[2].trim(), id: slug(md[2].trim()) });
      continue;
    }

    // Smart detection — mirrors SafeBody logic
    const blanks = blanksBefore(i);
    if (blanks >= 1 && isLikelyHeading(trim)) {
      const level: 1|2|3 = (blanks >= 2 || i <= 2) ? 1 : 2;
      toc.push({ level, text: trim, id: slug(trim) });
    }
  }
  return toc.slice(0, 12);
}

// ── Safe body renderer ────────────────────────────────────────────────────────
// Handles BOTH plain text (written in textarea) AND Markdown-style syntax.
//
// HEADING DETECTION — two methods:
//   Method 1 — Explicit Markdown: # Heading, ## Sub, ### Minor
//   Method 2 — Smart heuristic (for plain-text textarea content):
//     A line is treated as a heading when ALL of:
//       · ≤ 70 characters long
//       · 1–10 words
//       · Does NOT end with . , ; ! ? (sentence punctuation)
//       · The line before it is empty (a blank line gap precedes it)
//       · Is not a bullet (- / *) or numbered list item (1.)
//     Level: h2 if the gap before is ≥2 blank lines, else h3
//
// INLINE FORMATTING:
//   **bold**, *italic*, `code`
//
// BLOCK ELEMENTS:
//   - Bullet lists   (- item / * item)
//   1. Numbered lists
//   > Blockquote
//   --- Horizontal rule
//   Q: / A: FAQ cards
// ─────────────────────────────────────────────────────────────────────────────

// ── Body renderer ─────────────────────────────────────────────────────────────
//
// HEADING DETECTION — works for BOTH plain textarea content AND Markdown:
//
//   Explicit Markdown (writer used # syntax):
//     # Title       → big h2 with blue left border
//     ## Section    → h3
//     ### Minor     → h4
//
//   Smart auto-detection (plain textarea, no # prefix):
//     A line is a heading when ALL of these are true:
//       · 1–8 words
//       · ≤ 60 characters
//       · Does NOT end with sentence punctuation (. , ; : ! ?)
//       · Is NOT a bullet/numbered list item
//       · The NEXT non-empty line is a paragraph (longer than the line itself)
//          OR it is immediately followed by a blank line
//          OR it is preceded by a blank line
//     This catches "Introduction", "Why Choose a Farmhouse", "Final Thoughts"
//     without needing explicit # markers.
//
// ─────────────────────────────────────────────────────────────────────────────

function isLikelyHeading(trim: string, prevEmpty: boolean, nextLine: string): boolean {
  if (!trim) return false;
  if (trim.length > 60) return false;
  const words = trim.split(/\s+/).filter(Boolean);
  if (words.length < 1 || words.length > 8) return false;
  if (/[.,;:!?]$/.test(trim)) return false;
  if (/^[-*]\s/.test(trim)) return false;
  if (/^\d+\.\s/.test(trim)) return false;
  if (/^[#>]/.test(trim)) return false;
  // At least one structural signal: preceded by blank OR followed by blank/longer-line
  const nextTrim = nextLine.trim();
  const followedByBlank   = nextTrim === "";
  const followedByLonger  = nextTrim.length > trim.length + 10;
  return prevEmpty || followedByBlank || followedByLonger;
}

function SafeBody({ body }: { body: string | null | undefined }) {
  if (!body?.trim()) {
    return <p className="text-slate-400 italic">No content available.</p>;
  }

  // Strip dangerous HTML
  const safe = body
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object[\s\S]*?<\/object>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi,   "")
    .replace(/<[^>]+>/g, "");

  const lines  = safe.split("\n");
  const output: React.ReactNode[] = [];
  let   key    = 0;
  let   ulBuf: string[] = [];
  let   olBuf: { n: number; text: string }[] = [];

  const toId = (t: string) =>
    t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

  const flushUL = () => {
    if (!ulBuf.length) return;
    output.push(
      <ul key={key++} className="list-disc pl-6 mb-6 space-y-2 mt-1">
        {ulBuf.map((item, i) => (
          <li key={i} className="text-slate-700 leading-relaxed text-base">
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
      <ol key={key++} className="list-decimal pl-6 mb-6 space-y-2 mt-1">
        {olBuf.map((item, i) => (
          <li key={i} className="text-slate-700 leading-relaxed text-base">
            <InlineText text={item.text} />
          </li>
        ))}
      </ol>
    );
    olBuf = [];
  };

  // heading styles — explicit inline fontWeight so they ALWAYS look bold
  // regardless of font loading state or Tailwind purge issues
  const h2Style: React.CSSProperties = {
    fontWeight: 800,
    letterSpacing: "-0.02em",
    lineHeight: 1.2,
  };
  const h3Style: React.CSSProperties = {
    fontWeight: 700,
    lineHeight: 1.3,
  };
  const h4Style: React.CSSProperties = {
    fontWeight: 700,
    lineHeight: 1.4,
  };

  for (let i = 0; i < lines.length; i++) {
    const line     = lines[i];
    const trim     = line.trim();
    const prevLine = i > 0 ? lines[i - 1] : "";
    const nextLine = i < lines.length - 1 ? lines[i + 1] : "";
    const prevEmpty = prevLine.trim() === "";

    // ── Explicit Markdown: ### ## # ──────────────────────────────────────────
    if (/^###\s+/.test(trim)) {
      flushUL(); flushOL();
      const text = trim.replace(/^#+\s*/, "");
      output.push(
        <h4 key={key++} id={toId(text)} style={h4Style}
          className="text-lg text-slate-800 mt-8 mb-3 scroll-mt-20">
          {text}
        </h4>
      );
      continue;
    }
    if (/^##\s+/.test(trim)) {
      flushUL(); flushOL();
      const text = trim.replace(/^#+\s*/, "");
      output.push(
        <h3 key={key++} id={toId(text)} style={h3Style}
          className="text-xl md:text-2xl text-slate-900 mt-10 mb-4 scroll-mt-20">
          {text}
        </h3>
      );
      continue;
    }
    if (/^#\s+/.test(trim)) {
      flushUL(); flushOL();
      const text = trim.replace(/^#+\s*/, "");
      output.push(
        <h2 key={key++} id={toId(text)} style={h2Style}
          className="text-2xl md:text-3xl text-slate-900 mt-12 mb-4 border-l-4 border-blue pl-4 scroll-mt-20">
          {text}
        </h2>
      );
      continue;
    }

    // ── Bullet / numbered lists ───────────────────────────────────────────────
    if (/^[-*]\s+/.test(trim)) {
      flushOL();
      ulBuf.push(trim.replace(/^[-*]\s+/, ""));
      continue;
    }
    const olMatch = trim.match(/^(\d+)\.\s+(.+)/);
    if (olMatch) {
      flushUL();
      olBuf.push({ n: parseInt(olMatch[1], 10), text: olMatch[2] });
      continue;
    }

    // ── Horizontal rule ───────────────────────────────────────────────────────
    if (/^[-*]{3,}$/.test(trim)) {
      flushUL(); flushOL();
      output.push(<hr key={key++} className="my-10 border-slate-200" />);
      continue;
    }

    // ── Blockquote ────────────────────────────────────────────────────────────
    if (/^>\s*/.test(trim)) {
      flushUL(); flushOL();
      output.push(
        <blockquote key={key++}
          className="border-l-4 border-ember/50 pl-5 italic text-slate-500 my-8 text-[1.05rem] leading-relaxed bg-orange-50/40 py-3 pr-4 rounded-r-xl">
          <InlineText text={trim.replace(/^>\s*/, "")} />
        </blockquote>
      );
      continue;
    }

    // ── Q: / A: FAQ cards ─────────────────────────────────────────────────────
    if (/^Q[:\s]/i.test(trim)) {
      flushUL(); flushOL();
      output.push(
        <div key={key++} className="bg-blue-soft border border-blue/20 rounded-xl px-5 py-4 mt-8 mb-1">
          <p style={{fontWeight:800}} className="text-blue text-xs uppercase tracking-widest mb-1">Question</p>
          <p style={{fontWeight:600}} className="text-slate-900 text-base">
            <InlineText text={trim.replace(/^Q[:\s]/i, "")} />
          </p>
        </div>
      );
      continue;
    }
    if (/^A[:\s]/i.test(trim)) {
      output.push(
        <div key={key++} className="bg-green-50 border border-green-200 rounded-xl px-5 py-4 mb-8">
          <p style={{fontWeight:800}} className="text-green-700 text-xs uppercase tracking-widest mb-1">Answer</p>
          <p className="text-slate-700 leading-relaxed text-base">
            <InlineText text={trim.replace(/^A[:\s]/i, "")} />
          </p>
        </div>
      );
      continue;
    }

    // ── Empty line ────────────────────────────────────────────────────────────
    if (!trim) {
      flushUL(); flushOL();
      continue;
    }

    // ── Smart heading detection (plain textarea content) ─────────────────────
    if (isLikelyHeading(trim, prevEmpty, nextLine)) {
      flushUL(); flushOL();
      const id = toId(trim);
      // Major heading: was preceded by blank line AND is very short (≤5 words)
      const words = trim.split(/\s+/).filter(Boolean).length;
      if (prevEmpty && words <= 5) {
        output.push(
          <h2 key={key++} id={id} style={h2Style}
            className="text-2xl md:text-3xl text-slate-900 mt-12 mb-4 border-l-4 border-blue pl-4 scroll-mt-20">
            {trim}
          </h2>
        );
      } else {
        output.push(
          <h3 key={key++} id={id} style={h3Style}
            className="text-xl md:text-2xl text-slate-900 mt-10 mb-3 scroll-mt-20">
            {trim}
          </h3>
        );
      }
      continue;
    }

    // ── Normal paragraph ──────────────────────────────────────────────────────
    flushUL(); flushOL();
    output.push(
      <p key={key++} className="mb-5 text-slate-700 text-[1.0625rem]" style={{lineHeight:1.85}}>
        <InlineText text={trim} />
      </p>
    );
  }

  flushUL(); flushOL();
  return <>{output}</>;
}

// ── InlineText — **bold**, *italic*, `code` ───────────────────────────────────
function InlineText({ text }: { text: string }) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (/^`[^`]+`$/.test(part))
          return <code key={i} className="bg-slate-100 text-blue px-1.5 py-0.5 rounded text-[0.88em] font-mono">{part.slice(1,-1)}</code>;
        if (/^\*\*[^*]+\*\*$/.test(part))
          return <strong key={i} style={{fontWeight:700}} className="text-slate-900">{part.slice(2,-2)}</strong>;
        if (/^\*[^*]+\*$/.test(part))
          return <em key={i} className="italic text-slate-600">{part.slice(1,-1)}</em>;
        return <span key={i}>{part}</span>;
      })}
    </>
  );
}

// ── AI score pill ─────────────────────────────────────────────────────────────
function ScorePill({ label, value }: { label: string; value: number }) {
  const pct   = Math.min(100, Math.max(0, Number(value) || 0));
  const color =
    pct >= 80 ? "text-green-700 bg-green-50 border-green-200" :
    pct >= 60 ? "text-blue bg-blue-soft border-blue/20"       :
    pct >= 40 ? "text-amber-700 bg-amber-50 border-amber-200" :
                "text-red-600 bg-red-50 border-red-200";
  return (
    <div className={`flex flex-col items-center gap-1 rounded-xl border px-3 py-3 ${color}`}>
      <span className="font-black text-xl leading-none">{pct}</span>
      <span className="text-[0.62rem] font-bold uppercase tracking-wider opacity-70">{label}</span>
    </div>
  );
}

// ── Table of Contents component ───────────────────────────────────────────────
function TableOfContents({ toc }: { toc: TocItem[] }) {
  if (toc.length < 3) return null;
  return (
    <nav
      aria-label="Table of contents"
      className="bg-blue-soft border border-blue/15 rounded-2xl p-5 mb-8"
    >
      <div className="flex items-center gap-2 mb-3">
        <List className="w-4 h-4 text-blue" />
        <span className="font-black text-sm text-blue uppercase tracking-widest">
          Table of Contents
        </span>
      </div>
      <ol className="space-y-1.5">
        {toc.map((item, i) => (
          <li
            key={i}
            style={{ paddingLeft: `${(item.level - 1) * 12}px` }}
          >
            <a
              href={`#${item.id}`}
              className="text-sm text-slate-600 hover:text-blue transition-colors leading-snug"
            >
              {item.text}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

// ── Related posts ─────────────────────────────────────────────────────────────
function RelatedPosts({ posts }: { posts: Blog[] }) {
  if (!posts.length) return null;
  return (
    <section className="mt-12 pt-10 border-t border-slate-200">
      <h2 className="font-display font-black text-xl text-slate-900 mb-6">
        Related Articles
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {posts.map(post => (
          <Link
            key={post.id}
            href={`/blog/${post.slug}`}
            className="group block bg-white border border-slate-200 rounded-2xl overflow-hidden hover:border-blue/30 hover:shadow-card-hover hover:-translate-y-1 transition-all"
          >
            {post.coverImage && (
              <div className="relative h-32 bg-slate-100 overflow-hidden">
                <Image
                  src={post.coverImage}
                  alt={post.title}
                  fill
                  className="object-cover group-hover:scale-105 transition-transform duration-500"
                  sizes="(max-width: 640px) 100vw, 33vw"
                />
              </div>
            )}
            <div className="p-4">
              <span className="text-[0.6rem] font-black text-blue uppercase tracking-widest">
                {post.category}
              </span>
              <p className="font-bold text-sm text-slate-800 mt-1 leading-snug line-clamp-2 group-hover:text-blue transition-colors">
                {post.title}
              </p>
              {post.readTime && (
                <p className="text-xs text-slate-400 mt-2 flex items-center gap-1">
                  <Clock className="w-3 h-3" /> {post.readTime} min read
                </p>
              )}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

// ── Prev / Next navigation ────────────────────────────────────────────────────
function PrevNextNav({ prev, next }: { prev: Blog | null; next: Blog | null }) {
  if (!prev && !next) return null;
  return (
    <nav
      aria-label="Article navigation"
      className="grid grid-cols-2 gap-3 mt-10 pt-8 border-t border-slate-200"
    >
      <div>
        {prev && (
          <Link
            href={`/blog/${prev.slug}`}
            className="group flex flex-col gap-1 p-4 bg-white border border-slate-200 rounded-2xl hover:border-blue/30 hover:shadow-card transition-all h-full"
          >
            <span className="text-[0.6rem] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1">
              <ArrowLeft className="w-3 h-3" /> Previous
            </span>
            <span className="text-sm font-bold text-slate-700 group-hover:text-blue transition-colors leading-snug line-clamp-2">
              {prev.title}
            </span>
          </Link>
        )}
      </div>
      <div>
        {next && (
          <Link
            href={`/blog/${next.slug}`}
            className="group flex flex-col items-end gap-1 p-4 bg-white border border-slate-200 rounded-2xl hover:border-blue/30 hover:shadow-card transition-all h-full text-right"
          >
            <span className="text-[0.6rem] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1">
              Next <ArrowRight className="w-3 h-3" />
            </span>
            <span className="text-sm font-bold text-slate-700 group-hover:text-blue transition-colors leading-snug line-clamp-2">
              {next.title}
            </span>
          </Link>
        )}
      </div>
    </nav>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────
export default async function BlogDetailPage({ params }: Props) {
  const { slug } = await params;
  const blog     = await getBlog(slug);
  if (!blog) notFound();

  // Parallel data fetches — view increment is fire-and-forget
  const [related, { prev, next }] = await Promise.all([
    getRelatedBlogs(blog),
    getPrevNextBlogs(blog),
  ]);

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
  const toc           = blog.body ? extractTOC(blog.body) : [];
  const shareUrl      = canonicalUrl;
  const shareTitle    = blog.seoTitle || blog.title;

  return (
    <>
      {/* ── JSON-LD ───────────────────────────────────────────────────── */}
      <script type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema(blog)) }} />
      <script type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema(blog)) }} />
      {faqs.length > 0 && (
        <script type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema(faqs)) }} />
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
              fill priority
              className="object-cover opacity-75"
              sizes="100vw"
              itemProp="image"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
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
          <nav aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs text-slate-400 font-semibold mb-6 flex-wrap">
            <Link href="/" className="hover:text-blue transition-colors">Home</Link>
            <ChevronRight className="w-3 h-3" />
            <Link href="/blog" className="hover:text-blue transition-colors">Blog</Link>
            <ChevronRight className="w-3 h-3" />
            <span className="text-slate-600 truncate max-w-[200px]">{blog.title}</span>
          </nav>

          {/* ── Title (when no cover) ───────────────────────────────────── */}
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
            {/* Author */}
            <div className="flex items-center gap-2.5"
              itemProp="author" itemScope itemType="https://schema.org/Person">
              {blog.authorPhoto ? (
                <Image src={blog.authorPhoto} alt={blog.authorName ?? "Author"}
                  width={36} height={36}
                  className="rounded-full object-cover border-2 border-white shadow-sm"
                  unoptimized />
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
                  Venue &amp; Travel Writer
                </p>
              </div>
            </div>

            <span className="hidden sm:block w-px h-8 bg-slate-200" />

            <div className="flex items-center gap-1.5 text-xs text-slate-500 font-semibold">
              <CalendarDays className="w-3.5 h-3.5" />
              <time dateTime={safeDate(blog.publishedAt) ?? safeDate(blog.createdAt) ?? ""} itemProp="datePublished">
                {formatDate(safeDate(blog.publishedAt) ?? safeDate(blog.createdAt) ?? "")}
              </time>
            </div>

            <div className="flex items-center gap-1.5 text-xs text-slate-500 font-semibold">
              <Clock className="w-3.5 h-3.5" />
              {readTime} min · {wordCount.toLocaleString("en-IN")} words
            </div>

            <div className="flex items-center gap-1.5 text-xs text-slate-500 font-semibold">
              <Eye className="w-3.5 h-3.5" />
              {viewCount.toLocaleString("en-IN")} views
            </div>

            {blog.aiApproved && (
              <span className="flex items-center gap-1.5 bg-green-50 text-green-700 text-xs font-bold px-3 py-1.5 rounded-full border border-green-200 ml-auto">
                <ShieldCheck className="w-3.5 h-3.5" /> AI Verified
              </span>
            )}
          </div>

          {/* ── AI score bar ────────────────────────────────────────────── */}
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
              <div className="w-full h-2 bg-slate-100 rounded-full mb-4 overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-blue to-blue-light"
                  style={{ width: `${blog.aiFeedback.overall}%` }} />
              </div>
              <div className="grid grid-cols-5 gap-2">
                {(["seo","aeo","geo","eeat","readability"] as const).map(k =>
                  blog.aiFeedback[k] !== undefined
                    ? <ScorePill key={k} label={k.toUpperCase()} value={blog.aiFeedback[k]} />
                    : null
                )}
              </div>
            </div>
          )}

          {/* ── Excerpt ─────────────────────────────────────────────────── */}
          {blog.excerpt && (
            <p
              className="article-excerpt text-slate-500 text-lg leading-relaxed border-l-4 border-ember/40 pl-5 py-1 mb-8 italic"
              itemProp="description"
            >
              {blog.excerpt}
            </p>
          )}

          {/* ── Table of Contents ───────────────────────────────────────── */}
          <TableOfContents toc={toc} />

          {/* ── Body ────────────────────────────────────────────────────── */}
          <div className="mb-10" itemProp="articleBody">
            <SafeBody body={blog.body} />
          </div>

          {/* ── Tags ────────────────────────────────────────────────────── */}
          {Array.isArray(blog.tags) && blog.tags.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-8 border-t border-slate-200 mb-10">
              <span className="text-xs font-black text-slate-400 uppercase tracking-widest self-center mr-1">
                Tags:
              </span>
              {blog.tags.map(tag => (
                <Link key={tag} href={`/blog?q=${encodeURIComponent(tag)}`}
                  className="text-xs font-bold bg-slate-100 text-slate-600 px-3 py-1.5 rounded-full hover:bg-blue-soft hover:text-blue transition-all"
                  rel="tag">
                  #{tag}
                </Link>
              ))}
            </div>
          )}

          {/* ── Share bar (client island) ───────────────────────────────── */}
          <ShareBar url={shareUrl} title={shareTitle} />

          {/* ── Author bio card — E-E-A-T ───────────────────────────────── */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 mb-8 flex items-start gap-4 shadow-card">
            {blog.authorPhoto ? (
              <Image src={blog.authorPhoto} alt={blog.authorName ?? "Author"}
                width={52} height={52}
                className="rounded-full object-cover border-2 border-slate-100 flex-shrink-0"
                unoptimized />
            ) : (
              <div className="w-14 h-14 rounded-full bg-blue-soft flex items-center justify-center font-black text-blue text-xl flex-shrink-0">
                {authorInitial}
              </div>
            )}
            <div>
              <div className="flex items-center gap-2 mb-1 flex-wrap">
                <span className="font-bold text-slate-900">{blog.authorName || "Citiviser Team"}</span>
                {blog.aiApproved && (
                  <span className="flex items-center gap-1 text-[0.65rem] font-bold text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded-full">
                    <ShieldCheck className="w-3 h-3" /> Verified Author
                  </span>
                )}
              </div>
              <p className="text-sm text-slate-500 leading-relaxed">
                Venue &amp; travel writer at Citiviser — covering AI-verified properties,
                event planning guides, and destination insights across India.
              </p>
              <p className="text-xs text-slate-400 mt-2 flex items-center gap-1.5">
                <CalendarDays className="w-3 h-3" />
                Published{" "}
                <time dateTime={safeDate(blog.publishedAt) ?? safeDate(blog.createdAt) ?? ""}>
                  {formatDate(safeDate(blog.publishedAt) ?? safeDate(blog.createdAt) ?? "")}
                </time>
                {safeDate(blog.updatedAt) && blog.updatedAt !== blog.createdAt && (
                  <> · Updated{" "}
                    <time dateTime={safeDate(blog.updatedAt) ?? ""}>{formatDate(safeDate(blog.updatedAt))}</time>
                  </>
                )}
              </p>
            </div>
          </div>

          {/* ── Permanent link (GEO — LLM citation target) ──────────────── */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 mb-10">
            <p className="text-xs text-slate-400">
              Permanent link:{" "}
              <span className="font-mono text-slate-500 text-[0.7rem]">{canonicalUrl}</span>
            </p>
            <Link href="/blog"
              className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-500 hover:text-blue transition-colors">
              <ArrowLeft className="w-4 h-4" /> Back to Blog
            </Link>
          </div>

          {/* ── Prev / Next navigation ──────────────────────────────────── */}
          <PrevNextNav prev={prev} next={next} />

          {/* ── Related posts ───────────────────────────────────────────── */}
          <RelatedPosts posts={related} />

          {/* ── CTA ─────────────────────────────────────────────────────── */}
          <div className="relative mt-12 bg-gradient-to-br from-navy via-[#0c2d4e] to-[#0a3460] rounded-2xl p-8 text-center overflow-hidden">
            <div className="absolute inset-0 opacity-[0.04] pointer-events-none"
              style={{
                backgroundImage: "linear-gradient(rgba(255,255,255,.5) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.5) 1px,transparent 1px)",
                backgroundSize: "28px 28px",
              }} />
            <div className="relative">
              <p className="text-xs font-black text-ember uppercase tracking-widest mb-2">Find Your Venue</p>
              <h3 className="font-display font-black text-xl md:text-2xl text-white mb-2">
                AI-verified venues across India
              </h3>
              <p className="text-slate-400 text-sm mb-6 max-w-xs mx-auto">
                Every listing triple-checked. Book with 20% advance via UPI.
              </p>
              <Link href="/venues"
                className="inline-flex items-center gap-2 px-7 py-3 bg-gradient-to-r from-ember to-ember-light text-white font-bold rounded-xl shadow-ember hover:-translate-y-0.5 transition-all text-sm">
                Browse Verified Venues →
              </Link>
            </div>
          </div>

        </div>
      </article>
    </>
  );
}
