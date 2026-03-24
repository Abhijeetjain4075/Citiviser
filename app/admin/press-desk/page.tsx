"use client";

/**
 * CITIVISER | ADMIN PRESS DESK (SECURE ROUTE)
 * ─────────────────────────────────────────────────────────────────────────────
 * AUDITED LOGIC:
 * - AI Bypass: Forces `status: "published"` and `aiApproved: true`.
 * - Category Lock: Hardcodes "Official Announcement". No dropdown available.
 * - Security Gate: Strict email validation to prevent unauthorized access.
 * - Anti-Collision Slug: Automatically generates unique URLs for every post.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { auth, db, storage } from "@/lib/firebase"; // Ensure this path matches your client config
import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { onAuthStateChanged } from "firebase/auth";
import { ShieldAlert, Send, Image as ImageIcon, Loader2 } from "lucide-react";

// Dynamically import ReactQuill to prevent Server-Side Rendering (SSR) crashes
const ReactQuill = dynamic(() => import("react-quill"), { ssr: false });
import "react-quill/dist/quill.snow.css";

// ── 1. SECURITY CONFIGURATION ────────────────────────────────────────────────
// Replace this with your exact admin email(s)
const ADMIN_EMAILS = ["YOUR_EMAIL@gmail.com", "admin@citiviser.com"];

export default function PressDesk() {
  const router = useRouter();
  
  // Auth State
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
  const [user, setUser] = useState<any>(null);

  // Form State
  const [title, setTitle] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");
  const [coverImage, setCoverImage] = useState<File | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);

  // ── 2. THE SECURITY GATE ───────────────────────────────────────────────────
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (currentUser && currentUser.email && ADMIN_EMAILS.includes(currentUser.email)) {
        setIsAuthorized(true);
        setUser(currentUser);
      } else {
        setIsAuthorized(false);
      }
    });
    return () => unsubscribe();
  }, []);

  // ── 3. AUTOMATIC SLUG GENERATOR (ANTI-COLLISION) ───────────────────────────
  const generateSlug = (text: string) => {
    const baseSlug = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
    const uniqueId = Math.floor(1000 + Math.random() * 9000); // 4-digit randomizer
    return `${baseSlug}-${uniqueId}`;
  };

  // ── 4. DIRECT-TO-PRODUCTION PUBLISH LOGIC ──────────────────────────────────
  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !content || !excerpt) return alert("Please fill out all text fields.");
    
    setIsPublishing(true);

    try {
      let coverImageUrl = "";

      // Handle Image Upload to Firebase Storage
      if (coverImage) {
        const storageRef = ref(storage, `announcements/${Date.now()}_${coverImage.name}`);
        const uploadTask = await uploadBytes(storageRef, coverImage);
        coverImageUrl = await getDownloadURL(uploadTask.ref);
      }

      // Payload Construction (Bypassing AI completely)
      const announcementData = {
        title,
        slug: generateSlug(title),
        excerpt,
        content,
        coverImage: coverImageUrl,
        category: "Official Announcement", // Hardcoded
        status: "published",             // Hardcoded bypass
        aiApproved: true,                // Hardcoded bypass
        authorId: user.uid,
        authorName: "Citiviser Press",
        createdAt: serverTimestamp(),
        publishedAt: serverTimestamp(),
      };

      // Write directly to the live 'blogs' collection
      await addDoc(collection(db, "blogs"), announcementData);

      // Redirect to the live newsroom page
      router.push("/announcements");
      
    } catch (error) {
      console.error("Publishing Error:", error);
      alert("An error occurred while publishing. Check the console.");
      setIsPublishing(false);
    }
  };

  // ── 5. UNAUTHORIZED STATE UI ───────────────────────────────────────────────
  if (isAuthorized === null) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-[#0A4D92]" /></div>;
  
  if (isAuthorized === false) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-3xl shadow-xl max-w-md w-full text-center border border-red-100">
          <ShieldAlert className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h1 className="text-2xl font-black text-slate-900 mb-2">Access Denied</h1>
          <p className="text-slate-500 mb-6">You do not have administrative clearance to access the Citiviser Press Desk.</p>
          <button onClick={() => router.push("/")} className="bg-slate-900 text-white font-bold px-6 py-3 rounded-xl w-full hover:bg-slate-800 transition-colors">
            Return to Home
          </button>
        </div>
      </div>
    );
  }

  // ── 6. SECURE PRESS DESK UI ────────────────────────────────────────────────
  return (
    <main className="min-h-screen bg-[#f8fafc] py-12 px-4 md:px-8">
      <div className="max-w-4xl mx-auto">
        
        {/* Header */}
        <div className="mb-8 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="bg-red-100 text-red-700 text-xs font-black px-2 py-1 rounded uppercase tracking-widest flex items-center gap-1">
                <ShieldAlert className="w-3 h-3" /> Secure Route
              </span>
              <span className="text-slate-500 text-sm font-bold">Admin Level Access</span>
            </div>
            <h1 className="text-3xl font-black text-slate-900 tracking-tight">Executive Press Desk</h1>
            <p className="text-slate-500 mt-1">Direct pipeline to the `/announcements` newsroom. AI bypass is ACTIVE.</p>
          </div>
        </div>

        {/* Editor Form */}
        <form onSubmit={handlePublish} className="space-y-6">
          
          <div className="bg-white p-6 md:p-8 rounded-3xl shadow-sm border border-slate-200">
            {/* Title */}
            <div className="mb-6">
              <label className="block text-sm font-bold text-slate-700 mb-2 uppercase tracking-wide">Announcement Title</label>
              <input 
                type="text" 
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Urgent Advisory: Government Mandates PNG Transition"
                className="w-full text-2xl font-black text-slate-900 placeholder:text-slate-300 border-none outline-none focus:ring-0 p-0"
              />
            </div>

            <hr className="border-slate-100 mb-6" />

            {/* Excerpt */}
            <div className="mb-6">
              <label className="block text-sm font-bold text-slate-700 mb-2 uppercase tracking-wide">Short Summary (Excerpt)</label>
              <textarea 
                required
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                placeholder="A brief 2-sentence summary that appears on the newsroom grid..."
                className="w-full text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-4 focus:outline-none focus:ring-2 focus:ring-[#0A4D92]/20 resize-none h-24"
              />
            </div>

            {/* Cover Image Upload */}
            <div className="mb-8">
              <label className="block text-sm font-bold text-slate-700 mb-2 uppercase tracking-wide">Hero Image (Optional)</label>
              <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-slate-200 border-dashed rounded-xl cursor-pointer bg-slate-50 hover:bg-slate-100 transition-colors">
                <div className="flex flex-col items-center justify-center pt-5 pb-6">
                  <ImageIcon className="w-8 h-8 text-slate-400 mb-2" />
                  <p className="text-sm text-slate-500 font-medium">
                    {coverImage ? coverImage.name : "Click to upload high-res cover image"}
                  </p>
                </div>
                <input type="file" className="hidden" accept="image/*" onChange={(e) => { if (e.target.files) setCoverImage(e.target.files[0]) }} />
              </label>
            </div>

            {/* Rich Text Editor */}
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2 uppercase tracking-wide">Official Statement</label>
              <div className="prose max-w-none">
                <ReactQuill 
                  theme="snow" 
                  value={content} 
                  onChange={setContent} 
                  className="bg-white h-64 mb-12"
                  placeholder="Draft the official advisory here. This bypasses AI and publishes exactly as written."
                />
              </div>
            </div>
          </div>

          {/* Submit Action */}
          <div className="flex justify-end">
            <button 
              type="submit" 
              disabled={isPublishing}
              className="bg-[#0A4D92] text-white font-black text-lg px-8 py-4 rounded-xl flex items-center gap-2 hover:bg-blue-800 transition-colors disabled:opacity-50"
            >
              {isPublishing ? (
                <><Loader2 className="w-5 h-5 animate-spin" /> Pushing to Production...</>
              ) : (
                <>Publish Directly to Live <Send className="w-5 h-5" /></>
              )}
            </button>
          </div>

        </form>
      </div>
    </main>
  );
          }

