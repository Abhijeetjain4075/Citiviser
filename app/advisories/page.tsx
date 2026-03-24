/**
 * CITIVISER | OFFICIAL ADVISORIES & NEWSROOM (GOD-LEVEL OPTIMIZATION)
 * ─────────────────────────────────────────────────────────────────────────────
 * AUDITED & PERFECTED: March 24, 2026
 * - Bulletproof Date Parsing for Firebase Timestamps
 * - Zero-JS Server-Side Share Routing
 * - Graceful Fallback for missing Firebase Composite Indexes
 * ─────────────────────────────────────────────────────────────────────────────
 */

import type { Metadata } from "next";
import Link from "next/link";
import { adminDb } from "@/lib/firebaseAdmin";
import type { Blog } from "@/types";
import { AlertCircle, ChevronRight, Megaphone, ShieldCheck, Building2, Share2, ArrowUpRight } from "lucide-react";
import { generateRankMetadata, generateGodLevelSchema, generateVoiceProps } from "@/lib/rankEngine";

// ── 1. TECHNICAL SEO & GHO: EDGE CACHING ─────────────────────────────────────
export const revalidate = 60;
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";

// ── 2. METADATA: PROGRAMMATIC SEO ────────────────────────────────────────────
export async function generateMetadata(): Promise<Metadata> {
  return generateRankMetadata({
    title: "Official Advisories & Announcements",
    description: "Read the latest official advisories, platform updates, and compliance announcements directly from the Citiviser authority team.",
    urlPath: "/advisories",
    type: "website",
    keywords: ["Citiviser advisories", "venue compliance India", "hospitality platform updates", "official announcements", "event planning news"],
    imagePath: "/logo.png",
    authorName: "Citiviser Authority Board"
  });
}

