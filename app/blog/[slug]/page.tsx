/**
 * app/blog/[slug]/page.tsx — Citiviser Enterprise Blog Engine
 * ARCHITECTURE: ISR (60s), React cache() Memoization, Spiderweb SEO Funnel, 
 * Safe Remote Images, External Link Protection, VSO/AEO Optimized.
 */

import type { Metadata } from "next";
import { getBaseUrl } from "@/lib/site";
import { notFound }      from "next/navigation";
import Image             from "next/image";
import Link              from "next/link";
import { cache }         from "react";
import { listPublishedBlogs, incrementBlogViews } from "@/db/repo/blogs";
import { getPublicBlogBySlug } from "@/lib/publicDetailResources";
import type { Blog }     from "@/types";
import ReactMarkdown     from "react-markdown";
import remarkGfm         from "remark-gfm";
import { formatDate, calcReadTime } from "@/lib/utils";
import { resolveCover } from "@/lib/cover";
import { isLikelyHtml } from "@/lib/content";
import { SafeHtml } from "@/lib/sanitize";
import { Clock, ArrowLeft, ArrowRight, CalendarDays, ShieldCheck, List, CheckCircle2 } from "lucide-react";
import ShareBar          from "@/components/ShareBar";
import Footer            from "@/components/Footer";

// 🌟 THE RANK ENGINE: Full Suite Import
import { 
  generateRankMetadata, 
  generateGodLevelSchema, 
  generateVoiceProps,
  getSpiderwebLinks,
  TARGET_CITIES,
  VENUE_CATEGORIES_SEO
} from "@/lib/rankEngine";

// ISR: Caches the blog post at the edge for 60 seconds for extreme speed
export const dynamic = "force-dynamic"; 
const BASE_URL = getBaseUrl();

interface ExtendedBlog extends Blog {
  coverImageAlt?: string;
  authorBio?: string;
}

const DEFAULT_IMAGES: Record<string, string> = {
  "Wedding Tips": "https://images.unsplash.com/photo-1519225421980-715cb0215aed?q=80&w=1200&auto=format&fit=crop",
  "Corporate Events": "https://images.unsplash.com/photo-1511578314322-379afb476865?q=80&w=1200&auto=format&fit=crop",
  "Travel & Stays": "https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=1200&auto=format&fit=crop",
  "Venue Guide": "https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?q=80&w=1200&auto=format&fit=crop",
  "Default": "https://images.unsplash.com/photo-1511795409834-ef04bbd61622?q=80&w=1200&auto=format&fit=crop",
};

