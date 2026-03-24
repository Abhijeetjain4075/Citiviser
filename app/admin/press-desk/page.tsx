"use client";

/**
 * CITIVISER | EXECUTIVE PRESS DESK (FINAL AUDITED VERSION)
 * ─────────────────────────────────────────────────────────────────────────────
 * AUDITED LOGIC:
 * - Security: Strictly locked to 'therealabhijeetjain@gmail.com'.
 * - Image Engine: Direct Cloudinary Upload (dxkbnsc8e) - No Firebase Storage.
 * - AI Bypass: Forces 'published' status and 'aiApproved: true'.
 * - Build Stability: Dependency-free native editor (No ReactQuill).
 * - Anti-Hang: Replaced serverTimestamp with ISO strings for mobile stability.
 * - Routing: Hard redirect prevents Next.js client-side freezing.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import React, { useState, useEffect } from "react";
import { auth, db } from "@/lib/firebase"; 
import { collection, addDoc } from "firebase/firestore"; // Removed serverTimestamp
import { onAuthStateChanged } from "firebase/auth";
import { ShieldAlert, Send, Image as ImageIcon, Loader2, CheckCircle2 } from "lucide-react";

// ── 1. CONFIGURATION ─────────────────────────────────────────────────────────
const ADMIN_EMAILS = ["therealabhijeetjain@gmail.com"];
const CLOUDINARY_CLOUD_NAME = "dxkbnsc8e"; 
const CLOUDINARY_UPLOAD_PRESET = "citiviser_uploads";

export default function PressDesk() {
  
  // Auth & Security States
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
  const [user, setUser] = useState<any>(null);

  // Form Content States
  const [title, setTitle] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");
  const [coverImage, setCoverImage] = useState<File | null>(null);
  
  // Status States
  const [uploadingImage, setUploadingImage] = useState(false);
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

  // ── 3. UNIQUE SLUG GENERATOR ───────────────────────────────────────────────
  const generateSlug = (text: string) => {
    const baseSlug = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');
    return `${baseSlug}-${Math.floor(1000 + Math.random() * 9000)}`;
  };

  // ── 4. CLOUDINARY UPLOAD ENGINE (With Diagnostics) ─────────────────────────
  const uploadToCloudinary = async (file: File): Promise<string> => {
    setUploadingImage(true);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

    try {
      const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`, {
        method: "POST",
        body: formData,
      });
      
      const data = await res.json();

      if (!res.ok) {
        alert(`Cloudinary Error: ${data.error?.message || "Unknown error"}`);
        setUploadingImage(false);
        return "";
      }

      setUploadingImage(false);
      return data.secure_url;
    } catch (err) {
      setUploadingImage(false);
      alert("Network error: Check your connection.");
      return "";
    }
  };

  // ── 5. FINAL PUBLISH LOGIC (ANTI-HANG VERSION) ─────────────────────────────
  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !content || !excerpt) return alert("All text fields are required.");
    
    setIsPublishing(true);

    try {
      let finalImageUrl = "";
      
      // If an image is selected, push to Cloudinary first
      if (coverImage) {
        finalImageUrl = await uploadToCloudinary(coverImage);
        if (!finalImageUrl) {
          setIsPublishing(false);
          return; 
        }
      }

      // Construct the database object (Bypassing serverTimestamp)
      const announcementData = {
        title,
        slug: generateSlug(title),
        excerpt,
        content,
        coverImage: finalImageUrl || null,
        category: "Official Announcement",
        status: "published", 
        aiApproved: true,    
        authorId: user.uid,
        authorName: "Citiviser Press",
        createdAt: new Date().toISOString(), // 👈 Forces instant local time, stops mobile hangs
        publishedAt: new Date().toISOString(),
      };

      // Push directly to 'blogs' collection
      await addDoc(collection(db, "blogs"), announcementData);
      
      // 👈 Hard Redirect: Bypasses Next.js router crashes and instantly forces the new page
      window.location.href = "/announcements";
      
    } catch (error: any) {
      console.error("Critical Publish Error:", error);
      // 👈 Shows the EXACT Firebase error so we never have to guess again
      alert(`Publish Failed: ${error.message || "Unknown Error"}`); 
      setIsPublishing(false);
    }
  };

  // ── 6. ACCESS CONTROL UI ───────────────────────────────────────────────────
  if (isAuthorized === null) return (
    <div className="min-h-screen flex items-center justify-center bg-white">
      <Loader2 className="w-10 h-10 animate-spin text-[#0A4D92]" />
    </div>
  );
  
  if (isAuthorized === false) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white p-10 rounded-[2.5rem] shadow-2xl max-w-md w-full text-center border border-red-100">
          <ShieldAlert className="w-20 h-20 text-red-500 mx-auto mb-6" />
          <h1 className="text-3xl font-black text-slate-900 mb-3">CEO Access Required</h1>
          <p className="text-slate-500 mb-8 leading-relaxed">
            This route is strictly limited to Citiviser executive leadership. Unauthorized access attempts are logged.
          </p>
          <button onClick={() => window.location.href = "/"} className="bg-slate-900 text-white font-black px-8 py-4 rounded-2xl w-full hover:bg-black transition-all">
            Return to Safety
          </button>
        </div>
      </div>
    );
  }

  // ── 7. MAIN PRESS DESK UI ──────────────────────────────────────────────────
  return (
    <main className="min-h-screen bg-[#f8fafc] py-16 px-6">
      <div className="max-w-4xl mx-auto">
        
        {/* Header Section */}
        <div className="mb-10 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <span className="bg-[#0A4D92] text-white text-[0.65rem] font-black px-3 py-1 rounded-full uppercase tracking-widest shadow-sm">
                Executive Press Desk
              </span>
              <span className="text-slate-400 text-xs font-bold uppercase tracking-widest">AI Bypass Active</span>
            </div>
            <h1 className="text-4xl font-black text-slate-900 tracking-tight">Post Official Announcement</h1>
          </div>
          <div className="bg-white px-4 py-2 rounded-xl border border-slate-200 shadow-sm">
            <p className="text-[0.6rem] font-black text-slate-400 uppercase tracking-tighter">Authorized Admin</p>
            <p className="text-sm font-black text-slate-800">{user.email}</p>
          </div>
        </div>

        <form onSubmit={handlePublish} className="space-y-8">
          
          <div className="bg-white p-8 md:p-12 rounded-[3rem] shadow-sm border border-slate-200 relative overflow-hidden">
            
            {/* Title Input */}
            <div className="mb-10">
              <label className="block text-[0.65rem] font-black text-slate-400 mb-3 uppercase tracking-widest">Article Headline</label>
              <input 
                type="text" 
                required 
                value={title} 
                onChange={(e) => setTitle(e.target.value)} 
                placeholder="The headline that appears in search engines..." 
                className="w-full text-3xl font-black text-slate-900 placeholder:text-slate-200 border-none outline-none p-0 focus:ring-0" 
              />
            </div>

            <hr className="mb-10 border-slate-100" />

            {/* Excerpt Input */}
            <div className="mb-10">
              <label className="block text-[0.65rem] font-black text-slate-400 mb-3 uppercase tracking-widest">Search Preview (Excerpt)</label>
              <textarea 
                required 
                value={excerpt} 
                onChange={(e) => setExcerpt(e.target.value)} 
                placeholder="A compelling 2-sentence summary for the newsroom grid..." 
                className="w-full text-lg text-slate-500 bg-slate-50 border border-slate-100 rounded-3xl p-6 focus:ring-4 focus:ring-blue-50 outline-none h-28 resize-none transition-all" 
              />
            </div>

            {/* Cloudinary Image Picker */}
            <div className="mb-10">
              <label className="block text-[0.65rem] font-black text-slate-400 mb-3 uppercase tracking-widest">Cover Photography</label>
              <label className="flex flex-col items-center justify-center w-full h-40 border-2 border-slate-100 border-dashed rounded-[2rem] cursor-pointer bg-slate-50 hover:bg-blue-50/50 hover:border-[#0A4D92]/20 transition-all group">
                <div className="flex flex-col items-center justify-center">
                  {coverImage ? (
                    <CheckCircle2 className="w-10 h-10 text-green-500 mb-3" />
                  ) : (
                    <ImageIcon className="w-10 h-10 text-slate-200 mb-3 group-hover:text-[#0A4D92]/30 transition-colors" />
                  )}
                  <p className="text-sm text-slate-500 font-bold">
                    {coverImage ? coverImage.name : "Select High-Res Image for Newsroom"}
                  </p>
                </div>
                <input 
                  type="file" 
                  className="hidden" 
                  accept="image/*" 
                  onChange={(e) => { if (e.target.files) setCoverImage(e.target.files[0]) }} 
                />
              </label>
            </div>

            {/* Content Body */}
            <div>
              <label className="block text-[0.65rem] font-black text-slate-400 mb-3 uppercase tracking-widest">Official Statement Content</label>
              <textarea 
                required 
                value={content} 
                onChange={(e) => setContent(e.target.value)} 
                placeholder="Draft your full announcement letter here. Formatting is preserved." 
                className="w-full text-slate-800 bg-white border border-slate-100 rounded-[2rem] p-8 focus:ring-4 focus:ring-blue-50 outline-none min-h-[450px] resize-y transition-all leading-relaxed" 
              />
            </div>
          </div>

          {/* Action Button */}
          <div className="flex justify-end">
            <button 
              type="submit" 
              disabled={isPublishing || uploadingImage} 
              className="bg-[#0A4D92] text-white font-black text-xl px-12 py-5 rounded-3xl flex items-center gap-3 hover:bg-blue-800 hover:scale-[1.02] active:scale-[0.98] transition-all shadow-2xl shadow-blue-900/20 disabled:opacity-50 disabled:scale-100"
            >
              {uploadingImage ? (
                <><Loader2 className="w-6 h-6 animate-spin" /> Syncing with Cloudinary...</>
              ) : isPublishing ? (
                <><Loader2 className="w-6 h-6 animate-spin" /> Pushing to Production...</>
              ) : (
                <>Broadcast Announcement <Send className="w-6 h-6" /></>
              )}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
                  }
              
