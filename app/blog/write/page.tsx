"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { CheckCircle2, ShieldCheck, X, Image as ImageIcon } from "lucide-react";

// 1. DYNAMIC IMPORT: Prevents Next.js SSR crashes with rich text editors
import dynamic from "next/dynamic";
import "react-quill/dist/quill.snow.css";

// 🔥 FIX: Removed the @ts-expect-error comment because your package.json overrides fixed the root issue!
const ReactQuill = dynamic(() => import("react-quill"), { 
  ssr: false, 
  loading: () => <p className="text-slate-400 p-4 animate-pulse">Loading editor...</p> 
});

const CATEGORIES = [
  "Wedding Tips", "Corporate Events", "Travel & Stays", 
  "Venue Guide", "City Spotlights", "Host Guide"
];

export default function MediumStyleWritingStudio() {
  const router = useRouter();
  
  // UI States
  const [showPublishOverlay, setShowPublishOverlay] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  // Content States
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  // Metadata States
  const [authorName, setAuthorName] = useState("");
  const [authorBio, setAuthorBio] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [excerpt, setExcerpt] = useState("");
  const [tags, setTags] = useState("");
  const [coverImage, setCoverImage] = useState("");

  // Auto-generate URL slug from title
  const handleTitleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newTitle = e.target.value.replace(/\n/g, "");
    setTitle(newTitle);
    setSlug(newTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, ""));
    e.target.style.height = "auto";
    e.target.style.height = e.target.scrollHeight + "px";
  };

  // 2. QUILL TOOLBAR CONFIGURATION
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
    if (!authorName || !excerpt) {
      alert("Please provide your name and a short summary before submitting.");
      return;
    }

    setIsSubmitting(true);
    try {
      const blogRef = doc(db, "blogs", slug);
      
      await setDoc(blogRef, {
        title,
        slug,
        category,
        excerpt,
        coverImage, 
        tags: tags.split(",").map(t => t.trim()).filter(Boolean),
        body, // This is now clean HTML instead of Markdown
        status: "pending_ai", 
        authorName,
        authorBio,
        aiApproved: false, 
        seoTitle: `${title} | Citiviser Community`,
        readTime: Math.ceil(body.replace(/<[^>]*>?/gm, '').split(" ").length / 200) || 1, // Strip HTML to count words
        createdAt: serverTimestamp(),
        views: 0
      }, { merge: true });

      setSuccess(true);
      setTimeout(() => {
        router.push(`/blog`);
      }, 3000);
    } catch (error) {
      console.error("Error submitting blog:", error);
      alert("Failed to submit. Please try again.");
      setIsSubmitting(false);
    }
  };
    if (success) {
    return (
      <main className="min-h-screen bg-white flex flex-col items-center justify-center p-5">
        <div className="bg-white p-10 max-w-lg w-full text-center">
          <div className="w-20 h-20 bg-green-50 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="w-10 h-10 text-green-500" />
          </div>
          <h1 className="text-4xl font-black text-slate-900 mb-4 tracking-tight">Story Submitted.</h1>
          <p className="text-slate-500 text-lg leading-relaxed mb-8">
            Thank you, {authorName}. Our AI Engine is verifying your content. Once approved, it will be published to the Citiviser community.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-white pb-32">
      
      {/* ── STYLING OVERRIDE FOR QUILL TO MAKE IT LOOK LIKE MEDIUM ── */}
      <style dangerouslySetInnerHTML={{__html: `
        .ql-toolbar.ql-snow { border: none !important; border-bottom: 1px solid #e2e8f0 !important; padding: 12px 0 !important; font-family: inherit; }
        .ql-container.ql-snow { border: none !important; font-family: inherit; font-size: 1.125rem; }
        .ql-editor { padding: 0 !important; min-height: 50vh; color: #1e293b; line-height: 1.8; }
        .ql-editor h2 { font-weight: 900; font-size: 1.875rem; margin-top: 2rem; margin-bottom: 1rem; color: #0f172a; }
        .ql-editor h3 { font-weight: 800; font-size: 1.5rem; margin-top: 1.5rem; margin-bottom: 0.75rem; color: #0f172a; }
        .ql-editor p { margin-bottom: 1.5rem; }
        .ql-editor img { border-radius: 1rem; margin: 2rem 0; box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1); }
      `}} />

      {/* ── NAVBAR ── */}
      <nav className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-100 px-4 md:px-8 py-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <span className="font-black text-xl tracking-tighter text-slate-900">Citiviser<span className="text-[#0A4D92]">.</span></span>
          <span className="hidden md:inline-block text-xs font-bold text-slate-400 bg-slate-100 px-2 py-1 rounded">Draft</span>
        </div>
        
        <button 
          onClick={() => {
            if (!title || !body || body === "<p><br></p>") return alert("Please write a title and story first.");
            setShowPublishOverlay(true);
          }}
          className="px-5 py-2 bg-green-600 text-white text-sm font-bold rounded-full hover:bg-green-700 transition-colors"
        >
          Publish
        </button>
      </nav>

      {/* ── EDITOR CANVAS ── */}
      <div className="max-w-3xl mx-auto px-5 mt-12 md:mt-20 animate-in fade-in duration-500">
        
        {/* Seamless Title Input */}
        <textarea
          value={title}
          onChange={handleTitleChange}
          placeholder="Title"
          rows={1}
          className="w-full text-4xl md:text-5xl lg:text-6xl font-black text-slate-900 placeholder:text-slate-300 border-none outline-none resize-none leading-tight mb-6 bg-transparent"
        />

        {/* TRUE RICH TEXT EDITOR */}
        <div className="w-full">
          <ReactQuill 
            theme="snow" 
            value={body} 
            onChange={setBody} 
            modules={quillModules}
            placeholder="Tell your story..."
          />
        </div>
      </div>

      {/* ── PUBLISH OVERLAY ── */}
      {showPublishOverlay && (
        <div className="fixed inset-0 z-50 bg-white overflow-y-auto animate-in slide-in-from-bottom-8 duration-300">
          <div className="max-w-5xl mx-auto px-5 py-12 md:py-20 relative">
            <button 
              onClick={() => setShowPublishOverlay(false)}
              className="absolute top-6 right-6 p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-full transition-colors"
            >
              <X className="w-6 h-6" />
            </button>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-12 lg:gap-24">
              {/* Left Side: Story Preview Card */}
              <div>
                <h3 className="text-lg font-black text-slate-900 mb-6 tracking-tight">Story Preview</h3>
                <div className="bg-slate-50 rounded-2xl overflow-hidden border border-slate-200 mb-4">
                  <div className="aspect-video bg-slate-200 relative flex items-center justify-center text-slate-400">
                    {coverImage ? (
                      <img src={coverImage} alt="Cover" className="w-full h-full object-cover" />
                    ) : (
                      <div className="text-center p-6">
                        <ImageIcon className="w-8 h-8 mx-auto mb-2 opacity-50" />
                        <span className="text-sm font-bold">No Cover Image</span>
                      </div>
                    )}
                  </div>
                  <div className="p-6">
                    <h4 className="font-black text-xl text-slate-900 line-clamp-2 mb-2">{title}</h4>
                    <p className="text-slate-500 text-sm line-clamp-3 leading-relaxed">{excerpt || "Write a brief summary to see how your story will appear on the blog and search engines."}</p>
                  </div>
                </div>
                <p className="text-xs font-bold text-slate-400 text-center">Note: Changes here will affect how your story appears in public places like Citiviser’s homepage and Google search results.</p>
              </div>

              {/* Right Side: Publish Settings */}
              <div className="space-y-6">
                <div className="flex items-center gap-2 text-green-600 bg-green-50 px-4 py-2 rounded-lg text-xs font-black uppercase tracking-widest border border-green-100 w-max">
                  <ShieldCheck className="w-4 h-4" /> AI Verification Required
                </div>

                <p className="text-slate-600 text-sm font-medium">Add the final details below to submit your story for AI review.</p>

                <div className="space-y-5 pt-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1.5">Author Name</label>
                    <input type="text" value={authorName} onChange={e => setAuthorName(e.target.value)} className="w-full border-b-2 border-slate-200 py-2 text-sm font-bold text-slate-900 focus:outline-none focus:border-[#0A4D92] bg-transparent transition-colors" placeholder="e.g. Rahul Sharma" />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1.5">Author Bio / Credentials</label>
                    <input type="text" value={authorBio} onChange={e => setAuthorBio(e.target.value)} className="w-full border-b-2 border-slate-200 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#0A4D92] bg-transparent transition-colors" placeholder="e.g. Professional Event Planner in Mumbai" />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1.5">Short Summary (Meta Description)</label>
                    <textarea value={excerpt} onChange={e => setExcerpt(e.target.value)} rows={2} className="w-full border-b-2 border-slate-200 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#0A4D92] bg-transparent resize-none transition-colors" placeholder="Briefly describe what your story is about..." />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 mb-1.5">Cover Image URL</label>
                    <input type="text" value={coverImage} onChange={e => setCoverImage(e.target.value)} className="w-full border-b-2 border-slate-200 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#0A4D92] bg-transparent transition-colors" placeholder="https://images.unsplash.com/..." />
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1.5">Category</label>
                      <select value={category} onChange={e => setCategory(e.target.value)} className="w-full border-b-2 border-slate-200 py-2 text-sm font-bold text-slate-900 focus:outline-none focus:border-[#0A4D92] bg-transparent">
                        {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 mb-1.5">Topics (Tags)</label>
                      <input type="text" value={tags} onChange={e => setTags(e.target.value)} className="w-full border-b-2 border-slate-200 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#0A4D92] bg-transparent transition-colors" placeholder="wedding, travel, tips" />
                    </div>
                  </div>
                </div>

                <div className="pt-8">
                  <button 
                    onClick={handleFinalSubmit}
                    disabled={isSubmitting}
                    className="w-full md:w-auto px-8 py-3.5 bg-green-600 text-white font-black rounded-full hover:bg-green-700 transition-colors shadow-lg disabled:opacity-50 flex items-center justify-center"
                  >
                    {isSubmitting ? "Submitting..." : "Submit to AI Review"}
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
