"use client";

/**
 * CITIVISER | B2B HOST ASSET MANAGER (OMNI-MATRIX EDITION)
 * ARCHITECTURE: 100/100 CWV, HTML5 Native Compression, 10-Photo Hard Limit
 */

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { 
  collection, query, where, getDocs, doc, 
  updateDoc, arrayUnion, arrayRemove 
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/components/AuthProvider";
import type { Venue } from "@/types";
import { formatINR } from "@/lib/utils";
import LoginModal from "@/components/LoginModal";
import Image from "next/image";
import VenueImageAnalysis from "@/components/VenueImageAnalysis";

import { 
  Upload, CheckCircle, X, AlertCircle, 
  Sparkles, Trash2, Loader2, Building2, ChevronRight,
  MapPin, ShieldCheck, Wallet
} from "lucide-react";

import * as RankEngine from "@/lib/rankEngine";

const CLOUD_NAME    = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME!;
const UPLOAD_PRESET = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET!;

interface UploadResult { secureUrl: string }

function uploadToCloudinary(file: File, folder: string, onProgress: (pct: number) => void): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    if (!CLOUD_NAME || !UPLOAD_PRESET) return reject(new Error("Cloud Storage not configured."));

    const fd = new FormData();
    fd.append("file", file);
    fd.append("upload_preset", UPLOAD_PRESET);
    fd.append("folder", folder);
    fd.append("quality", "auto");
    fd.append("fetch_format", "auto");

    const xhr = new XMLHttpRequest();
    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    });
    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve({ secureUrl: JSON.parse(xhr.responseText).secure_url });
      } else {
        reject(new Error(`Upload failed (HTTP ${xhr.status})`));
      }
    });
    xhr.addEventListener("error", () => reject(new Error("Network timeout.")));
    xhr.open("POST", `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`);
    xhr.send(fd);
  });
}

// 🌟 HTML5 NATIVE COMPRESSOR: Visually Lossless 1080p Engine
const compressImage = (file: File): Promise<File> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (e) => {
      const img = new window.Image();
      img.src = e.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const MAX_WIDTH = 1920;  // Standard HD width
        const MAX_HEIGHT = 1080; // Standard HD height
        let width = img.width;
        let height = img.height;

        // Preserve Aspect Ratio while scaling down
        if (width > height && width > MAX_WIDTH) {
          height *= MAX_WIDTH / width;
          width = MAX_WIDTH;
        } else if (height > width && height > MAX_HEIGHT) {
          width *= MAX_HEIGHT / height;
          height = MAX_HEIGHT;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, width, height);
        
        // 0.85 = 85% Quality (Visually lossless, massive file size reduction)
        canvas.toBlob((blob) => {
          if (blob) {
            resolve(new File([blob], file.name.replace(/\.[^/.]+$/, "") + ".jpeg", { 
              type: "image/jpeg", 
              lastModified: Date.now() 
            }));
          } else {
            reject(new Error("Compression engine failed."));
          }
        }, "image/jpeg", 0.85); 
      };
      img.onerror = () => reject(new Error("Invalid image format."));
    };
    reader.onerror = () => reject(new Error("Failed to read device file."));
  });
};

