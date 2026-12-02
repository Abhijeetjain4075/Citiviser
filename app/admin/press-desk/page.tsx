"use client";

/**
 * CITIVISER | EXECUTIVE PRESS DESK (SECURE ENV VERSION)
 * ─────────────────────────────────────────────────────────────────────────────
 * AUDITED LOGIC:
 * - Security: useAuth().isAdmin (bootstrap therealabhijeetjain@gmail.com OR Supabase app_metadata claim).
 * - Image Engine: Cloudinary via NEXT_PUBLIC Environment Variables.
 * - Anti-Hang: Replaced serverTimestamp with ISO strings for mobile stability.
 * - Routing: Hard redirect prevents Next.js client-side freezing.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import React, { useState, useEffect } from "react";
import { useAuth } from "@/components/AuthProvider";
import { publishAnnouncement } from "@/app/actions/admin";
import { toast } from "@/components/Toast";
import { ShieldAlert, Send, Image as ImageIcon, Loader2, CheckCircle2 } from "lucide-react";

// ── 1. SECURE CONFIGURATION (Pulls from Vercel ENVs) ─────────────────────────
// FIX (found during login-bug investigation): removed a hardcoded
// ADMIN_EMAILS = ["therealabhijeetjain@gmail.com"] array that bypassed the
// multi-admin custom-claims system entirely -- the same class of bug just
// fixed in app/admin/leads/page.tsx. useAuth()'s isAdmin is the single
// correct source of truth (bootstrap email OR real custom claim).
const CLOUDINARY_CLOUD_NAME = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME; 
const CLOUDINARY_UPLOAD_PRESET = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

export default function PressDesk() {
  const { user, isAdmin, loading: authLoading } = useAuth();

  // Auth & Security States
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);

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
    if (authLoading) return;
    setIsAuthorized(!!user && isAdmin);
  }, [user, isAdmin, authLoading]);

  // ── 4. CLOUDINARY UPLOAD ENGINE ────────────────────────────────────────────
  const uploadToCloudinary = async (file: File): Promise<string> => {
    if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_UPLOAD_PRESET) {
      toast.error("Missing Cloudinary environment variables — uploads are disabled on this deployment.");
      return "";
    }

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
        toast.error(`Image upload failed: ${data.error?.message || "Unknown error"}. Please try again.`);
        setUploadingImage(false);
        return "";
      }

      setUploadingImage(false);
      return data.secure_url;
    } catch {
      setUploadingImage(false);
      toast.error("Network error while uploading the image. Check your connection.");
      return "";
    }
  };

  // ── 5. FINAL PUBLISH LOGIC (ANTI-HANG VERSION) ─────────────────────────────
  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return toast.error("Session expired — please sign in again.");
    if (!title || !content || !excerpt) return toast.error("All text fields are required before publishing.");
    
    setIsPublishing(true);

    try {
      let finalImageUrl = "";
      
      if (coverImage) {
        finalImageUrl = await uploadToCloudinary(coverImage);
        if (!finalImageUrl) {
          setIsPublishing(false);
          return; 
        }
      }

      const announcementData = new FormData();
      announcementData.append("title", title);
      announcementData.append("excerpt", excerpt);
      announcementData.append("content", content);
      if (finalImageUrl) announcementData.append("coverImage", finalImageUrl);

      // Push to Postgres via the admin-gated server action (identity and
      // authorization are re-verified server-side; content is sanitized
      // before persistence).
      const result = await publishAnnouncement(announcementData);
      if (!result.success) {
        toast.error(`Publish failed: ${result.error || "Unknown error"}`);
        setIsPublishing(false);
        return;
      }
      
      // Hard Redirect to clear memory
      window.location.href = "/announcements";
      
    } catch (error: unknown) {
      console.error("Critical Publish Error:", error);
      toast.error(`Publish failed: ${error instanceof Error ? error.message : "Unknown error"}`);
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
            <p className="text-sm font-black text-slate-800">{user?.email}</p>
          </div>
        </div>

        <form onSubmit={handlePublish} className="space-y-8">
          <div className="bg-white p-8 md:p-12 rounded-[3rem] shadow-sm border border-slate-200 relative overflow-hidden">
            <div className="mb-10">
              <label className="block text-[0.65rem] font-black text-slate-400 mb-3 uppercase tracking-widest">Article Headline</label>
              <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="The headline that appears in search engines..." className="w-full text-3xl font-black text-slate-900 placeholder:text-slate-200 border-none outline-none p-0 focus:ring-0" />
            </div>

            <hr className="mb-10 border-slate-100" />

            <div className="mb-10">
              <label className="block text-[0.65rem] font-black text-slate-400 mb-3 uppercase tracking-widest">Search Preview (Excerpt)</label>
              <textarea required value={excerpt} onChange={(e) => setExcerpt(e.target.value)} placeholder="A compelling 2-sentence summary for the newsroom grid..." className="w-full text-lg text-slate-500 bg-slate-50 border border-slate-100 rounded-3xl p-6 focus:ring-4 focus:ring-blue-50 outline-none h-28 resize-none transition-all" />
            </div>

            <div className="mb-10">
              <label className="block text-[0.65rem] font-black text-slate-400 mb-3 uppercase tracking-widest">Cover Photography</label>
              <label className="flex flex-col items-center justify-center w-full h-40 border-2 border-slate-100 border-dashed rounded-[2rem] cursor-pointer bg-slate-50 hover:bg-blue-50/50 hover:border-[#0A4D92]/20 transition-all group">
                <div className="flex flex-col items-center justify-center">
                  {coverImage ? <CheckCircle2 className="w-10 h-10 text-green-500 mb-3" /> : <ImageIcon className="w-10 h-10 text-slate-200 mb-3 group-hover:text-[#0A4D92]/30 transition-colors" />}
                  <p className="text-sm text-slate-500 font-bold">{coverImage ? coverImage.name : "Select High-Res Image for Newsroom"}</p>
                </div>
                <input type="file" className="hidden" accept="image/*" onChange={(e) => { if (e.target.files) setCoverImage(e.target.files[0]) }} />
              </label>
            </div>

            <div>
              <label className="block text-[0.65rem] font-black text-slate-400 mb-3 uppercase tracking-widest">Official Statement Content</label>
              <textarea required value={content} onChange={(e) => setContent(e.target.value)} placeholder="Draft your full announcement letter here. Formatting is preserved." className="w-full text-slate-800 bg-white border border-slate-100 rounded-[2rem] p-8 focus:ring-4 focus:ring-blue-50 outline-none min-h-[450px] resize-y transition-all leading-relaxed" />
            </div>
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={isPublishing || uploadingImage} className="bg-[#0A4D92] text-white font-black text-xl px-12 py-5 rounded-3xl flex items-center gap-3 hover:bg-blue-800 hover:scale-[1.02] active:scale-[0.98] transition-all shadow-2xl shadow-blue-900/20 disabled:opacity-50 disabled:scale-100">
              {uploadingImage ? <><Loader2 className="w-6 h-6 animate-spin" /> Syncing with Cloudinary...</> : isPublishing ? <><Loader2 className="w-6 h-6 animate-spin" /> Pushing to Production...</> : <>Broadcast Announcement <Send className="w-6 h-6" /></>}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
      }



