// app/blog/[slug]/page.tsx — Citiviser Blog Post
// ARCHITECTURE: Omni-Matrix Strict Sequence (World-Class Edition)
// OPTIMIZATIONS: Prev/Next Spiderweb, Safe Remote Images, External Link Protection

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { adminDb, FieldValue } from "@/lib/firebaseAdmin";
import type { Blog } from "@/types";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { formatDate, calcReadTime } from "@/lib/utils";
import { Clock, Eye, ArrowLeft, ArrowRight, CalendarDays, ShieldCheck, List, CheckCircle2 } from "lucide-react";
import ShareBar from "@/components/ShareBar";

// 🌟 THE RANK ENGINE
import { generateRankMetadata, generateGodLevelSchema, generateVoiceProps } from "@/lib/rankEngine";
import Footer from "@/components/Footer";

export const revalidate = 60; // ISR Edge Caching
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";

// TYPE EXTENSION: Secures dynamic AI fields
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

// Recursive Flattener (Prevents ReactMarkdown [object Object] ID Crashes)
const flattenText = (text: any): string => {
  if (typeof text === 'string') return text;
  if (Array.isArray(text)) return text.map(flattenText).join('');
  if (text && typeof text === 'object' && text.props && text.props.children) return flattenText(text.props.children);
  return '';
};
const toId = (text: any) => flattenText(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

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
  if (/<[a-z][\s\S]*>/i.test(body || "")) return toc; 
  const lines = body.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const md = lines[i].trim().match(/^(#{2,3})\s+(.+)/);
    if (md) toc.push({ level: md[1].length, text: flattenText(md[2]).trim(), id: toId(md[2].trim()) });
  }
  return toc.slice(0, 8);
}
// ── SECURE DATA FETCHING ─────────────────────────────────────────────────────
async function getBlog(slug: string): Promise<ExtendedBlog | null> {
  try {
    const snap = await adminDb.collection("blogs").where("slug", "==", slug).where("status", "==", "published").limit(1).get();
    if (snap.empty) return null;
    const data = snap.docs[0].data();
    return {
      id: snap.docs[0].id,
      ...data,
      publishedAt: getSafeDate(data.publishedAt || data.createdAt),
      updatedAt: getSafeDate(data.updatedAt || data.createdAt),
      coverImage: data.coverImage || DEFAULT_IMAGES[data.category || "Default"] || DEFAULT_IMAGES["Default"],
    } as ExtendedBlog;
  } catch { return null; }
}

async function getRelatedPosts(category: string, currentId: string): Promise<Blog[]> {
  try {
    const snap = await adminDb.collection("blogs").where("status", "==", "published").where("category", "==", category).limit(4).get();
    return snap.docs.filter(d => d.id !== currentId).slice(0, 3).map(d => ({ id: d.id, ...d.data() } as Blog));
  } catch { return []; }
}

// RESTORED: Horizontal Spiderweb Linking (SEO Cluster)
async function getPrevNextBlogs(blog: ExtendedBlog): Promise<{ prev: Blog | null; next: Blog | null }> {
  const safeDateStr = getSafeDate(blog.publishedAt || blog.createdAt);
  try {
    const [prevSnap, nextSnap] = await Promise.all([
      adminDb.collection("blogs").where("status", "==", "published").where("publishedAt", "<", safeDateStr).orderBy("publishedAt", "desc").limit(1).get(),
      adminDb.collection("blogs").where("status", "==", "published").where("publishedAt", ">", safeDateStr).orderBy("publishedAt", "asc").limit(1).get(),
    ]);
    const prev = prevSnap.empty ? null : { id: prevSnap.docs[0].id, ...prevSnap.docs[0].data() } as Blog;
    const next = nextSnap.empty ? null : { id: nextSnap.docs[0].id, ...nextSnap.docs[0].data() } as Blog;
    return { prev, next };
  } catch { return { prev: null, next: null }; }
}

// ── STRICT NEXT.JS 15 METADATA ───────────────────────────────────────────────
interface Props { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const resolvedParams = await params;
  const blog = await getBlog(resolvedParams.slug);
  
  if (!blog) return { title: "Article Not Found | Citiviser", robots: { index: false, follow: false } };
  
  return generateRankMetadata({
    title: blog.seoTitle || blog.title,
    description: blog.excerpt || blog.title,
    urlPath: `/blog/${blog.slug}`,
    imagePath: blog.coverImage,
    type: "article",
    keywords: [...(blog.tags || []), blog.category, "Citiviser Verified", "India venues"].filter(Boolean) as string[],
    publishedTime: blog.publishedAt as string,
    modifiedTime: blog.updatedAt as string,
    authorName: blog.authorName || "Citiviser Team",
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
  const viewCount = (blog.views || 0);
  const faqs = blog.body ? extractFAQs(blog.body) : [];
  const toc = blog.body ? extractTOC(blog.body) : [];
  const canonicalUrl = `${BASE_URL}/blog/${blog.slug}`;

  // Fire-and-forget metrics logging
  adminDb.collection("blogs").doc(blog.id).update({ views: FieldValue.increment(1) }).catch(() => {});

  // ── AEO: SCHEMA INJECTIONS ──
  const articleSchema = generateGodLevelSchema({
    type: "Article", title: blog.title, description: blog.excerpt || blog.title,
    urlPath: `/blog/${blog.slug}`, imagePath: blog.coverImage,
    authorName: blog.authorName || "Citiviser Team", datePublished: blog.publishedAt as string, dateModified: blog.updatedAt as string,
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
    type: "FAQ", urlPath: `/blog/${blog.slug}`, faqs: faqs.map(f => ({ question: f.q, answer: f.a }))
  }) : null;

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      {faqSchema && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }} />}
      <link rel="canonical" href={canonicalUrl} />

      <main className="min-h-screen bg-white selection:bg-[#F26B21] selection:text-white" itemScope itemType="https://schema.org/Article">
        
        {/* ── CORE WEB VITALS OPTIMIZED HERO ── */}
        <header className="relative w-full h-[50vh] md:h-[65vh] bg-[#0b1120] overflow-hidden">
          {blog.coverImage && (
            <Image 
              src={blog.coverImage} 
              alt={blog.coverImageAlt || blog.title} 
              fill 
              className="object-cover opacity-60 mix-blend-overlay" 
              priority 
              quality={90} 
              fetchPriority="high" 
              sizes="100vw" 
              itemProp="image" 
              unoptimized={blog.coverImage.startsWith("http")} // Vercel 500 Crash Shield
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0b1120] via-[#0b1120]/40 to-transparent" />
          
          <div className="absolute bottom-0 left-0 right-0 p-6 md:p-12">
            <div className="container max-w-5xl mx-auto">
              <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[10px] md:text-xs text-white/70 mb-5 font-black uppercase tracking-widest">
                <Link href="/blog" className="hover:text-white transition-colors">Blog</Link>
                <span>/</span>
                <span className="text-[#F26B21]">{blog.category}</span>
              </nav>
              <h1 className="text-3xl md:text-5xl lg:text-7xl font-black text-white leading-[1.1] text-balance drop-shadow-2xl" itemProp="headline">
                {blog.title}
              </h1>
            </div>
          </div>
        </header>

        {/* ── E-E-A-T TRUST STRIP ── */}
        <div className="border-b border-slate-200 bg-slate-50 sticky top-0 z-40 shadow-sm backdrop-blur-md bg-slate-50/90">
          <div className="container max-w-5xl mx-auto px-5 py-3.5 flex flex-wrap items-center gap-4 text-[11px] md:text-xs text-slate-600 font-bold uppercase tracking-wide">
            <span className="flex items-center gap-1.5" itemProp="author" itemScope itemType="https://schema.org/Person">
              <ShieldCheck className="w-4 h-4 text-green-600" aria-hidden="true" />
              <span itemProp="name" className="text-slate-900">{blog.authorName || "Citiviser Editorial"}</span>
            </span>
            <span className="hidden sm:block w-px h-4 bg-slate-300" />
            <span className="flex items-center gap-1.5 text-slate-500"><CalendarDays className="w-4 h-4" /><time dateTime={blog.publishedAt as string} itemProp="datePublished">{formatDate(blog.publishedAt as string)}</time></span>
            <span className="flex items-center gap-1.5 text-slate-500"><Clock className="w-4 h-4" />{readTime} min read</span>
            <span className="flex items-center gap-1.5 text-slate-500 ml-auto"><CheckCircle2 className="w-4 h-4 text-[#0A4D92]" /> AI Fact-Checked</span>
          </div>
        </div>
                <div className="container max-w-5xl mx-auto px-5 py-12 md:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-16">

            {/* ── ARTICLE BODY ── */}
            <div className="w-full min-w-0">
              {blog.excerpt && (
                <p className="text-xl md:text-2xl text-slate-800 font-medium leading-relaxed mb-12 border-l-4 border-[#F26B21] pl-6 italic" itemProp="description">
                  {blog.excerpt}
                </p>
              )}

              {/* TABLE OF CONTENTS */}
              {toc.length > 0 && (
                <nav aria-label="Table of contents" className="bg-[#f8fafc] border border-slate-200 rounded-3xl p-6 md:p-8 mb-12 shadow-sm">
                  <div className="flex items-center gap-2.5 mb-5"><List className="w-5 h-5 text-[#0A4D92]" /><span className="font-black text-sm text-[#0A4D92] uppercase tracking-widest">Table of Contents</span></div>
                  <ol className="space-y-3">
                    {toc.map((item, i) => (
                      <li key={i} style={{ paddingLeft: `${(item.level - 2) * 16}px` }}>
                        <a href={`#${item.id}`} className="text-sm md:text-base font-bold text-slate-600 hover:text-[#0A4D92] transition-colors">{item.text}</a>
                      </li>
                    ))}
                  </ol>
                </nav>
              )}

              {/* SECURE HYBRID CONTENT RENDERER */}
              <div className="prose prose-slate prose-lg md:prose-xl max-w-none prose-headings:font-black prose-headings:tracking-tight prose-a:text-[#0A4D92] prose-strong:font-black prose-img:rounded-3xl prose-img:shadow-lg" itemProp="articleBody">
                {/<[a-z][\s\S]*>/i.test(blog.body || "") ? (
                  <div dangerouslySetInnerHTML={{ __html: blog.body || "" }} />
                ) : (
                  <ReactMarkdown 
                    remarkPlugins={[remarkGfm]}
                    components={{
                      h2: ({node, children, ...props}) => <h2 id={toId(children)} className="text-3xl md:text-4xl text-slate-900 mt-16 mb-6 border-l-4 border-[#0A4D92] pl-5 scroll-mt-28" {...props}>{children}</h2>,
                      h3: ({node, children, ...props}) => <h3 id={toId(children)} className="text-2xl md:text-3xl text-slate-800 mt-12 mb-4 scroll-mt-28" {...props}>{children}</h3>,
                      // SEO PROTECT: External Link Shield
                      a: ({node, href, children, ...props}) => {
                        const isExternal = href?.startsWith('http') && !href.includes('citiviser');
                        return <a href={href} className="text-[#0A4D92] underline decoration-2 underline-offset-4 hover:text-[#F26B21] transition-colors font-bold" {...(isExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})} {...props}>{children}</a>
                      },
                      blockquote: ({node, ...props}) => <blockquote className="border-l-4 border-[#F26B21] bg-orange-50/40 pl-6 py-5 rounded-r-3xl italic text-slate-700 my-10 shadow-sm" {...props} />
                    }}
                  >
                    {blog.body || ""}
                  </ReactMarkdown>
                )}
              </div>

              {/* SHARE BAR */}
              <div className="mt-16 pt-8 border-t border-slate-200">
                <ShareBar url={canonicalUrl} title={blog.title} />
              </div>

              {/* FULL E-E-A-T AUTHOR BIO */}
              <aside className="mt-12 bg-white rounded-3xl p-8 md:p-10 flex flex-col sm:flex-row items-start gap-6 border border-slate-200 shadow-sm" itemScope itemType="https://schema.org/Person">
                <div className="w-20 h-20 rounded-full bg-[#0A4D92]/10 flex items-center justify-center font-black text-[#0A4D92] text-3xl flex-shrink-0">
                  {(blog.authorName || "C")[0].toUpperCase()}
                </div>
                <div>
                  <p className="font-black text-slate-900 text-xl mb-1" itemProp="name">{blog.authorName || "Citiviser Editorial Team"}</p>
                  <p className="text-xs font-black text-[#F26B21] uppercase tracking-widest mb-4" itemProp="jobTitle">Venue Verification Expert</p>
                  <p className="text-base text-slate-600 leading-relaxed font-medium" itemProp="description">
                    {blog.authorBio || "The Citiviser editorial team physically and digitally verifies properties across Tier-2 and Tier-3 India. We analyze real booking data, pricing transparency, and local knowledge to help you plan flawless, commission-free events."}
                  </p>
                </div>
              </aside>

              {/* RESTORED: HORIZONTAL SPIDERWEB NAVIGATION */}
              {(prev || next) && (
                <nav aria-label="Article navigation" className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-12">
                  <div>
                    {prev && (
                      <Link href={`/blog/${prev.slug}`} className="group flex flex-col gap-2 p-6 bg-slate-50 border border-slate-200 rounded-[2rem] hover:border-[#0A4D92]/30 hover:shadow-lg transition-all h-full">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1.5"><ArrowLeft className="w-3 h-3" /> Previous</span>
                        <span className="text-lg font-black text-slate-700 group-hover:text-[#0A4D92] transition-colors leading-snug line-clamp-2">{prev.title}</span>
                      </Link>
                    )}
                  </div>
                  <div>
                    {next && (
                      <Link href={`/blog/${next.slug}`} className="group flex flex-col items-end text-right gap-2 p-6 bg-slate-50 border border-slate-200 rounded-[2rem] hover:border-[#0A4D92]/30 hover:shadow-lg transition-all h-full">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1.5">Next <ArrowRight className="w-3 h-3" /></span>
                        <span className="text-lg font-black text-slate-700 group-hover:text-[#0A4D92] transition-colors leading-snug line-clamp-2">{next.title}</span>
                      </Link>
                    )}
                  </div>
                </nav>
              )}
            </div>

            {/* ── STICKY SIDEBAR (CRO) ── */}
            <aside className="hidden lg:block w-full">
              <div className="sticky top-28 h-max bg-[#0b1120] rounded-[2rem] p-8 text-center shadow-2xl border border-slate-800">
                <div className="w-12 h-12 bg-[#F26B21]/20 rounded-full flex items-center justify-center mx-auto mb-6">
                  <CheckCircle2 className="w-6 h-6 text-[#F26B21]" />
                </div>
                <p className="text-xs font-black text-[#F26B21] uppercase tracking-widest mb-3">Skip the hidden fees</p>
                <p className="font-display font-black text-2xl text-white mb-4 leading-tight">Book Verified Venues Instantly</p>
                <p className="text-slate-400 text-sm mb-8 leading-relaxed font-medium">
                  Direct UPI payments. Zero platform commission. Real pricing guaranteed.
                </p>
                <Link
                  href="/venues"
                  className="flex items-center justify-center w-full py-4 bg-[#0A4D92] text-white font-black rounded-xl text-sm hover:-translate-y-1 hover:bg-[#083d75] hover:shadow-lg shadow-[#0A4D92]/30 transition-all"
                  {...generateVoiceProps("Browse", "Verified Venues")}
                >
                  Explore Venues →
                </Link>
              </div>
            </aside>
          </div>

          {/* ── PSEO RELATED ARTICLES ── */}
          {related.length > 0 && (
            <section className="mt-24 pt-16 border-t border-slate-200">
              <div className="flex items-center justify-between mb-10">
                <h2 className="text-3xl font-black text-slate-900 tracking-tight">More from {blog.category}</h2>
                <Link href="/blog" className="text-sm font-bold text-[#0A4D92] hover:underline decoration-2 underline-offset-4">View All →</Link>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                {related.map(r => (
                  <Link
                    key={r.id}
                    href={`/blog/${r.slug || r.id}`}
                    className="group bg-slate-50 rounded-[2.5rem] p-8 hover:bg-white transition-all border border-slate-200 hover:border-[#0A4D92]/30 hover:shadow-2xl"
                  >
                    <span className="text-[10px] font-black text-[#0A4D92] bg-[#0A4D92]/10 px-3 py-1.5 rounded-full inline-block mb-5 uppercase tracking-widest">
                      {r.category}
                    </span>
                    <h3 className="font-black text-slate-900 text-xl leading-snug line-clamp-3 group-hover:text-[#0A4D92] transition-colors">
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
                  