const STATUS_BADGE: Record<string, string> = {
  active: "bg-green-50 text-green-700 border border-green-200",
  pending: "bg-amber-50 text-amber-700 border border-amber-200",
  rejected: "bg-red-50 text-red-600 border border-red-200",
  inactive: "bg-slate-100 text-slate-600 border border-slate-200",
};
          export default function HostListingsPage() {
  const { user, loading: authLoading } = useAuth();
  const [venues, setVenues] = useState<Venue[]>([]);
  const [loading, setLoading] = useState(true);
  const [showLogin, setShowLogin] = useState(false);
  const [editing, setEditing] = useState<Venue | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState("");
  const [lastUploadedUrl, setLastUploadedUrl] = useState("");

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [enhancing, setEnhancing] = useState(false);

  // 🌟 ARCHITECTURAL FIX: Financial Routing Fields
  const [editForm, setEditForm] = useState({ 
    price: "", capacity: "", description: "", ownerUpiId: "", ownerName: "" 
  });

  const loadVenues = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const snap = await getDocs(query(collection(db, "venues"), where("ownerUid", "==", user.uid)));
      setVenues(snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue)));
    } catch (error) { 
      console.error("Failed to load venues:", error); 
    }
    finally { setLoading(false); }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { setShowLogin(true); setLoading(false); return; }
    loadVenues();
  }, [user, authLoading, loadVenues]);

  function openEdit(v: Venue) {
    setEditing(v);
    setEditForm({ 
      price: String(v.price || ""), 
      capacity: String(v.capacity || v.maxGuestCapacity || ""), 
      description: v.description || "",
      ownerUpiId: v.ownerUpiId || "",
      ownerName: v.ownerName || user?.displayName || ""
    });
    setSaved(false); setSaveError(""); setUploadError(""); setLastUploadedUrl("");
  }

  async function saveEdit() {
    if (!editing) return;
    setSaving(true); setSaveError("");

    const finalPrice = Math.max(1, Number(editForm.price));
    const finalCap = Math.max(1, Number(editForm.capacity));
    
    if (editForm.ownerUpiId && !editForm.ownerUpiId.includes("@")) {
      setSaveError("Invalid UPI ID format. Must contain '@'.");
      setSaving(false); return;
    }

    try {
      await updateDoc(doc(db, "venues", editing.id), {
        price: finalPrice, 
        capacity: finalCap,
        maxGuestCapacity: finalCap,
        description: editForm.description, 
        ownerUpiId: editForm.ownerUpiId.trim(),
        ownerName: editForm.ownerName.trim(),
        updatedAt: new Date().toISOString(),
      });
      setSaved(true);
      loadVenues();
    } catch (err: any) { 
      setSaveError("Failed to deploy changes to ledger.");
    } 
    finally { setSaving(false); }
  }

  async function handleAIEnhance() {
    if (!editing || !editForm.description.trim()) return setSaveError("Add basic details first so the AI has context.");
    setEnhancing(true); setSaveError("");
    try {
      const res = await fetch("/api/enhance-listing", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...editing, capacity: Number(editForm.capacity), price: Number(editForm.price), description: editForm.description })
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      if (data.aiDescription) setEditForm(f => ({ ...f, description: data.aiDescription }));
    } catch (err: any) { 
      setSaveError(err.message || "AI Verification Engine timeout.");
    } 
    finally { setEnhancing(false); }
  }

  async function handleImagePick(venueId: string, file: File) {
    // 🌟 ARCHITECTURAL GUARD: Strict 10 Photo Limit
    const currentPhotos = editing?.images || [];
    if (currentPhotos.length >= 10) {
      setUploadError("Maximum limit of 10 high-res photos reached.");
      return;
    }

    setUploading(true);
    setUploadProgress(0); setUploadError(""); setSaved(false);
    
    try {
      // 🌟 THE INTERCEPTION: Compress the file BEFORE it leaves the device
      const compressedFile = await compressImage(file);
      
      const { secureUrl } = await uploadToCloudinary(compressedFile, `citiviser/venues/${venueId}`, setUploadProgress);
      const venueRef = doc(db, "venues", venueId);
      
      await updateDoc(venueRef, { images: arrayUnion(secureUrl), updatedAt: new Date().toISOString() });
      setEditing(prev => {
        if (!prev) return prev;
        const safeImages = prev.images || []; 
        const newImages = [...safeImages, secureUrl];
        if (!prev.coverImage) updateDoc(venueRef, { coverImage: secureUrl }).catch(console.error);
        return { ...prev, images: newImages, coverImage: prev.coverImage || secureUrl };
      });
      setLastUploadedUrl(secureUrl);
      loadVenues();
    } catch (err: any) { 
      setUploadError(err.message || "Upload failed.");
    } 
    finally { 
      setUploading(false); setUploadProgress(0);
    }
  }

  async function handleDeleteImage(venueId: string, imgUrl: string) {
    if (!confirm("Are you sure you want to remove this media asset?")) return;
    try {
      const venueRef = doc(db, "venues", venueId);
      await updateDoc(venueRef, { images: arrayRemove(imgUrl), updatedAt: new Date().toISOString() });

      setEditing(prev => {
        if (!prev) return prev;
        const safeImages = prev.images || []; 
        const remaining = safeImages.filter(i => i !== imgUrl);
        if (prev.coverImage === imgUrl) {
          const newCover = remaining.length > 0 ? remaining[0] : "";
          updateDoc(venueRef, { coverImage: newCover }).catch(console.error);
          return { ...prev, images: remaining, coverImage: newCover };
        }
        return { ...prev, images: remaining };
      });
      loadVenues();
    } catch { 
      setUploadError("Failed to delete media. Please try again.");
    }
        }
                                   return (
    <main className="min-h-screen bg-slate-50/50 pb-20">
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />

      {editing && (
        <div 
          className="fixed inset-0 z-50 bg-[#0b1120]/80 backdrop-blur-md flex items-start justify-center overflow-y-auto py-10 px-4" 
          onClick={e => { if (e.target === e.currentTarget) setEditing(null); }}
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-[2rem] w-full max-w-2xl shadow-2xl animate-fade-in overflow-hidden border border-slate-200">
            
            <div className="p-6 md:p-8 border-b border-slate-100 flex justify-between items-center bg-slate-50/50 shrink-0">
              <div>
                <h3 className="font-display font-black text-2xl text-slate-900 tracking-tight">Configure Asset</h3>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mt-1">Editing: {editing.propertyName}</p>
              </div>
              <button 
                onClick={() => setEditing(null)} 
                className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center hover:bg-slate-100 transition-colors"
                aria-label="Close modal"
              >
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <div className="p-6 md:p-8 space-y-8">
              
              <div className="p-5 bg-blue/5 border border-blue/20 rounded-2xl space-y-4">
                <div className="flex items-center gap-2 mb-2">
                  <Wallet className="w-5 h-5 text-blue" />
                  <h4 className="font-black text-slate-900">Direct Payment Routing</h4>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest block mb-2" htmlFor="upiId">Host UPI ID</label>
                    <input id="upiId" type="text" placeholder="e.g. 9876543210@ybl" value={editForm.ownerUpiId} onChange={e => setEditForm(f => ({ ...f, ownerUpiId: e.target.value }))} className="w-full bg-white border-2 border-slate-200 rounded-xl px-4 py-3.5 text-sm font-semibold outline-none focus:border-[#0A4D92] transition-colors" />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest block mb-2" htmlFor="hostName">Verified Host Name</label>
                    <input id="hostName" type="text" placeholder="Bank Registered Name" value={editForm.ownerName} onChange={e => setEditForm(f => ({ ...f, ownerName: e.target.value }))} className="w-full bg-white border-2 border-slate-200 rounded-xl px-4 py-3.5 text-sm font-semibold outline-none focus:border-[#0A4D92] transition-colors" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2" htmlFor="price">Base Rate (₹/day)</label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-bold">₹</span>
                    <input id="price" type="number" min="1" value={editForm.price} onChange={e => setEditForm(f => ({ ...f, price: e.target.value }))} className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl pl-8 pr-4 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2" htmlFor="capacity">Max Guest Capacity</label>
                  <input id="capacity" type="number" min="1" value={editForm.capacity} onChange={e => setEditForm(f => ({ ...f, capacity: e.target.value }))} className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
                </div>
              </div>

              <div>
                <div className="flex justify-between items-end mb-2">
                  <label className="text-xs font-black text-slate-500 uppercase tracking-widest" htmlFor="desc">Asset Description</label>
                  <button 
                    onClick={handleAIEnhance} 
                    disabled={enhancing || !editForm.description.trim()} 
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 text-indigo-600 border border-indigo-200 rounded-lg text-xs font-black uppercase tracking-wider hover:bg-indigo-100 disabled:opacity-50 transition-colors"
                    {...RankEngine.generateVoiceProps("Enhance", "Use AI to optimize copy")}
                  >
                    {enhancing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    {enhancing ? "Optimizing..." : "AI SEO Enhance"}
                  </button>
                </div>
                <textarea id="desc" value={editForm.description} rows={5} onChange={e => setEditForm(f => ({ ...f, description: e.target.value }))} placeholder="Highlight architecture, vibe, and unique amenities..." className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-medium outline-none focus:bg-white focus:border-[#0A4D92] transition-colors resize-none leading-relaxed" />
              </div>

              <div className="pt-6 border-t border-slate-100">
                <div className="flex items-center justify-between mb-4">
                  <label className="text-xs font-black text-slate-900 uppercase tracking-widest">Media Assets</label>
                  <span className={`text-[10px] font-black px-2.5 py-1 rounded-md uppercase tracking-widest ${(editing.images?.length || 0) >= 10 ? 'bg-red-100 text-red-700' : 'bg-blue/10 text-blue'}`}>
                    {(editing.images?.length || 0)} / 10 Slots Used
                  </span>
                </div>
                
                <label className={`flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-8 transition-all ${(editing.images?.length || 0) >= 10 ? "border-slate-200 bg-slate-50 opacity-60 cursor-not-allowed" : uploading ? "border-[#0A4D92] bg-[#0A4D92]/5 cursor-not-allowed" : "border-slate-300 bg-slate-50 cursor-pointer hover:border-[#0A4D92] hover:bg-[#0A4D92]/5"}`}>
                  <Upload className={`w-8 h-8 mb-3 ${(editing.images?.length || 0) >= 10 ? "text-slate-300" : uploading ? "text-[#0A4D92] animate-bounce" : "text-slate-400"}`} />
                  <span className="text-sm font-bold text-slate-700">
                    {(editing.images?.length || 0) >= 10 ? "Gallery Capacity Reached" : uploading ? "Compressing & Uploading..." : "Upload High-Res Photo"}
                  </span>
                  <span className="text-xs font-medium text-slate-400 mt-1">Auto-compresses to preserve quality</span>
                  <input 
                    type="file" 
                    accept="image/*" 
                    className="hidden" 
                    disabled={uploading || (editing.images?.length || 0) >= 10} 
                    onChange={e => { if (e.target.files?.[0]) handleImagePick(editing.id, e.target.files[0]); e.target.value = ""; }} 
                  />
                </label>

                {uploading && (
                  <div className="mt-4">
                    <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden"><div className="h-full bg-[#0A4D92] transition-all duration-300 ease-out" style={{ width: `${uploadProgress}%` }} /></div>
                    <p className="text-xs text-[#0A4D92] font-bold mt-2 text-right">{uploadProgress}% Transferring</p>
                  </div>
                )}

                {uploadError && <div className="flex gap-2 mt-4 p-4 bg-red-50 border border-red-200 rounded-xl text-sm font-semibold text-red-700"><AlertCircle className="w-5 h-5 flex-shrink-0" />{uploadError}</div>}
                
                {lastUploadedUrl && <div className="mt-4"><VenueImageAnalysis imageUrl={lastUploadedUrl} autoRun={true} /></div>}

                {(editing.images || []).length > 0 && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6">
                    {(editing.images || []).map((img, i) => (
                      <div key={i} className="relative aspect-square rounded-xl overflow-hidden bg-slate-100 border border-slate-200 group shadow-sm">
                        <Image src={img} alt={"Asset photo " + (i+1)} fill className="object-cover" sizes="(max-width: 768px) 50vw, 25vw" />
                        {i === 0 && <span className="absolute top-2 left-2 bg-[#0A4D92]/90 backdrop-blur-md text-white text-[10px] font-black uppercase tracking-widest px-2 py-1 rounded shadow-sm">Cover</span>}
                        <button onClick={() => handleDeleteImage(editing.id, img)} className="absolute top-2 right-2 w-7 h-7 bg-red-500/90 backdrop-blur-md text-white rounded flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-red-600 transition-all shadow-sm" aria-label="Delete image"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {saveError && <div className="flex gap-2 p-4 bg-red-50 border border-red-200 rounded-xl text-sm font-semibold text-red-700"><AlertCircle className="w-5 h-5 flex-shrink-0" />{saveError}</div>}
              {saved && <div className="flex gap-2 p-4 bg-green-50 border border-green-200 rounded-xl text-sm font-bold text-green-800"><CheckCircle className="w-5 h-5" /> Asset successfully updated on network.</div>}

              <div className="flex flex-col-reverse sm:flex-row gap-4 pt-8 border-t border-slate-100">
                <button onClick={() => setEditing(null)} className="px-8 py-4 bg-slate-100 hover:bg-slate-200 rounded-xl font-bold text-slate-700 transition-colors">Close</button>
                <button 
                  onClick={saveEdit} 
                  disabled={saving} 
                  className="flex-1 py-4 bg-[#0A4D92] text-white font-black text-lg rounded-xl shadow-[0_10px_20px_rgba(10,77,146,0.2)] hover:-translate-y-1 disabled:opacity-50 disabled:hover:translate-y-0 transition-all flex items-center justify-center gap-2"
                  {...RankEngine.generateVoiceProps("Save", "Deploy changes")}
                >
                  {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : null} {saving ? "Deploying..." : "Save Configuration"}
                </button>
              </div>

            </div>
          </div>
        </div>
      )}
                      <header className="bg-gradient-to-br from-[#0b1120] to-[#1e293b] py-16 md:py-20 relative overflow-hidden border-b border-white/10">
        <div className="absolute inset-0 bg-[url('/noise.png')] opacity-[0.03] mix-blend-overlay"></div>
        <div className="container px-5 mx-auto max-w-7xl relative z-10">
          <div className="flex items-center gap-2 mb-4">
            <span className="text-slate-400 text-xs font-bold uppercase tracking-widest">Host Portal</span>
            <ChevronRight className="w-3 h-3 text-slate-600" />
            <span className="text-white text-xs font-bold uppercase tracking-widest">Properties</span>
          </div>
          <h1 className="font-display font-black text-4xl md:text-5xl text-white tracking-tight mb-4">Property Portfolio</h1>
          <p className="text-slate-400 text-sm md:text-base max-w-2xl font-medium leading-relaxed">
            Manage your assets, optimize pricing, and configure your payment routing to capture direct P2P bookings.
          </p>
        </div>
      </header>

      <section className="container px-5 mx-auto max-w-7xl py-12">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-3">
            <span className="bg-white border border-slate-200 text-slate-900 font-black text-lg px-4 py-2 rounded-xl shadow-sm">{venues.length}</span>
            <span className="text-sm font-bold text-slate-500 uppercase tracking-widest">Active Assets</span>
          </div>
          <Link 
            href="/host" 
            className="flex items-center gap-2 px-6 py-3 bg-[#F26B21] hover:bg-[#d95a18] text-white font-black text-sm rounded-xl shadow-lg hover:-translate-y-0.5 transition-all"
            {...RankEngine.generateVoiceProps("Add Asset", "List new property")}
          >
            <Building2 className="w-4 h-4" /> Add Asset
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[...Array(3)].map((_,i) => (
              <div key={i} className="bg-white rounded-3xl border border-slate-100 overflow-hidden shadow-sm">
                <div className="animate-pulse bg-slate-100 h-56 w-full" />
                <div className="p-6 space-y-4">
                  <div className="animate-pulse bg-slate-100 h-6 w-3/4 rounded-md" />
                  <div className="animate-pulse bg-slate-100 h-4 w-1/2 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        ) : venues.length === 0 ? (
          <div className="w-full py-32 bg-white rounded-[2.5rem] border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-center px-6">
            <div className="w-24 h-24 bg-slate-50 rounded-full flex items-center justify-center mb-6 shadow-inner">
              <Building2 className="w-10 h-10 text-slate-300" />
            </div>
            <h3 className="text-2xl font-black text-slate-900 tracking-tight mb-3">Portfolio Empty</h3>
            <p className="text-base font-medium text-slate-500 mb-8 max-w-md leading-relaxed">You haven't added any properties to the network yet. Add your first venue to unlock direct UPI bookings.</p>
            <Link 
              href="/host" 
              className="inline-flex items-center justify-center px-8 py-4 bg-[#0A4D92] text-white font-black text-lg rounded-xl hover:-translate-y-1 shadow-xl hover:shadow-[#0A4D92]/20 transition-all"
            >
              List Your First Venue
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {venues.map(v => (
              <article key={v.id} className="bg-white rounded-[2rem] border border-slate-100 overflow-hidden hover:shadow-2xl hover:border-[#0A4D92]/20 transition-all duration-300 flex flex-col group">
                <div className="relative h-56 bg-slate-50 overflow-hidden">
                  {v.coverImage ? (
                    <Image src={v.coverImage} alt={v.propertyName} fill className="object-cover group-hover:scale-105 transition-transform duration-700" sizes="(max-width:768px) 100vw, 33vw" />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-2 border-b border-slate-100">
                      <Building2 className="w-8 h-8 opacity-20" />
                      <span className="text-xs font-bold uppercase tracking-widest">No Media Uploaded</span>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900/80 via-transparent to-transparent opacity-80" />
                  <div className="absolute top-4 right-4 flex gap-2">
                    <span className={`text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-md shadow-sm backdrop-blur-md ${STATUS_BADGE[v.status] ?? "bg-white/90 text-slate-700"}`}>
                      {v.status}
                    </span>
                  </div>
                  <div className="absolute bottom-4 left-4 z-10 flex gap-2">
                    {(v.images || []).length > 0 && (
                      <span className="bg-white/20 backdrop-blur-md text-white border border-white/20 text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded">
                        {(v.images || []).length} Media
                      </span>
                    )}
                  </div>
                </div>
                <div className="p-6 lg:p-8 flex-1 flex flex-col">
                  <h3 className="font-display font-black text-xl text-slate-900 tracking-tight mb-1 line-clamp-1 group-hover:text-[#0A4D92] transition-colors">{v.propertyName}</h3>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-6 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-300" /> {v.city} · {v.category}
                  </p>
                  <div className="flex items-end justify-between text-sm mb-6 pb-6 border-b border-slate-100">
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Base Rate</p>
                      <span className="font-black text-slate-900 text-2xl tracking-tight">{formatINR(v.price)}</span>
                      <span className="text-xs font-bold text-slate-400 ml-1">/{v.priceUnit || 'day'}</span>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Capacity</p>
                      <p className="text-sm font-bold text-[#0A4D92] bg-[#0A4D92]/5 px-2 py-1 rounded-lg">Up to {v.capacity || v.maxGuestCapacity || '0'}</p>
                    </div>
                  </div>
                  {v.aiVerified && (
                    <div className="flex items-center gap-2 text-xs font-black text-green-700 mb-6 bg-green-50 border border-green-100 w-fit px-3 py-1.5 rounded-lg">
                      <ShieldCheck className="w-4 h-4" /> AI Verified · Score: {v.aiScore || '99'}
                    </div>
                  )}
                  <div className="mt-auto">
                    <button 
                      onClick={() => openEdit(v)} 
                      className="w-full py-4 bg-slate-50 border border-slate-200 rounded-xl text-sm font-black text-slate-700 hover:border-[#0A4D92] hover:text-[#0A4D92] hover:bg-white shadow-sm transition-all flex items-center justify-center gap-2 group-hover:bg-[#0A4D92] group-hover:text-white group-hover:border-[#0A4D92]"
                      {...RankEngine.generateVoiceProps("Manage", `Configure ${v.propertyName}`)}
                    >
                      Configure Asset
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
                    }

