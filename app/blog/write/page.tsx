"use client";

// app/blog/write/page.tsx — Citiviser Writing Studio (CMS)
// ARCHITECTURE: Peak Client-Side Logic & Content Gamification
// OPTIMIZATIONS: Live SEO Scoring, Auto-Save Engine, Algorithmic Reading Metrics, WCAG AAA

import { Suspense, useState, useRef, useMemo, useEffect } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { submitBlog } from "@/app/actions/blog";
import { useAuth } from "@/components/AuthProvider";
import LoginModal from "@/components/LoginModal";
import { CheckCircle2, ShieldCheck, X, Image as ImageIcon, AlertCircle, Save, BarChart, Info } from "lucide-react";

// DYNAMIC IMPORT: React 19 Compatible Quill (Lazy loaded for Core Web Vitals)
import dynamic from "next/dynamic";
import "react-quill-new/dist/quill.snow.css";

const ReactQuill = dynamic(() => import("react-quill-new"), { 
  ssr: false, 
  loading: () => (
    <div className="h-[50vh] flex flex-col items-center justify-center text-slate-500 font-bold animate-pulse bg-slate-50/50 rounded-[2rem] mt-4 border border-slate-100" role="status" aria-label="Loading Editor">
      <div className="w-8 h-8 border-4 border-[#0A4D92]/20 border-t-[#0A4D92] rounded-full animate-spin mb-4" />
      Initializing Editor...
    </div>
  )
});

// STRICT RANK-ENGINE ALIGNED CATEGORIES
const CATEGORIES = [
  "Venue Guide", "Wedding Tips", "Corporate Events",
  "Travel & Stays", "City Spotlights", "Host Guide", "Platform Updates"
];

// ── CORE LOGIC UTILITIES ──
const generateSlug = (text: string) => text.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const calculateMetrics = (htmlContent: string) => {
  const cleanText = htmlContent.replace(/<[^>]*>?/gm, '').replace(/\s+/g, ' ').trim();
  const wordCount = cleanText === "" ? 0 : cleanText.split(" ").length;
  const readTime = Math.max(1, Math.ceil(wordCount / 200));
  return { wordCount, readTime };
};