// ── 3. DATA ENGINE: BULLETPROOF FETCHING & PARSING ───────────────────────────
function getSafeDate(val: any): string {
  if (!val) return new Date().toISOString();
  if (val.toDate && typeof val.toDate === 'function') return val.toDate().toISOString();
  const d = new Date(val);
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

function formatPressDate(isoString: string) {
  return new Date(isoString).toLocaleDateString("en-IN", {
    year: "numeric",
    month: "long",
    day: "numeric"
  });
}

async function getAdvisories(): Promise<Blog[]> {
  try {
    const snap = await adminDb.collection("blogs")
      .where("category", "==", "Official Advisory")
      .where("status", "==", "published")
      .orderBy("createdAt", "desc")
      .get();
      
    return snap.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Blog[];
  } catch (error: any) {
    // 🔥 LOGIC FIX: Catches the Firebase missing composite index error gracefully
    console.error("FIREBASE INDEX ERROR: You likely need to create a composite index for category + status + createdAt. Check your Firebase console.");
    console.error(error.message);
    return [];
  }
}

export default async function AdvisoriesPage() {
  const advisories = await getAdvisories();

  // ── 4. KNOWLEDGE GRAPH: SCHEMAS FOR GOOGLE EEAT ────────────────────────────
  const orgSchema = generateGodLevelSchema({
    type: "Organization",
    name: "Citiviser",
    url: BASE_URL,
    logo: `${BASE_URL}/logo.png`,
    description: "India's most trusted AI-verified venue booking and hospitality platform."
  });

  const collectionSchema = generateGodLevelSchema({
    type: "CollectionPage",
    title: "Citiviser Advisories",
    description: "A collection of official platform advisories.",
    urlPath: "/advisories",
    items: advisories.map((adv, index) => ({
      name: adv.title,
      url: `${BASE_URL}/blog/${adv.slug}`,
      position: index + 1
    }))
  });

  return (
    <>
      {/* ── EXECUTING STRUCTURED DATA TO THE DOM ── */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(orgSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionSchema) }} />
      
      {/* ── 5. UI/UX: FLUID, CORPORATE PRESS ROOM THEME ── */}
      <main className="min-h-screen bg-[#f8fafc] pb-24" itemScope itemType="https://schema.org/CollectionPage">
        
        {/* CORPORATE HERO SECTION */}
        <header className="bg-slate-900 border-b border-slate-800 pt-20 pb-16 px-4 relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-full opacity-10 pointer-events-none" style={{ backgroundImage: "radial-gradient(circle at center, rgba(255,255,255,0.2) 2px, transparent 2px)", backgroundSize: "32px 32px" }} />
          
          <div className="max-w-4xl mx-auto relative z-10 text-center">
            <div className="w-16 h-16 bg-[#0A4D92]/20 rounded-2xl flex items-center justify-center mx-auto mb-6 border border-[#0A4D92]/30 shadow-inner">
              <Building2 className="w-8 h-8 text-blue-400" />
            </div>
            
            <h1 
              className="text-4xl md:text-5xl font-black text-white tracking-tight mb-4"
              itemProp="name"
              {...generateVoiceProps("Newsroom Headline", "Citiviser Official Newsroom and Advisories")}
            >
              Newsroom & Advisories
            </h1>
            <p className="text-slate-400 text-lg max-w-2xl mx-auto leading-relaxed" itemProp="description">
              Official announcements, platform updates, and critical compliance directives from the Citiviser leadership team.
            </p>
          </div>
        </header>

        {/* FEED ARCHITECTURE */}
        <section className="max-w-4xl mx-auto px-4 -mt-8 relative z-20" aria-label="Advisories Feed">
          
          <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/40 border border-slate-200 overflow-hidden">
            
            {/* Trust Signal Header */}
            <div className="bg-gradient-to-r from-slate-50 to-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-green-600" />
                <span className="font-bold text-slate-700 text-sm tracking-wide uppercase">Verified Corporate Communications</span>
              </div>
              <span className="hidden sm:inline-block text-xs font-bold text-slate-400 bg-slate-100 px-3 py-1 rounded-full">
                Live Feed
              </span>
            </div>

            <div className="divide-y divide-slate-100">
              {advisories.length === 0 ? (
                <div className="p-16 text-center text-slate-500 bg-white">
                  <AlertCircle className="w-12 h-12 text-slate-300 mx-auto mb-4" />
                  <p className="font-bold text-lg text-slate-700">No official advisories published yet.</p>
                  <p className="text-sm text-slate-400 mt-1">Check back later for official platform updates.</p>
                </div>
              ) : (
                advisories.map((post) => {
                  const safeIsoDate = getSafeDate(post.publishedAt || post.createdAt);
                  const formattedDate = formatPressDate(safeIsoDate);
                  const articleUrl = `${BASE_URL}/blog/${post.slug}`;
                  const encodedTitle = encodeURIComponent(post.title);
                  const encodedUrl = encodeURIComponent(articleUrl);

                  return (
                    <article 
                      key={post.id} 
                      className="group flex flex-col md:flex-row p-6 md:p-8 hover:bg-slate-50/80 transition-all duration-300"
                      itemProp="hasPart" 
                      itemScope 
                      itemType="https://schema.org/Article"
                    >
                      {/* DATE BADGE (Left Column on Desktop) */}
                      <div className="md:w-48 flex-shrink-0 mb-4 md:mb-0 md:pr-6 border-l-4 border-transparent group-hover:border-[#0A4D92] transition-colors pl-2 md:pl-0 md:border-l-0">
                        <time className="block text-sm font-black text-[#0A4D92] uppercase tracking-widest" itemProp="datePublished" dateTime={safeIsoDate}>
                          {formattedDate}
                        </time>
                        <span className="mt-1 inline-block bg-slate-100 text-slate-500 text-[0.65rem] font-bold uppercase tracking-widest px-2 py-0.5 rounded">
                          Press Release
                        </span>
                      </div>

                      {/* CONTENT BODY */}
                      <div className="flex-1 relative">
                        <Link href={`/blog/${post.slug}`} className="block">
                          <h2 
                            className="text-xl md:text-2xl font-black text-slate-900 mb-3 group-hover:text-[#0A4D92] transition-colors leading-snug pr-8"
                            itemProp="headline"
                          >
                            {post.title}
                          </h2>
                          <p className="text-slate-600 leading-relaxed line-clamp-2 md:line-clamp-3 mb-5" itemProp="description">
                            {post.excerpt}
                          </p>
                        </Link>

                        {/* ZERO-JS SHARE & CTA ROW */}
                        <div className="flex items-center justify-between border-t border-slate-100 pt-4 mt-2">
                          
                          {/* Share Links (Target Blank for instant sharing without JS payload) */}
                          <div className="flex items-center gap-3">
                            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-400 uppercase tracking-wider">
                              <Share2 className="w-3.5 h-3.5" /> Share
                            </span>
                            <a href={`https://api.whatsapp.com/send?text=${encodedTitle}%20-%20Read%20more%20on%20Citiviser:%20${encodedUrl}`} target="_blank" rel="noopener noreferrer" className="w-8 h-8 rounded-full bg-green-50 text-green-600 hover:bg-green-100 flex items-center justify-center transition-colors" title="Share to WhatsApp">
                              <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>
                            </a>
                            <a href={`https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`} target="_blank" rel="noopener noreferrer" className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 hover:bg-black hover:text-white flex items-center justify-center transition-colors" title="Share to X">
                              <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
                            </a>
                          </div>

                          {/* Read CTA */}
                          <Link href={`/blog/${post.slug}`} className="inline-flex items-center gap-1 text-sm font-bold text-[#0A4D92] hover:text-blue-700 transition-colors">
                            Read Official Release <ArrowUpRight className="w-4 h-4" />
                          </Link>
                        </div>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </div>

        </section>
      </main>
    </>
  );
}

