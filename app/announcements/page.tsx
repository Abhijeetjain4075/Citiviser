/**
 * CITIVISER | OFFICIAL ANNOUNCEMENTS & NEWSROOM (AIRBNB AESTHETIC)
 * ─────────────────────────────────────────────────────────────────────────────
 * ARCHITECTURE & DESIGN:
 * - Editorial Grid System: Featured Hero Article + 3-Column Historic Grid.
 * - Minimalist UI: Ultra-clean typography, heavy whitespace, zero clutter.
 * - Auto-Fallback Imagery: Guarantees a premium look even if no image is uploaded.
 * - Omni-Matrix SEO: Full JSON-LD Schemas, Edge Caching, & Dynamic Metadata.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { adminDb } from "@/lib/firebaseAdmin";
import type { Blog } from "@/types";
import { generateRankMetadata, generateGodLevelSchema, generateVoiceProps } from "@/lib/rankEngine";
import { Share2, ArrowRight } from "lucide-react";

// ── 1. TECHNICAL SEO & EDGE CACHING ──────────────────────────────────────────
export const revalidate = 60;
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";

// Premium Corporate Fallback Image (Used if an announcement has no cover image)
const FALLBACK_IMAGE = "https://images.unsplash.com/photo-1497366216548-37526070297c?q=80&w=1200&auto=format&fit=crop";

// ── 2. METADATA: PROGRAMMATIC SEO ────────────────────────────────────────────
export async function generateMetadata(): Promise<Metadata> {
  return generateRankMetadata({
    title: "News & Announcements",
    description: "Read the latest official announcements, platform updates, and compliance directives directly from the Citiviser authority team.",
    urlPath: "/announcements",
    type: "website",
    keywords: ["Citiviser newsroom", "venue compliance India", "hospitality platform updates", "official news", "event planning updates"],
    imagePath: "/logo.png",
    authorName: "Citiviser Press"
  });
}

// ── 3. DATA ENGINE: BULLETPROOF DATE PARSING ─────────────────────────────────
function getIsoDate(dateField: any): string {
  if (!dateField) return new Date().toISOString();
  if (typeof dateField.toDate === 'function') return dateField.toDate().toISOString();
  if (dateField._seconds) return new Date(dateField._seconds * 1000).toISOString();
  const d = new Date(dateField);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function getDisplayDate(isoString: string): string {
  return new Date(isoString).toLocaleDateString("en-IN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Asia/Kolkata"
  });
}

async function getAnnouncements(): Promise<Blog[]> {
  try {
    const snap = await adminDb.collection("blogs")
      .where("category", "==", "Official Announcement")
      .where("status", "==", "published")
      .orderBy("createdAt", "desc")
      .get();
      
    return snap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Blog[];
  } catch (error: any) {
    console.error("FIREBASE INDEX ERROR: Create a composite index for category + status + createdAt.");
    return [];
  }
}

export default async function AnnouncementsPage() {
  const announcements = await getAnnouncements();
  
  // Split data into "Featured" (Newest) and "Grid" (Older)
  const featuredPost = announcements.length > 0 ? announcements[0] : null;
  const gridPosts = announcements.length > 1 ? announcements.slice(1) : [];

  // ── 4. KNOWLEDGE GRAPH: SCHEMAS ────────────────────────────────────────────
  const orgSchema = generateGodLevelSchema({
    type: "Organization",
    name: "Citiviser Newsroom",
    url: BASE_URL,
    logo: `${BASE_URL}/logo.png`,
    description: "Official press and announcements from India's most trusted AI-verified venue platform."
  });

  const collectionSchema = generateGodLevelSchema({
    type: "CollectionPage",
    title: "Citiviser Announcements",
    description: "Official platform announcements.",
    urlPath: "/announcements",
    items: announcements.map((ann, index) => ({
      name: ann.title,
      url: `${BASE_URL}/blog/${ann.slug}`,
      position: index + 1
    }))
  });

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(orgSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionSchema) }} />
      
      {/* ── 5. UI/UX: AIRBNB-STYLE EDITORIAL DESIGN ── */}
      <main className="min-h-screen bg-white pb-32" itemScope itemType="https://schema.org/CollectionPage">
        
        {/* MINIMALIST NEWSROOM HEADER */}
        <header className="pt-24 pb-12 px-6 md:px-12 max-w-[1400px] mx-auto border-b border-slate-100">
          <h1 
            className="text-5xl md:text-7xl font-black text-[#222222] tracking-tighter mb-4"
            itemProp="name"
            {...generateVoiceProps("Newsroom Headline", "Citiviser Newsroom")}
          >
            Newsroom
          </h1>
          <p className="text-[#717171] text-lg md:text-xl max-w-2xl font-medium" itemProp="description">
            The latest updates, policy changes, and press releases from Citiviser.
          </p>
        </header>

        <div className="max-w-[1400px] mx-auto px-6 md:px-12 mt-12">
          
          {/* EMPTY STATE */}
          {announcements.length === 0 && (
            <div className="py-32 text-center text-[#717171]">
              <p className="font-medium text-2xl mb-2 text-[#222222]">No announcements yet.</p>
              <p className="text-lg">Our team is preparing the latest updates.</p>
            </div>
          )}

          {/* 🌟 FEATURED HERO ARTICLE (The Newest Post) */}
          {featuredPost && (
            <section aria-label="Featured Announcement" className="mb-20">
              <Link 
                href={`/blog/${featuredPost.slug}`} 
                className="group grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-16 items-center"
                itemProp="hasPart" itemScope itemType="https://schema.org/Article"
              >
                {/* Hero Image (50% Width on Desktop) */}
                <div className="relative aspect-[4/3] lg:aspect-square w-full rounded-3xl overflow-hidden bg-slate-100">
                  <Image 
                    src={featuredPost.coverImage || FALLBACK_IMAGE} 
                    alt={featuredPost.title} 
                    fill 
                    priority
                    className="object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
                    sizes="(max-width: 1024px) 100vw, 50vw"
                  />
                </div>

                {/* Hero Content (50% Width on Desktop) */}
                <div className="flex flex-col justify-center">
                  <div className="flex items-center gap-3 mb-6">
                    <span className="font-black text-xs tracking-widest uppercase text-white bg-[#222222] px-3 py-1 rounded-full">
                      Latest Release
                    </span>
                    <time className="text-sm font-bold text-[#717171]" itemProp="datePublished" dateTime={getIsoDate(featuredPost.publishedAt || featuredPost.createdAt)}>
                      {getDisplayDate(getIsoDate(featuredPost.publishedAt || featuredPost.createdAt))}
                    </time>
                  </div>

                  <h2 
                    className="text-3xl md:text-5xl lg:text-6xl font-black text-[#222222] tracking-tight leading-[1.1] mb-6 group-hover:text-[#0A4D92] transition-colors"
                    itemProp="headline"
                  >
                    {featuredPost.title}
                  </h2>
                  
                  <p className="text-[#717171] text-lg md:text-xl leading-relaxed mb-8 line-clamp-3" itemProp="description">
                    {featuredPost.excerpt}
                  </p>

                  <div className="flex items-center gap-2 text-lg font-bold text-[#222222] group-hover:text-[#0A4D92] transition-colors">
                    Read Story <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
                  </div>
                </div>
              </Link>
            </section>
          )}

          {/* 🌟 THE EDITORIAL GRID (Older Posts) */}
          {gridPosts.length > 0 && (
            <section aria-label="Previous Announcements">
              <h3 className="text-2xl font-black text-[#222222] mb-10 pb-4 border-b border-slate-100 tracking-tight">
                More News
              </h3>
              
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-16">
                {gridPosts.map((post) => {
                  const isoDate = getIsoDate(post.publishedAt || post.createdAt);
                  const displayDate = getDisplayDate(isoDate);

                  return (
                    <Link 
                      key={post.id} 
                      href={`/blog/${post.slug}`}
                      className="group flex flex-col h-full"
                      itemProp="hasPart" itemScope itemType="https://schema.org/Article"
                    >
                      {/* Grid Image */}
                      <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-slate-100 mb-5">
                        <Image 
                          src={post.coverImage || FALLBACK_IMAGE} 
                          alt={post.title} 
                          fill 
                          className="object-cover group-hover:scale-105 transition-transform duration-700 ease-out"
                          sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        />
                      </div>
                      
                      {/* Grid Content */}
                      <div className="flex flex-col flex-grow">
                        <time className="text-[0.8rem] font-bold text-[#717171] uppercase tracking-wider mb-3" itemProp="datePublished" dateTime={isoDate}>
                          {displayDate}
                        </time>
                        
                        <h2 className="text-xl md:text-2xl font-black text-[#222222] tracking-tight leading-snug mb-3 group-hover:text-[#0A4D92] transition-colors line-clamp-2" itemProp="headline">
                          {post.title}
                        </h2>
                        
                        <p className="text-[#717171] leading-relaxed line-clamp-2 mb-4 flex-grow" itemProp="description">
                          {post.excerpt}
                        </p>

                        <div className="mt-auto pt-4 border-t border-slate-100">
                          <span className="text-sm font-bold text-[#222222] group-hover:text-[#0A4D92] transition-colors inline-flex items-center gap-1">
                            Read article <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

        </div>
      </main>
    </>
  );
      }
            