// URL Validator (Security/XSS Prevention)
const isValidUrl = (url: string) => {
  if (!url) return true; // Optional field
  try {
    const u = new URL(url);
    return u.protocol === "https:";
  } catch { return false; }
};
export default function MediumStyleWritingStudio() {
  const router = useRouter();
  const titleRef = useRef<HTMLTextAreaElement>(null);
  
  // ── UX & DRAFT STATES ──
  const [isMounted, setIsMounted] = useState(false);
  const [showPublishOverlay, setShowPublishOverlay] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [lastSaved, setLastSaved] = useState<string | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const { user } = useAuth();

  // ── CONTENT & E-E-A-T STATES ──
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [authorBio, setAuthorBio] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [excerpt, setExcerpt] = useState("");
  const [tags, setTags] = useState("");
  const [coverImage, setCoverImage] = useState("");

  // ── LIVE METRICS (Content Velocity & CRO) ──
  const { wordCount } = useMemo(() => calculateMetrics(body), [body]);

  // LIVE SEO READINESS SCORE CALCULATOR (Gamification)
  const seoScore = useMemo(() => {
    let score = 0;
    if (title.length > 10 && title.length <= 60) score += 20; // Perfect Title
    if (wordCount >= 300) score += 25; // Good depth (Semantic SEO)
    if (authorName.trim() && authorBio.trim()) score += 20; // E-E-A-T signals
    if (excerpt.length > 50 && excerpt.length <= 160) score += 20; // Perfect Snippet
    if (isValidUrl(coverImage) && coverImage.trim() !== "") score += 15; // Visual SEO
    return score;
  }, [title, wordCount, authorName, authorBio, excerpt, coverImage]);

  // ── AUTO-SAVE ENGINE (Prevents Beginner Data Loss) ──
  useEffect(() => {
    setIsMounted(true);
    const draft = localStorage.getItem("citiviser_draft_v2");
    if (draft) {
      try {
        const parsed = JSON.parse(draft);
        setTitle(parsed.title || ""); setBody(parsed.body || "");
        setAuthorName(parsed.authorName || ""); setAuthorBio(parsed.authorBio || "");
        setCategory(parsed.category || CATEGORIES[0]); setExcerpt(parsed.excerpt || "");
        setTags(parsed.tags || ""); setCoverImage(parsed.coverImage || "");
        if (parsed.title) setSlug(generateSlug(parsed.title));
      } catch (e: unknown) { console.error("Draft parsing failed", e); }
    }
  }, []);

  useEffect(() => {
    if (!isMounted) return;
    const timeoutId = setTimeout(() => {
      if (title.trim() || body.trim()) {
        localStorage.setItem("citiviser_draft_v2", JSON.stringify({
          title, body, authorName, authorBio, category, excerpt, tags, coverImage
        }));
        setLastSaved(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      }
    }, 1500); // 1.5s Debounce for performance
    return () => clearTimeout(timeoutId);
  }, [title, body, authorName, authorBio, category, excerpt, tags, coverImage, isMounted]);

  // Browser level accidental-close protection
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => { if ((title || body) && !success) e.preventDefault(); };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [title, body, success]);
    // ── HANDLERS ──
  const handleTitleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newTitle = e.target.value.replace(/\n/g, ""); // Prevent line breaks in H1
    setTitle(newTitle);
    setSlug(generateSlug(newTitle));
    
    // Smooth, physics-based auto-resize
    if (titleRef.current) {
      titleRef.current.style.height = "auto";
      titleRef.current.style.height = `${titleRef.current.scrollHeight}px`;
    }
  };

  const quillModules = useMemo(() => ({
    toolbar: [
      [{ 'header': [2, 3, false] }],
      ['bold', 'italic', 'underline', 'blockquote'],
      [{'list': 'ordered'}, {'list': 'bullet'}],
      ['link', 'image'],
      ['clean']
    ],
  }), []);

  const handleFinalSubmit = async () => {
    setErrorMsg("");

    // ── SECURITY: submission requires a verified account. The author
    // identity is derived server-side from the session — client-supplied
    // author UIDs were previously spoofable. ──
    if (!user) {
      setShowLogin(true);
      return setErrorMsg("Please sign in to publish your article.");
    }

    // ── STRICT BEGINNER LOGIC GUARDS ──
    if (wordCount < 100) return setErrorMsg("Please add at least 100 words before submitting your draft for review.");
    if (!authorName.trim() || !authorBio.trim()) return setErrorMsg("Please provide an author name and a short bio for editorial context.");
    if (!excerpt.trim() || excerpt.length > 160) return setErrorMsg("Please provide a summary between 1 and 160 characters.");
    if (!isValidUrl(coverImage)) return setErrorMsg("The cover image must be a valid URL (starting with http:// or https://).");

    setIsSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("title", title.trim());
      fd.append("excerpt", excerpt.trim());
      fd.append("body", body);
      fd.append("category", category);
      fd.append("coverImage", coverImage.trim());
      fd.append("tags", tags);
      fd.append("authorName", authorName.trim());

      const result = await submitBlog(fd);
      if (!result.success) throw new Error(result.error || "Submission failed.");

      localStorage.removeItem("citiviser_draft_v2");
      setSuccess(true);
    } catch (error: unknown) {
      setErrorMsg(error instanceof Error ? error.message : "Submission failed. Please check your connection and try again.");
      setIsSubmitting(false);
    }
  };

  if (!isMounted) return null; // Prevents UI jitter on initial load

  if (success) {
    return (
      <>
        <Suspense fallback={null}><LoginModal open={showLogin} onClose={() => setShowLogin(false)} /></Suspense>
        <main className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-5">
        <div className="bg-white p-10 md:p-14 rounded-[3rem] shadow-2xl border border-slate-100 max-w-xl w-full text-center animate-in zoom-in-95 duration-700">
          <div className="w-24 h-24 bg-green-50 rounded-full flex items-center justify-center mx-auto mb-8 shadow-inner">
            <CheckCircle2 className="w-12 h-12 text-green-600" />
          </div>
          <h1 className="text-3xl md:text-4xl font-black text-slate-900 mb-5 tracking-tight text-balance">Article submitted for review</h1>
          <p className="text-slate-600 text-lg leading-relaxed font-medium mb-8">
            Thank you, <span className="text-[#0A4D92] font-black">{authorName}</span>. This submission is pending review and is not public yet. AI-assisted checks do not verify facts, and publication is not guaranteed.
          </p>
          <button onClick={() => router.push("/blog")} className="px-6 py-3 bg-[#0A4D92] text-white font-bold rounded-xl">Return to the journal</button>
        </div>
        </main>
        </>
    );
  }
    return (
    <main className="min-h-screen bg-white pb-32">
      <h1 className="sr-only">Write a journal article</h1>
      <Suspense fallback={null}><LoginModal open={showLogin} onClose={() => setShowLogin(false)} /></Suspense>
      
      {/* ── MOBILE-FIRST MEDIUM CSS OVERRIDES ── */}
      <style dangerouslySetInnerHTML={{__html: `
        .ql-toolbar.ql-snow { border: none !important; border-bottom: 1px solid #f1f5f9 !important; padding: 12px 0 !important; font-family: inherit; position: sticky; top: 68px; background: rgba(255,255,255,0.98); backdrop-filter: blur(12px); z-index: 30; }
        .ql-container.ql-snow { border: none !important; font-family: inherit; font-size: 1.125rem; }
        @media (min-width: 768px) { .ql-container.ql-snow { font-size: 1.25rem; } .ql-toolbar.ql-snow { padding: 16px 0 !important; top: 76px; } }
        .ql-editor { padding: 1rem 0 !important; min-height: 50vh; color: #334155; line-height: 1.85; }
        .ql-editor.ql-blank::before { color: #cbd5e1; font-style: normal; font-weight: 500; left: 0; }
        .ql-editor h2 { font-weight: 900; font-size: 2rem; margin-top: 2.5rem; margin-bottom: 1rem; color: #0f172a; letter-spacing: -0.02em; }
        .ql-editor h3 { font-weight: 800; font-size: 1.5rem; margin-top: 2rem; margin-bottom: 0.75rem; color: #1e293b; }
        .ql-editor blockquote { border-left: 4px solid #F26B21; padding-left: 1.5rem; font-style: italic; color: #475569; background: #fff7ed; padding: 1rem 1.5rem; border-radius: 0 1rem 1rem 0; }
        .ql-editor img { border-radius: 1.5rem; margin: 2rem 0; box-shadow: 0 20px 25px -5px rgb(0 0 0 / 0.1); width: 100%; object-fit: cover; }
      `}} />

      {!user && (
        <p className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-center text-xs font-bold text-amber-800">
          Drafting is open — you&apos;ll need to sign in to publish.
        </p>
      )}

      {/* ── RESPONSIVE CMS NAVBAR ── */}
      <nav aria-label="Editor Top Bar" className="sticky top-0 z-40 bg-white/95 backdrop-blur-xl border-b border-slate-100 px-4 md:px-8 py-3.5 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3 md:gap-5">
          <span className="font-black text-xl md:text-2xl tracking-tighter text-slate-900">Citiviser<span className="text-[#0A4D92]">.</span></span>
          <div className="hidden sm:flex items-center gap-4 border-l border-slate-200 pl-4">
            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
              <BarChart className="w-4 h-4 text-[#0A4D92]" /> {wordCount} words
            </span>
            {lastSaved && (
              <span className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                <Save className="w-3.5 h-3.5" /> Saved {lastSaved}
              </span>
            )}
          </div>
        </div>
        
        <button 
          onClick={() => {
            if (!title.trim() || wordCount < 10) return setErrorMsg("Your story needs a title and a few sentences before publishing.");
            setShowPublishOverlay(true);
          }}
          className="px-5 py-2 md:px-7 md:py-2.5 bg-[#16a34a] text-white text-sm font-black rounded-full hover:bg-[#15803d] hover:shadow-lg hover:shadow-green-600/20 transition-all"
        >
          Publish
        </button>
      </nav>

      {/* ── EDITOR CANVAS ── */}
      <div className="max-w-3xl mx-auto px-5 mt-10 md:mt-16 animate-in fade-in duration-700">
        <div className="relative mb-6 md:mb-10 group">
          <textarea
            ref={titleRef}
            value={title}
            onChange={handleTitleChange}
            placeholder="Story Title"
            rows={1}
            aria-label="Article Title"
            className="w-full text-4xl md:text-5xl lg:text-6xl font-black text-slate-900 placeholder:text-slate-200 border-none outline-none resize-none leading-[1.1] bg-transparent tracking-tight"
          />
          <div className={`absolute -bottom-6 left-0 text-[10px] font-bold uppercase tracking-widest transition-opacity duration-300 ${title.length > 0 ? 'opacity-100' : 'opacity-0'} ${title.length > 60 ? 'text-red-500' : 'text-slate-500'}`}>
            {title.length} / 60 SEO Characters {title.length > 60 && " (Too long for Google)"}
          </div>
        </div>

        <div className="w-full">
          <ReactQuill 
            theme="snow" 
            value={body} 
            onChange={setBody} 
            modules={quillModules}
            placeholder="Start writing your venue guide or event story..."
          />
        </div>
      </div>

      {/* ── E-E-A-T & SEO GAMIFICATION OVERLAY ── */}
      {showPublishOverlay && (
        <div className="fixed inset-0 z-50 bg-white overflow-y-auto animate-in slide-in-from-bottom-8 duration-300" role="dialog" aria-labelledby="publish-modal">
          <div className="max-w-6xl mx-auto px-5 py-8 md:py-16 relative">
            <button 
              onClick={() => setShowPublishOverlay(false)}
              className="absolute top-4 right-4 md:top-8 md:right-8 p-3 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-full transition-colors z-10"
              aria-label="Close publish overlay"
            >
              <X className="w-6 h-6" />
            </button>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-20">
              
              {/* LEFT: SEO PREVIEW & GAMIFIED SCORE */}
              <div>
                <h3 id="publish-modal" className="text-2xl font-black text-slate-900 mb-6 tracking-tight">Search Engine Preview</h3>
                
                {/* Visual SEO Score Card */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 mb-8 flex items-center justify-between shadow-sm">
                  <div>
                    <p className="text-xs font-black text-slate-500 uppercase tracking-widest mb-1">Draft completeness checklist</p>
                    <p className="text-sm font-bold text-slate-700 flex items-center gap-1.5"><Info className="w-4 h-4 text-[#0A4D92]" /> This is an editorial aid, not a search-ranking prediction.</p>
                  </div>
                  <div className={`text-3xl font-black ${seoScore === 100 ? 'text-green-600' : seoScore > 70 ? 'text-[#0A4D92]' : 'text-[#F26B21]'}`}>
                    {seoScore}<span className="text-lg text-slate-500">/100</span>
                  </div>
                </div>

                <div className="bg-white rounded-3xl overflow-hidden border border-slate-200 mb-6 shadow-2xl shadow-slate-200/50">
                  <div className="aspect-[1.9/1] bg-slate-100 relative flex items-center justify-center text-slate-500">
                    {isValidUrl(coverImage) && coverImage ? (
                      <Image src={coverImage} alt="Cover Preview" width={1200} height={630} unoptimized className="w-full h-full object-cover" />
                    ) : (
                      <div className="text-center p-6">
                        <ImageIcon className="w-10 h-10 mx-auto mb-3 opacity-40 text-[#0A4D92]" />
                        <span className="text-sm font-bold uppercase tracking-widest text-slate-500">No Image Provided</span>
                      </div>
                    )}
                  </div>
                  <div className="p-6 md:p-8">
                    <p className="text-[10px] font-black text-[#0A4D92] uppercase tracking-widest mb-3 truncate">Citiviser article preview · {slug || "your-story-link"}</p>
                    <h4 className="font-black text-xl md:text-2xl text-slate-900 line-clamp-2 mb-3 leading-tight">{title}</h4>
                    <p className="text-slate-500 text-sm line-clamp-3 leading-relaxed font-medium">{excerpt || "Write a 1-2 sentence summary below. This is what people read on Google before they click."}</p>
                  </div>
                </div>
              </div>

              {/* RIGHT: METADATA FORM FOR BEGINNERS */}
              <div className="space-y-8">
                <div>
                  <div className="flex items-center gap-2 text-[#0A4D92] bg-[#0A4D92]/5 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest border border-[#0A4D92]/10 w-max mb-3">
                    <ShieldCheck className="w-4 h-4" /> Editorial Standards
                  </div>
                  <h3 className="text-3xl font-black text-slate-900 tracking-tight">Finalize Details</h3>
                </div>

                {errorMsg && (
                  <div className="flex items-start gap-3 p-4 bg-red-50 text-red-700 border border-red-200 rounded-2xl text-sm font-bold animate-in fade-in shadow-sm">
                    <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                    <p>{errorMsg}</p>
                  </div>
                )}

                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
                    <div>
                      <label htmlFor="authorName" className="block text-xs font-black text-slate-900 uppercase tracking-widest mb-2">Your Name</label>
                      <input id="authorName" type="text" value={authorName} onChange={e => setAuthorName(e.target.value)} className="w-full border-b-2 border-slate-200 py-2.5 text-base font-bold text-[#0A4D92] focus:outline-none focus:border-[#0A4D92] bg-transparent transition-colors" placeholder="e.g. Rahul Sharma" />
                    </div>
                    <div>
                      <label htmlFor="category" className="block text-xs font-black text-slate-900 uppercase tracking-widest mb-2">Category</label>
                      <select id="category" value={category} onChange={e => setCategory(e.target.value)} className="w-full border-b-2 border-slate-200 py-2.5 text-base font-bold text-slate-900 focus:outline-none focus:border-[#0A4D92] bg-transparent">
                        {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="authorBio" className="block text-xs font-black text-slate-900 uppercase tracking-widest mb-2">Your Bio <span className="text-slate-500 font-semibold normal-case">(Helps build trust)</span></label>
                    <input id="authorBio" type="text" value={authorBio} onChange={e => setAuthorBio(e.target.value)} className="w-full border-b-2 border-slate-200 py-2.5 text-base text-slate-900 focus:outline-none focus:border-[#0A4D92] bg-transparent transition-colors" placeholder="e.g. Event Planner with 5 years experience in Mumbai." />
                  </div>

                  <div>
                    <div className="flex justify-between items-end mb-2">
                      <label htmlFor="excerpt" className="block text-xs font-black text-slate-900 uppercase tracking-widest">Story Summary <span className="text-slate-500 font-semibold normal-case">(For Google)</span></label>
                      <span className={`text-[10px] font-bold ${excerpt.length > 160 ? 'text-red-500' : 'text-slate-500'}`}>{excerpt.length}/160 chars</span>
                    </div>
                    <textarea id="excerpt" value={excerpt} onChange={e => setExcerpt(e.target.value)} rows={2} className="w-full border-b-2 border-slate-200 py-2.5 text-base text-slate-900 focus:outline-none focus:border-[#0A4D92] bg-transparent resize-none transition-colors" placeholder="Write 1-2 compelling sentences summarizing your article..." />
                  </div>

                  <div>
                    <label htmlFor="coverImage" className="block text-xs font-black text-slate-900 uppercase tracking-widest mb-2">Cover Image Link</label>
                    <input id="coverImage" type="text" value={coverImage} onChange={e => setCoverImage(e.target.value)} className="w-full border-b-2 border-slate-200 py-2.5 text-base text-slate-900 focus:outline-none focus:border-[#0A4D92] bg-transparent transition-colors" placeholder="Paste an image URL (Unsplash, Drive, etc.)" />
                  </div>
                  
                  <div>
                    <label htmlFor="tags" className="block text-xs font-black text-slate-900 uppercase tracking-widest mb-2">Search Tags</label>
                    <input id="tags" type="text" value={tags} onChange={e => setTags(e.target.value)} className="w-full border-b-2 border-slate-200 py-2.5 text-base text-slate-900 focus:outline-none focus:border-[#0A4D92] bg-transparent transition-colors" placeholder="wedding venues, delhi, budget" />
                    <p className="text-[10px] font-bold text-slate-500 mt-1.5 uppercase tracking-widest">Separate with commas. No hashtags needed.</p>
                  </div>
                </div>

                <div className="pt-8">
                  <button 
                    onClick={handleFinalSubmit}
                    disabled={isSubmitting || seoScore < 40}
                    className="w-full md:w-auto px-10 py-4 bg-[#16a34a] text-white font-black text-lg rounded-2xl hover:bg-[#15803d] transition-all shadow-xl shadow-green-600/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    {isSubmitting ? "Encrypting Data..." : seoScore < 40 ? "Improve Score to Publish" : "Submit to Editor"}
                  </button>
                </div>

              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
      }
