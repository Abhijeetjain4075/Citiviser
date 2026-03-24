"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase"; 
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { 
  Bold, Italic, Link as LinkIcon, List, ListOrdered, 
  Heading2, Heading3, Quote, Send, Image as ImageIcon, CheckCircle2, ShieldCheck, PenTool 
} from "lucide-react";

const CATEGORIES = [
  "Wedding Tips", "Corporate Events", "Travel & Stays", 
  "Venue Guide", "City Spotlights", "Host Guide"
];

export default function PublicWritingStudio() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  // Author & Data States
  const [authorName, setAuthorName] = useState("");
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [excerpt, setExcerpt] = useState("");
  const [tags, setTags] = useState("");
  const [body, setBody] = useState("");

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-generate URL slug from title
  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTitle = e.target.value;
    setTitle(newTitle);
    setSlug(newTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, ""));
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

  const handlePublish = async () => {
    if (!title || !authorName || !body) {
      alert("Please fill in your Name, Article Title, and the Story content.");
      return;
    }

    setIsSubmitting(true);
    try {
      const blogRef = doc(db, "blogs", slug);
      // 5. EEAT: Safely storing as 'pending_ai' so it doesn't pollute the live site
      await setDoc(blogRef, {
        title,
        slug,
        category,
        excerpt,
        coverImage: "", // Can be mapped to a default based on category later
        tags: tags.split(",").map(t => t.trim()).filter(Boolean),
        body,
        status: "pending_ai", 
        authorName,
        aiApproved: false, 
        seoTitle: `${title} | Citiviser Community`,
        readTime: Math.ceil(body.split(" ").length / 200),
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
      <main className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-5">
        <div className="bg-white p-10 rounded-[2.5rem] shadow-xl border border-slate-100 max-w-lg w-full text-center">
          <div className="w-20 h-20 bg-green-50 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle2 className="w-10 h-10 text-green-500" />
          </div>
          <h1 className="text-3xl font-black text-slate-900 mb-4">Story Submitted!</h1>
          <p className="text-slate-500 font-medium leading-relaxed mb-8">
            Thank you, {authorName}. Your article is now in our queue. Our AI Engine will verify the content for quality and authenticity before publishing it to the Citiviser community.
          </p>
          <button onClick={() => router.push('/blog')} className="px-8 py-4 bg-[#0A4D92] text-white font-black rounded-xl w-full">
            Return to Insights
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8 pt-24 pb-24">
      <div className="max-w-[1400px] mx-auto">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-8 gap-4">
          <div>
            <span className="flex items-center gap-1.5 text-[#0A4D92] font-black text-xs uppercase tracking-widest mb-2">
              <PenTool className="w-4 h-4" /> Community Publishing
            </span>
            <h1 className="text-3xl md:text-4xl font-black text-slate-900 tracking-tight">Write your story.</h1>
            <p className="text-slate-500 font-medium text-sm md:text-base mt-2 max-w-2xl">
              Share your venue reviews, wedding planning tips, and corporate event strategies with thousands of planners across India. All submissions are AI-verified for quality.
            </p>
          </div>
          <button 
            onClick={handlePublish} 
            disabled={isSubmitting} 
            className="px-8 py-4 bg-[#0A4D92] text-white font-black rounded-xl hover:bg-blue-900 transition-all shadow-lg flex items-center gap-2 w-full md:w-auto justify-center"
          >
            {isSubmitting ? <span className="animate-pulse">Submitting...</span> : <><Send className="w-5 h-5" /> Submit for Review</>}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* LEFT: Metadata Form */}
          <div className="lg:col-span-4 space-y-6">
            <div className="bg-white p-6 md:p-8 rounded-[2rem] shadow-sm border border-slate-200">
              <div className="flex items-center gap-2 text-green-600 bg-green-50 px-4 py-2 rounded-lg text-xs font-black uppercase tracking-widest mb-6 border border-green-100">
                <ShieldCheck className="w-4 h-4" /> AI Verification Queue
              </div>
              
              <div className="space-y-5">
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1.5">Your Full Name</label>
                  <input type="text" value={authorName} onChange={e => setAuthorName(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-bold focus:outline-none focus:border-[#0A4D92] transition-colors" placeholder="e.g. Rahul Sharma" />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1.5">Article Title</label>
                  <input type="text" value={title} onChange={handleTitleChange} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-bold focus:outline-none focus:border-[#0A4D92] transition-colors" placeholder="e.g. How to plan a corporate retreat in Goa" />
                </div>
                
                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1.5">Category</label>
                  <select value={category} onChange={e => setCategory(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-bold focus:outline-none focus:border-[#0A4D92]">
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1.5">Short Summary (1-2 sentences)</label>
                  <textarea value={excerpt} onChange={e => setExcerpt(e.target.value)} rows={3} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#0A4D92] resize-none" placeholder="What is this article about?" />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 mb-1.5">Tags (Comma separated)</label>
                  <input type="text" value={tags} onChange={e => setTags(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-[#0A4D92]" placeholder="goa, corporate, travel" />
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: Markdown Split-Pane Editor */}
          <div className="lg:col-span-8 flex flex-col h-[800px] bg-white rounded-[2rem] shadow-sm border border-slate-200 overflow-hidden">
            
            <div className="bg-[#0b1120] p-2 flex items-center gap-1 overflow-x-auto border-b border-slate-800">
              <button onClick={() => insertText("**", "**")} className="p-2.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"><Bold className="w-4 h-4" /></button>
              <button onClick={() => insertText("_", "_")} className="p-2.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"><Italic className="w-4 h-4" /></button>
              <div className="w-px h-6 bg-slate-700 mx-2" />
              <button onClick={() => insertText("## ")} className="p-2.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"><Heading2 className="w-4 h-4" /></button>
              <button onClick={() => insertText("### ")} className="p-2.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"><Heading3 className="w-4 h-4" /></button>
              <div className="w-px h-6 bg-slate-700 mx-2" />
              <button onClick={() => insertText("- ")} className="p-2.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"><List className="w-4 h-4" /></button>
              <button onClick={() => insertText("1. ")} className="p-2.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"><ListOrdered className="w-4 h-4" /></button>
              <div className="w-px h-6 bg-slate-700 mx-2" />
              <button onClick={() => insertText("> ")} className="p-2.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"><Quote className="w-4 h-4" /></button>
              <button onClick={() => insertText("[Link Text](https://)")} className="p-2.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"><LinkIcon className="w-4 h-4" /></button>
              <button onClick={() => insertText("![Alt Text](https://)")} className="p-2.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"><ImageIcon className="w-4 h-4" /></button>
            </div>

            <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
              <textarea
                ref={textareaRef}
                value={body}
                onChange={e => setBody(e.target.value)}
                placeholder="Start writing your story here..."
                className="flex-1 w-full p-8 bg-slate-50 text-slate-800 font-mono text-[14px] leading-relaxed focus:outline-none resize-none md:border-r border-slate-200"
              />
              <div className="flex-1 w-full p-8 overflow-y-auto bg-white">
                <p className="text-xs font-black text-slate-400 uppercase tracking-widest mb-6">Live Preview</p>
                <div className="prose prose-slate max-w-none prose-headings:font-black prose-a:text-[#0A4D92]">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {body || "*Your formatted preview will appear here...*"}
                  </ReactMarkdown>
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>
    </main>
  );
        }
      