// ── UTILITIES & CRITICAL SAFETIES ────────────────────────────────────────────
function getSafeDate(val: any): string {
  if (!val) return new Date().toISOString();
  if (val.toDate && typeof val.toDate === "function") return val.toDate().toISOString();
  const d = new Date(val);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

// Recursive Flattener (Prevents ReactMarkdown crashes)
const flattenText = (text: any): string => {
  if (typeof text === 'string') return text;
  if (Array.isArray(text)) return text.map(flattenText).join('');
  if (text && typeof text === 'object' && text.props && text.props.children) return flattenText(text.props.children);
  return '';
};

const toId = (text: any) => flattenText(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Detect and strip the common leading indentation across a block of
 * text. The auto-blog generator wraps the whole document in a 6-space
 * indent (probably to play nicely with a code-block parent it was once
 * embedded in). CommonMark treats any line that starts with 4+ spaces
 * as a code block, so a 6-space-indented `# Heading` would render as
 * `<pre><code># Heading</code></pre>` instead of an `<h1>`.
 *
 * We compute the minimum indent across non-blank lines and strip it.
 * Blank lines and lines that are already flush-left are preserved.
 */
function stripCommonIndent(text: string): string {
  if (!text) return "";
  const lines = text.split("\n");
  let minIndent = Infinity;
  for (const line of lines) {
    if (!line.trim()) continue; // skip blank lines
    const m = line.match(/^(\s*)/);
    const indent = m ? m[1].length : 0;
    if (indent < minIndent) minIndent = indent;
    if (minIndent === 0) break; // can't go lower than zero
  }
  if (!isFinite(minIndent) || minIndent === 0) return text;
  return lines.map((l) => (l.length >= minIndent ? l.slice(minIndent) : l)).join("\n");
}

// isLikelyHtml is now imported from @/lib/content.ts (see that file for the
// full explanation of the bug it fixes) -- kept there rather than inline
// here so it's testable without a JSX-aware transform pipeline.

function extractFAQs(body: string) {
  const faqs: { q: string; a: string }[] = [];
  const lines = body.split("\n");
  for (let i = 0; i < lines.length - 1; i++) {
    const line = lines[i].trim(), next = lines[i + 1]?.trim() ?? "";
    if (/^Q[:.\-\s]/i.test(line) && /^A[:.\-\s]/i.test(next)) 
      faqs.push({ q: line.replace(/^Q[:.\-\s]/i, "").trim(), a: next.replace(/^A[:.\-\s]/i, "").trim() });
  }
  return faqs.slice(0, 5);
}

function extractTOC(body: string) {
  const toc: { level: number; text: string; id: string }[] = [];
  if (isLikelyHtml(body)) return toc; 
  const lines = body.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const md = lines[i].trim().match(/^(#{2,3})\s+(.+)/);
    if (md) toc.push({ level: md[1].length, text: flattenText(md[2]).trim(), id: toId(md[2].trim()) });
  }
  return toc.slice(0, 8);
}
// ── SECURE DATA FETCHING (Memoized via cache) ────────────────────────────────
const getBlog = cache(async (slug: string): Promise<ExtendedBlog | null> => {
  // poka-yoke: public detail routes can only resolve published, non-deleted
  // articles. Database failures intentionally propagate instead of becoming
  // a plausible "not found" result.
  const data = await getPublicBlogBySlug(slug);
  if (!data) return null;
  return {
    ...data,
    id: data.id,
    publishedAt: getSafeDate(data.publishedAt || data.createdAt),
    updatedAt: getSafeDate(data.updatedAt || data.createdAt),
    coverImage: resolveCover(data.coverImage, (data as any).category, data.slug),
  } as unknown as ExtendedBlog;
});

const getRelatedPosts = cache(async (category: string, currentId: string): Promise<Blog[]> => {
  try {
    const rows = await listPublishedBlogs({ category, limit: 4 });
    return rows.filter((d: any) => d.id !== currentId).slice(0, 3).map((d: any) => ({ id: d.id, ...d } as Blog));
  } catch { return []; }
});

const getPrevNextBlogs = cache(async (blog: ExtendedBlog): Promise<{ prev: Blog | null; next: Blog | null }> => {
  try {
    if (!blog.publishedAt) return { prev: null, next: null };
    const { getAdjacentBlogs } = await import("@/db/repo/blogs");
    return await getAdjacentBlogs(blog.publishedAt, blog.id);
  } catch { return { prev: null, next: null }; }
});

// ── STRICT NEXT.JS METADATA GENERATION ───────────────────────────────────────
interface Props { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // Let data-source failures reach the route error boundary. Only an actual
  // missing/unpublished/deleted record receives the not-found metadata below.
  return buildBlogMetadata({ params });
}

async function buildBlogMetadata({ params }: Props): Promise<Metadata> {
  const resolvedParams = await params;
  const blog = await getBlog(resolvedParams.slug);

  if (!blog) return { title: "Article Not Found | Citiviser", robots: { index: false, follow: false } };

  return generateRankMetadata({
    title: blog.seoTitle || blog.title,
    description: blog.excerpt || blog.title,
    urlPath: `/blog/${blog.slug}`,
    imagePath: blog.coverImage,
    type: "article",
    keywords: [...(Array.isArray(blog.tags) ? blog.tags : []), blog.category || "Event Planning", "Citiviser Venue Guide"],
    publishedTime: blog.publishedAt as string,
    modifiedTime: blog.updatedAt as string,
    authorName: blog.authorName || "Citiviser Editorial",
  });
}
// ── MAIN OMNI-MATRIX COMPONENT ───────────────────────────────────────────────
export default async function BlogDetailPage({ params }: Props) {
  const resolvedParams = await params;
  const blog = await getBlog(resolvedParams.slug);
  if (!blog) notFound();

  const [related, { prev, next }] = await Promise.all([
    getRelatedPosts(blog.category || "Venue Guide", blog.id),
    getPrevNextBlogs(blog)
  ]);

  const readTime = blog.readTime || calcReadTime(blog.body || "");
  const faqs = blog.body ? extractFAQs(blog.body) : [];
  const toc = blog.body ? extractTOC(blog.body) : [];
  const canonicalUrl = `${BASE_URL}/blog/${blog.slug}`;

  // View counting skips bots/crawlers to prevent inflation (best-effort).
  try {
    const { headers } = await import("next/headers");
    const ua = (await headers()).get("user-agent")?.toLowerCase() ?? "";
    const isBot = /bot|crawl|spider|slurp|mediapartners|baidu|yandex|gptbot|ccbot|anthropic|perplexity/.test(ua);
    if (!isBot) incrementBlogViews(blog.id).catch(() => {});
  } catch {
    incrementBlogViews(blog.id).catch(() => {});
  }

  // ── AEO: SCHEMA INJECTIONS ──
  const articleSchema = generateGodLevelSchema({
    type: "Article", title: blog.title, description: blog.excerpt || blog.title,
    urlPath: `/blog/${blog.slug}`, imagePath: blog.coverImage,
    authorName: blog.authorName || "Citiviser Editorial", datePublished: blog.publishedAt as string, dateModified: blog.updatedAt as string,
  });

  const breadcrumbSchema = generateGodLevelSchema({
    type: "Breadcrumb", urlPath: `/blog/${blog.slug}`,
    breadcrumbs: [
      { name: "Home", url: "/" }, { name: "Blog", url: "/blog" },
      { name: blog.category || "Article", url: `/blog?category=${encodeURIComponent(blog.category || "")}` },
      { name: blog.title, url: `/blog/${blog.slug}` }
    ]
  });

  const faqSchema = faqs.length > 0 ? generateGodLevelSchema({
    type: "FAQ", urlPath: `/blog/${blog.slug}`, faqs: faqs.map((f: any) => ({ question: f.q, answer: f.a }))
  }) : null;

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      {faqSchema && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />}
      <link rel="canonical" href={canonicalUrl} />

      <main className="min-h-screen bg-white selection:bg-blue-600 selection:text-white" itemScope itemType="https://schema.org/Article">
        
        {/* Share actions */}
        <div className="container max-w-3xl py-4">
          <ShareBar url={canonicalUrl} title={blog.title} />
        </div>

        {/* ── CORE WEB VITALS OPTIMIZED HERO ── */}
        <header className="relative w-full h-[50vh] md:h-[65vh] bg-slate-900 overflow-hidden">
          {blog.coverImage && (
            <Image 
              src={blog.coverImage} 
              alt={blog.coverImageAlt || blog.title} 
              fill 
              className="object-cover opacity-60 mix-blend-overlay" 
              priority 
              quality={90} 
              sizes="100vw" 
              itemProp="image" 
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/40 to-transparent" />
          
          <div className="absolute bottom-0 left-0 right-0 p-6 md:p-12">
            <div className="container max-w-5xl mx-auto">
              <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[10px] md:text-xs text-white/70 mb-5 font-black uppercase tracking-widest">
                <Link href="/blog" className="hover:text-white transition-colors">Journal</Link>
                <span>/</span>
                <span className="text-blue-400">{blog.category}</span>
              </nav>
              <h1 className="text-3xl md:text-5xl lg:text-6xl font-bold text-white leading-tight text-balance drop-shadow-lg" itemProp="headline">
                {blog.title}
              </h1>
            </div>
          </div>
        </header>

        {/* ── E-E-A-T TRUST STRIP ── */}
        <div className="border-b border-slate-200 bg-white sticky top-0 z-40 shadow-sm">
          <div className="container max-w-5xl mx-auto px-5 py-4 flex flex-wrap items-center gap-4 text-xs text-slate-600 font-semibold uppercase tracking-wide">
            <span className="flex items-center gap-1.5" itemProp="author" itemScope itemType="https://schema.org/Person">
              <ShieldCheck className="w-4 h-4 text-green-600" aria-hidden="true" />
              <span itemProp="name" className="text-slate-900">{blog.authorName || "Citiviser Editorial"}</span>
            </span>
            <span className="hidden sm:block w-px h-4 bg-slate-300" />
            <span className="flex items-center gap-1.5 text-slate-500">
              <CalendarDays className="w-4 h-4" />
              <time dateTime={blog.publishedAt as string} itemProp="datePublished">{formatDate(blog.publishedAt as string)}</time>
            </span>
            <span className="hidden sm:block w-px h-4 bg-slate-300" />
            <span className="flex items-center gap-1.5 text-slate-500">
              <Clock className="w-4 h-4" />
              <span {...generateVoiceProps("Estimated reading time", `${readTime} minutes`)}>{readTime} min read</span>
            </span>
          </div>
        </div>
                <div className="container max-w-5xl mx-auto px-5 py-12 md:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-16">

            {/* ── ARTICLE BODY ── */}
            <div className="w-full min-w-0">
              {blog.excerpt && (
                <p className="text-xl md:text-2xl text-slate-800 font-medium leading-relaxed mb-12 border-l-4 border-blue-600 pl-6 italic" itemProp="description">
                  {blog.excerpt}
                </p>
              )}

              {/* TABLE OF CONTENTS */}
              {toc.length > 0 && (
                <nav aria-label="Table of contents" className="bg-slate-50 border border-slate-200 rounded-2xl p-6 md:p-8 mb-12 shadow-sm">
                  <div className="flex items-center gap-2.5 mb-5">
                    <List className="w-5 h-5 text-blue-600" />
                    <span className="font-bold text-sm text-blue-600 uppercase tracking-widest">Table of Contents</span>
                  </div>
                  <ol className="space-y-3">
                    {toc.map((item, i) => (
                      <li key={i} style={{ paddingLeft: `${(item.level - 2) * 16}px` }}>
                        <a href={`#${item.id}`} className="text-sm md:text-base font-medium text-slate-600 hover:text-blue-600 transition-colors">{item.text}</a>
                      </li>
                    ))}
                  </ol>
                </nav>
              )}

              {/* SECURE CONTENT RENDERER (XSS-safe) */}
              {/*
                FIX (security): the old logic used dangerouslySetInnerHTML when
                the body looked like HTML, which let an attacker ship raw <script>
                and have it execute in every reader's browser. We now route
                BOTH paths through safe renderers:
                  • Markdown → ReactMarkdown (escapes by default)
                  • HTML     → SafeHtml (DOMPurify sanitised)
              */}
              <div className="prose prose-slate prose-lg max-w-none prose-headings:font-bold prose-headings:tracking-tight prose-a:text-blue-600 prose-strong:font-bold prose-img:rounded-2xl prose-img:shadow-md" itemProp="articleBody">
                {isLikelyHtml(blog.body || "") ? (
                  // SafeHtml is XSS-safe: it sanitises the HTML through DOMPurify
                  // before rendering, so author-injected <script> and on* handlers
                  // are stripped.
                  <SafeHtml html={blog.body} className="blog-html-body prose prose-slate prose-lg max-w-none prose-headings:font-bold prose-headings:tracking-tight prose-a:text-blue-600 prose-strong:font-bold prose-img:rounded-2xl prose-img:shadow-md" />
                ) : (
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      h2: ({node, children, ...props}) => <h2 id={toId(children)} className="text-2xl md:text-3xl text-slate-900 mt-16 mb-6 border-l-4 border-blue-600 pl-5 scroll-mt-28" {...props}>{children}</h2>,
                      h3: ({node, children, ...props}) => <h3 id={toId(children)} className="text-xl md:text-2xl text-slate-800 mt-12 mb-4 scroll-mt-28" {...props}>{children}</h3>,
                      // SEO PROTECT: External Link Shield
                      a: ({node, href, children, ...props}) => {
                        const isExternal = href?.startsWith('http') && !href.includes('citiviser');
                        return <a href={href} className="text-blue-600 underline decoration-2 underline-offset-4 hover:text-blue-800 transition-colors font-semibold" {...(isExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})} {...props}>{children}</a>
                      },
                      blockquote: ({node, ...props}) => <blockquote className="border-l-4 border-slate-300 bg-slate-50 pl-6 py-5 rounded-r-2xl italic text-slate-700 my-10 shadow-sm" {...props} />
                    }}
                  >
                    {/*
                      Strip leading indentation from each line. The Firestore →
                      Postgres migration imported the body text verbatim, which
                      includes the 6-space indent that the original auto-blog
                      generator wraps the whole document in. CommonMark treats
                      lines that start with 4+ spaces as a code block, so
                      "      # Heading" was rendering as a giant <pre><code> with
                      the raw markdown inside. Dedenting (cutting the common
                      leading whitespace) restores the headings/lists/blockquotes
                      as proper block elements.
                    */}
                    {stripCommonIndent(blog.body || "")}
                  </ReactMarkdown>
                )}
              </div>

              {/* FULL E-E-A-T AUTHOR BIO */}
              <aside className="mt-16 bg-slate-50 rounded-3xl p-8 flex flex-col sm:flex-row items-start gap-6 border border-slate-200">
                <div className="w-16 h-16 rounded-full bg-blue-100 flex items-center justify-center font-bold text-blue-700 text-2xl flex-shrink-0">
                  {(blog.authorName || "C")[0].toUpperCase()}
                </div>
                <div>
                  <p className="font-bold text-slate-900 text-lg mb-1">{blog.authorName || "Citiviser Editorial"}</p>
                  <p className="text-xs font-bold text-blue-600 uppercase tracking-widest mb-3">Article contributor</p>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    This article is general planning information. Citiviser has not independently verified property identity, ownership, physical condition, photos, prices, or availability; confirm details directly with the host.
                  </p>
                </div>
              </aside>

              {/* HORIZONTAL SPIDERWEB NAVIGATION */}
              {(prev || next) && (
                <nav aria-label="Article navigation" className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-8">
                  <div>
                    {prev && (
                      <Link href={`/blog/${prev.slug}`} className="group flex flex-col gap-2 p-6 bg-white border border-slate-200 rounded-2xl hover:border-blue-300 hover:shadow-md transition-all h-full">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5"><ArrowLeft className="w-3 h-3" /> Previous</span>
                        <span className="text-base font-semibold text-slate-700 group-hover:text-blue-600 transition-colors leading-snug line-clamp-2">{prev.title}</span>
                      </Link>
                    )}
                  </div>
                  <div>
                    {next && (
                      <Link href={`/blog/${next.slug}`} className="group flex flex-col items-end text-right gap-2 p-6 bg-white border border-slate-200 rounded-2xl hover:border-blue-300 hover:shadow-md transition-all h-full">
                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-1.5">Next <ArrowRight className="w-3 h-3" /></span>
                        <span className="text-base font-semibold text-slate-700 group-hover:text-blue-600 transition-colors leading-snug line-clamp-2">{next.title}</span>
                      </Link>
                    )}
                  </div>
                </nav>
              )}
            </div>

            {/* ── STICKY SIDEBAR (CRO & VSO) ── */}
            <aside className="hidden lg:block w-full">
              <div className="sticky top-28 h-max bg-slate-50 rounded-3xl p-8 text-center border border-slate-200">
                <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
                  <CheckCircle2 className="w-6 h-6 text-green-600" />
                </div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3">Explore published listings</p>
                <p className="font-bold text-2xl text-slate-900 mb-4 leading-tight">Request a Host Quote</p>
                <p className="text-slate-600 text-sm mb-8 leading-relaxed">
                  The standard booking flow has no Citiviser commission. Listing details and prices are supplied by hosts; confirm them and date availability directly before paying.
                </p>
                <Link
                  href="/venues"
                  className="flex items-center justify-center w-full py-4 bg-blue-600 text-white font-bold rounded-xl text-sm hover:-translate-y-1 hover:bg-blue-700 hover:shadow-lg transition-all"
                  {...generateVoiceProps("Browse", "Published Venue Listings")}
                >
                  Explore Venues →
                </Link>
              </div>
            </aside>
          </div>
          
          {/* ── SPIDERWEB SEO DIRECTORY ── */}
          <section className="mt-20 pt-16 border-t border-slate-200" aria-label="Explore Destinations">
            <h2 className="text-2xl font-bold text-slate-900 mb-8 text-center">Plan Your Next Event</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 max-w-4xl mx-auto">
              {TARGET_CITIES.slice(0, 8).map((city: any) => {
                const links = getSpiderwebLinks(city, VENUE_CATEGORIES_SEO[0]);
                const primaryLink = links[0];
                return (
                  <Link 
                    key={city} 
                    href={primaryLink.href}
                    className="text-center py-3 px-4 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-700 hover:text-blue-600 hover:border-blue-200 transition-colors"
                    {...generateVoiceProps("Explore", `Venues in ${city}`)}
                  >
                    {city}
                  </Link>
                );
              })}
            </div>
          </section>

          {/* ── PSEO RELATED ARTICLES ── */}
          {related.length > 0 && (
            <section className="mt-20 pt-16 border-t border-slate-200">
              <div className="flex items-center justify-between mb-10">
                <h2 className="text-2xl font-bold text-slate-900 tracking-tight">More from {blog.category}</h2>
                <Link href="/blog" className="text-sm font-bold text-blue-600 hover:underline decoration-2 underline-offset-4">View All →</Link>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                {related.map((r: any) => (
                  <Link
                    key={r.id}
                    href={`/blog/${r.slug || r.id}`}
                    className="group bg-white rounded-2xl p-6 hover:bg-slate-50 transition-all border border-slate-200 hover:border-blue-200 hover:shadow-md"
                  >
                    <span className="text-[10px] font-bold text-blue-600 bg-blue-50 px-3 py-1.5 rounded-full inline-block mb-4 uppercase tracking-widest">
                      {r.category}
                    </span>
                    <h3 className="font-bold text-slate-900 text-lg leading-snug line-clamp-3 group-hover:text-blue-600 transition-colors">
                      {r.title}
                    </h3>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
