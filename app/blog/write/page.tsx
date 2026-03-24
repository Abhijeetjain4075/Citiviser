"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase"; 
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { 
  Bold, Italic, Link as LinkIcon, List, ListOrdered, 
  Heading2, Heading3, Quote, Image as ImageIcon, CheckCircle2, 
  ShieldCheck, X, Eye, Edit3
} from "lucide-react";

const CATEGORIES = [
  "Wedding Tips", "Corporate Events", "Travel & Stays", 
  "Venue Guide", "City Spotlights", "Host Guide"
];

export default function MediumStyleWritingStudio() {
  const router = useRouter();
  
  // UI States
  const [activeTab, setActiveTab] = useState<"write" | "preview">("write");
  const [showPublishOverlay, setShowPublishOverlay] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  // Content States
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");

  // Metadata States (Hidden in Publish Overlay)
  const [authorName, setAuthorName] = useState("");
  const [authorBio, setAuthorBio] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [excerpt, setExcerpt] = useState("");
  const [tags, setTags] = useState("");
  const [coverImage, setCoverImage] = useState("");

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea to fit content (The Medium Effect)
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = textareaRef.current.scrollHeight + "px";
    }
  }, [body, activeTab]);

  const handleTitleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newTitle = e.target.value.replace(/\n/g, ""); // Prevent multi-line titles
    setTitle(newTitle);
    setSlug(newTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, ""));
    
    // Auto-resize title
    e.target.style.height = "auto";
    e.target.style.height = e.target.scrollHeight + "px";
  };

  // Markdown injection helpers
  const insertText = (prefix: string, suffix: string = "") => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = textarea.value;
    const selectedText = text.substring(start, end);
    const newText = text.substring(0, start) + prefix + selectedText + suffix + text.substring(end);
    
    setBody(newText);
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + prefix.length, end + prefix.length);
    }, 0);
  };

  const handleFinalSubmit = async () => {
    if (!authorName || !excerpt) {
      alert("Please provide your name and a short summary before submitting.");
      return;
    }

    setIsSubmitting(true);
    try {
      const blogRef = doc(db, "blogs", slug);
      
      // Save as pending_ai to protect EEAT authority
      await setDoc(blogRef, {
        title,
        slug,
        category,
        excerpt,
        coverImage, 
        tags: tags.split(",").map(t => t.trim()).filter(Boolean),
        body,
        status: "pending_ai", 
        authorName,
        authorBio,
        aiApproved: false, 
        seoTitle: `${title} | Citiviser Community`,
        readTime: Math.ceil(body.split(" ").length / 200) || 1,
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
      
      {/* ── NAVBAR (Medium Style) ── */}
      <nav className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-slate-100 px-4 md:px-8 py-4 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <span className="font-black text-xl tracking-tighter text-slate-900">Citiviser<span className="text-[#0A4D92]">.</span></span>
          <span className="hidden md:inline-block text-xs font-bold text-slate-400 bg-slate-100 px-2 py-1 rounded">Draft</span>
        </div>
        
        <div className="flex items-center gap-4">
          <div className="flex bg-slate-100 p-1 rounded-full">
            <button 
              onClick={() => setActiveTab("write")} 
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-bold transition-all ${activeTab === "write" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"}`}
            >
              <Edit3 className="w-3.5 h-3.5" /> Write
            </button>
            <button 
              onClick={() => setActiveTab("preview")} 
              className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-bold transition-all ${activeTab === "preview" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-900"}`}
            >
              <Eye className="w-3.5 h-3.5" /> Preview
            </button>
          </div>
          
          <button 
            onClick={() => {
              if (!title || !body) return alert("Please write a title and story first.");
              setShowPublishOverlay(true);
            }}
            className="px-5 py-2 bg-green-600 text-white text-sm font-bold rounded-full hover:bg-green-700 transition-colors"
          >
            Publish
          </button>
        </div>
      </nav>

      {/* ── EDITOR CANVAS ── */}
      <div className="max-w-3xl mx-auto px-5 mt-12 md:mt-20">
        
        {activeTab === "write" ? (
          <div className="animate-in fade-in duration-500">
            {/* Minimalist Floating Toolbar */}
            <div className="sticky top-24 z-30 flex items-center gap-1 bg-white border border-slate-200 shadow-sm px-3 py-2 rounded-xl mb-8 w-max mx-auto md:mx-0">
              <button onClick={() => insertText("**", "**")} className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"><Bold className="w-4 h-4" /></button>
              <button onClick={() => insertText("_", "_")} className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"><Italic className="w-4 h-4" /></button>
              <div className="w-px h-5 bg-slate-200 mx-1" />
              <button onClick={() => insertText("## ")} className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"><Heading2 className="w-4 h-4" /></button>
              <button onClick={() => insertText("### ")} className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"><Heading3 className="w-4 h-4" /></button>
              <div className="w-px h-5 bg-slate-200 mx-1" />
              <button onClick={() => insertText("- ")} className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"><List className="w-4 h-4" /></button>
              <button onClick={() => insertText("1. ")} className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"><ListOrdered className="w-4 h-4" /></button>
              <div className="w-px h-5 bg-slate-200 mx-1" />
              <button onClick={() => insertText("> ")} className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"><Quote className="w-4 h-4" /></button>
              <button onClick={() => insertText("[Link Text](https://)")} className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"><LinkIcon className="w-4 h-4" /></button>
              <button onClick={() => insertText("![Alt Text](https://)")} className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"><ImageIcon className="w-4 h-4" /></button>
            </div>

            {/* Seamless Title Input */}
            <textarea
              value={title}
              onChange={handleTitleChange}
              placeholder="Title"
              rows={1}
              className="w-full text-4xl md:text-5xl lg:text-6xl font-black text-slate-900 placeholder:text-slate-300 border-none outline-none resize-none leading-tight mb-6 bg-transparent"
            />

            {/* Seamless Body Input */}
            <textarea
              ref={textareaRef}
              value={body}
              onChange={e => setBody(e.target.value)}
              placeholder="Tell your story..."
              className="w-full text-lg md:text-xl font-serif text-slate-800 placeholder:text-slate-300 border-none outline-none resize-none leading-relaxed bg-transparent min-h-[50vh]"
            />
          </div>
        ) : (
          <div className="animate-in fade-in duration-500">
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-black text-slate-900 leading-tight mb-12">
              {title || "Untitled Story"}
            </h1>
            <div className="prose prose-lg prose-slate max-w-none prose-headings:font-black prose-p:font-serif prose-a:text-[#0A4D92]">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {body || "Your story preview will appear here."}
              </ReactMarkdown>
            </div>
          </div>
        )}
      </div>

      {/* ── PUBLISH OVERLAY (Medium Style Slide-In) ── */}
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
                      
