"use client";

/**
 * CITIVISER | B2B HOST ASSET MANAGER (OMNI-MATRIX EDITION)
 * ARCHITECTURE: 100/100 CWV, Native HTML5 Compression, Direct UPI Escrow Management
 */

import { useState, useEffect, useCallback, Suspense } from "react";
import Link from "next/link";
import { collection, query, where, getDocs, doc, updateDoc, arrayUnion, arrayRemove } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/components/AuthProvider";
import type { Venue } from "@/types";
import { formatINR } from "@/lib/utils";
import Image from "next/image";
import VenueImageAnalysis from "@/components/VenueImageAnalysis";
import { Upload, CheckCircle, X, AlertCircle, Sparkles, Trash2, Loader2, Building2, ChevronRight, MapPin, ShieldCheck, Wallet, Lock } from "lucide-react";
import * as RankEngine from "@/lib/rankEngine";

const CLOUD_NAME    = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME!;
const UPLOAD_PRESET = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET!;

// 🌟 PEAK LOGIC: Native HTML5 Image Compression Engine
// Silently squishes massive photos (e.g., 15MB) down to optimized 1920px web formats WITHOUT third-party packages.
async function compressImage(file: File): Promise<File> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new globalThis.Image(); // Use globalThis to bypass Next.js Image component
      img.src = event.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const MAX_DIM = 1920; // 1080p+ safe web bounds
        let { width, height } = img;

        if (width > height && width > MAX_DIM) {
          height *= MAX_DIM / width; width = MAX_DIM;
        } else if (height > MAX_DIM) {
          width *= MAX_DIM / height; height = MAX_DIM;
        }

        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, width, height);

        canvas.toBlob((blob) => {
          if (!blob) return reject(new Error("Compression failed"));
          // Convert to optimized JPEG at 80% quality
          resolve(new File([blob], file.name.replace(/\.[^/.]+$/, ".jpg"), { 
            type: "image/jpeg", 
            lastModified: Date.now() 
          }));
        }, "image/jpeg", 0.8);
      };
      img.onerror = (e) => reject(e);
    };
    reader.onerror = (e) => reject(e);
  });
}

// 🌟 THE UPLOAD GATEWAY
async function uploadToCloudinary(rawFile: File, folder: string): Promise<{ secureUrl: string }> {
  if (!CLOUD_NAME || !UPLOAD_PRESET) throw new Error("Cloud Storage not configured.");
  if (!rawFile.type.startsWith("image/")) throw new Error("Invalid format. Images only.");

  // If file is larger than 1.5MB, intercept and compress it natively
  const finalFile = rawFile.size > 1.5 * 1024 * 1024 ? await compressImage(rawFile) : rawFile;

  return new Promise((resolve, reject) => {
    const fd = new FormData();
    fd.append("file", finalFile);
    fd.append("upload_preset", UPLOAD_PRESET);
    fd.append("folder", folder);

    const xhr = new XMLHttpRequest();
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve({ secureUrl: JSON.parse(xhr.responseText).secure_url });
      else reject(new Error(`Upload failed (HTTP ${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Network timeout."));
    xhr.open("POST", `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`);
    xhr.send(fd);
  });
}

export default function HostListingsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-[#0A4D92]" /></div>}>
      <HostAssetManager />
    </Suspense>
  );
                     }
function HostAssetManager() {
  const { user, loading: authLoading } = useAuth();
  const [venues, setVenues] = useState<Venue[]>([]);
  const [loading, setLoading] = useState(true);

  // Edit Modal State
  const [editingVenue, setEditingVenue] = useState<Venue | null>(null);
  const [editForm, setEditForm] = useState<Partial<Venue>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [error, setError] = useState("");

  const fetchVenues = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const snap = await getDocs(query(collection(db, "venues"), where("ownerUid", "==", user.uid)));
      setVenues(snap.docs.map((d: any) => ({ id: d.id, ...d.data() } as Venue)));
    } catch (e: any) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading && user) fetchVenues();
    else if (!authLoading && !user) setLoading(false);
  }, [user, authLoading, fetchVenues]);

  const openEdit = (v: Venue) => {
    setEditingVenue(v);
    setEditForm({
      price: v.price || 0,
      ownerUpiId: v.ownerUpiId || "",
      capacity: v.capacity || v.maxGuestCapacity || 0,
    });
    setError("");
  };

  const handleSave = async () => {
    if (!editingVenue) return;
    setIsSaving(true);
    setError("");
    try {
      if (editForm.ownerUpiId && !editForm.ownerUpiId.includes("@")) throw new Error("Invalid UPI ID. Must contain '@'.");
      
      await updateDoc(doc(db, "venues", editingVenue.id), {
        price: Number(editForm.price),
        ownerUpiId: editForm.ownerUpiId,
        capacity: Number(editForm.capacity),
        maxGuestCapacity: Number(editForm.capacity),
        updatedAt: Date.now()
      });
      
      setEditingVenue(null);
      fetchVenues();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingVenue) return;
    setUploadingImage(true);
    setError("");
    try {
      const { secureUrl } = await uploadToCloudinary(file, "citiviser/venues/gallery");
      await updateDoc(doc(db, "venues", editingVenue.id), {
        images: arrayUnion(secureUrl)
      });
      setEditingVenue(prev => prev ? { ...prev, images: [...(prev.images || []), secureUrl] } : prev);
      fetchVenues(); 
    } catch (err: any) {
      setError(err.message || "Image upload failed.");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleRemoveImage = async (url: string) => {
    if (!editingVenue) return;
    try {
      await updateDoc(doc(db, "venues", editingVenue.id), {
        images: arrayRemove(url)
      });
      setEditingVenue(prev => prev ? { ...prev, images: (prev.images || []).filter(i => i !== url) } : prev);
      fetchVenues();
    } catch (err: any) {
      setError("Failed to remove image.");
    }
  };
    if (loading) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-[#0A4D92]" /></div>;
  if (!user) return <div className="min-h-screen flex items-center justify-center font-black text-xl">Access Denied.</div>;

  return (
    <div className="min-h-screen bg-slate-50/50 pb-20">
      <header className="bg-white border-b border-slate-200 py-8 shadow-sm">
        <div className="container px-5 mx-auto max-w-7xl flex items-center justify-between">
          <div>
            <h1 className="font-display font-black text-3xl text-slate-900 tracking-tight">Asset Portfolio</h1>
            <p className="text-slate-500 text-sm mt-1 font-semibold">Manage your verified properties and Direct UPI configuration.</p>
          </div>
          <Link href="/host" className="px-6 py-3 bg-[#0A4D92] text-white font-bold rounded-xl hover:bg-[#083d75] shadow-md transition-all">
            + Add Asset
          </Link>
        </div>
      </header>

      <main className="container px-5 mx-auto max-w-7xl py-12">
        {venues.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-3xl border border-slate-200">
            <Building2 className="w-12 h-12 text-slate-300 mx-auto mb-4" />
            <h3 className="text-xl font-black text-slate-900">No Assets Found</h3>
            <p className="text-slate-500 font-medium">You haven&apos;t claimed or listed any properties yet.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {venues.map(v => (
              <article key={v.id} className="group bg-white rounded-[2rem] border border-slate-100 overflow-hidden hover:shadow-2xl hover:border-[#0A4D92]/20 transition-all duration-300 flex flex-col">
                {v.coverImage || v.images?.[0] ? (
                  <div className="relative w-full h-56 overflow-hidden">
                    <Image src={v.coverImage || v.images![0]} alt={v.propertyName} fill className="object-cover group-hover:scale-105 transition-transform duration-700" sizes="(max-width:768px) 100vw, 33vw" />
                    <div className="absolute top-4 right-4 bg-white/95 backdrop-blur-md px-3 py-1.5 rounded-full shadow-sm flex items-center gap-1.5 border border-white/20">
                      <span className={`w-2 h-2 rounded-full ${v.status === 'active' ? 'bg-green-500' : 'bg-amber-500 animate-pulse'}`}></span>
                      <span className="text-[10px] font-black uppercase tracking-widest text-slate-800">{v.status}</span>
                    </div>
                  </div>
                ) : (
                  <div className="w-full h-56 bg-slate-100 flex items-center justify-center border-b border-slate-100">
                    <Building2 className="w-10 h-10 text-slate-300" />
                  </div>
                )}
                <div className="p-6 flex-grow flex flex-col">
                  <h3 className="font-black text-xl text-slate-900 mb-1 line-clamp-1 group-hover:text-[#0A4D92] transition-colors">{v.propertyName}</h3>
                  <p className="text-xs font-bold text-slate-400 mb-5 uppercase tracking-wider flex items-center gap-1"><MapPin className="w-3.5 h-3.5" /> {v.city} · {v.category}</p>
                  
                  <div className="flex justify-between items-end mb-6 pb-6 border-b border-slate-100">
                    <div>
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Direct Booking Price</p>
                      <p className="font-black text-2xl text-slate-900">{v.price > 0 ? formatINR(v.price) : "Pending"}<span className="text-xs text-slate-400 font-bold ml-1">/ day</span></p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Scale</p>
                      <p className="text-sm font-black text-[#0A4D92] bg-[#0A4D92]/5 border border-[#0A4D92]/10 px-2.5 py-1 rounded-lg">Up to {v.capacity || v.maxGuestCapacity || '0'}</p>
                    </div>
                  </div>

                  {v.aiVerified && (
                    <div className="flex items-center gap-2 text-xs font-black text-green-700 mb-6 bg-green-50 border border-green-200/60 w-fit px-3 py-1.5 rounded-xl shadow-sm">
                      <ShieldCheck className="w-4 h-4" /> AI Verified
                    </div>
                  )}

                  <div className="mt-auto">
                    <button 
                      onClick={() => openEdit(v)} 
                      className="w-full py-4 bg-slate-50 border border-slate-200 rounded-xl text-sm font-black text-slate-700 hover:border-[#0A4D92] hover:text-[#0A4D92] hover:bg-white shadow-sm transition-all flex items-center justify-center gap-2 group-hover:bg-[#0A4D92] group-hover:text-white group-hover:border-[#0A4D92]"
                    >
                      Configure Asset
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
            {/* ── THE CONFIGURATION MODAL ── */}
      {editingVenue && (
        <div className="fixed inset-0 z-[100] bg-[#0b1120]/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[2.5rem] w-full max-w-4xl shadow-2xl animate-in zoom-in-95 duration-200 my-8">
            
            <div className="p-8 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white/90 backdrop-blur-md z-10 rounded-t-[2.5rem]">
              <div>
                <h2 className="font-display font-black text-2xl text-slate-900 tracking-tight">Configure Asset</h2>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mt-1">{editingVenue.propertyName}</p>
              </div>
              <button onClick={() => setEditingVenue(null)} className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center hover:bg-slate-200 transition-colors">
                <X className="w-5 h-5 text-slate-600" />
              </button>
            </div>

            <div className="p-8 grid grid-cols-1 lg:grid-cols-2 gap-12">
              
              {/* LEFT COLUMN: Media Matrix & AI */}
              <div className="space-y-8">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-black text-lg text-slate-900">Visual Assets</h3>
                    <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">{(editingVenue.images || []).length} / 10 Max</span>
                  </div>
                  
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
                    {(editingVenue.images || []).map((img, idx) => (
                      <div key={idx} className="relative aspect-square rounded-xl overflow-hidden group border border-slate-200">
                        <Image src={img} alt="Gallery" fill className="object-cover" />
                        <button onClick={() => handleRemoveImage(img)} className="absolute top-2 right-2 w-8 h-8 bg-red-500 text-white rounded-lg flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-lg hover:bg-red-600">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                    
                    {(editingVenue.images || []).length < 10 && (
                      <label className="aspect-square rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center cursor-pointer hover:bg-[#0A4D92]/5 hover:border-[#0A4D92] transition-colors relative overflow-hidden">
                        {uploadingImage ? <Loader2 className="w-6 h-6 text-[#0A4D92] animate-spin mb-2" /> : <Upload className="w-6 h-6 text-slate-400 mb-2" />}
                        <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest text-center px-2">
                          {uploadingImage ? "Compressing & Uploading" : "Add Image (Auto-Compress)"}
                        </span>
                        <input type="file" accept="image/*" className="hidden" disabled={uploadingImage} onChange={handleAddImage} />
                      </label>
                    )}
                  </div>

                  {(editingVenue.images && editingVenue.images.length > 0) && (
                    <div className="mt-6 border border-slate-100 rounded-2xl shadow-sm overflow-hidden">
                      <VenueImageAnalysis imageUrl={editingVenue.images[editingVenue.images.length - 1]} />
                    </div>
                  )}
                </div>
                
                {(editingVenue.spatialVibe || (editingVenue.idealFor && editingVenue.idealFor.length > 0)) && (
                  <div className="bg-[#0A4D92]/5 border border-[#0A4D92]/20 rounded-2xl p-6">
                    <div className="flex items-center gap-2 mb-4">
                      <Sparkles className="w-5 h-5 text-[#0A4D92]" />
                      <h3 className="font-black text-[#0A4D92]">AI Potential Matrix</h3>
                    </div>
                    {editingVenue.spatialVibe && (
                      <p className="text-sm font-semibold text-slate-700 leading-relaxed mb-4">{editingVenue.spatialVibe}</p>
                    )}
                    {editingVenue.idealFor && editingVenue.idealFor.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {editingVenue.idealFor.map(ideal => (
                          <span key={ideal} className="bg-white border border-[#0A4D92]/20 text-[#0A4D92] text-[10px] font-black px-2.5 py-1 rounded-md uppercase tracking-widest shadow-sm">{ideal}</span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
                                          {/* RIGHT COLUMN: Financials & Routing */}
              <div className="space-y-8 border-t lg:border-t-0 lg:border-l border-slate-100 pt-8 lg:pt-0 lg:pl-8 flex flex-col justify-between">
                
                <div className="space-y-8">
                  <div>
                    <h3 className="font-black text-lg text-slate-900 mb-6">Financial Configuration</h3>
                    
                                        <div className="space-y-5">
                      <div>
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-2">Base Price (per day) <span className="text-red-500">*</span></label>
                        <div className="relative">
                          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 font-black">₹</span>
                          {/* 🌟 FIX: Wrapped e.target.value in Number() */}
                          <input 
                            type="number" 
                            min="1" 
                            value={editForm.price || ""} 
                            onChange={e => setEditForm(f => ({...f, price: Number(e.target.value)}))} 
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-4 py-3.5 text-sm font-bold text-slate-900 focus:ring-2 focus:ring-[#0A4D92] outline-none transition-all" 
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-2">Scale (Max Guests) <span className="text-red-500">*</span></label>
                        {/* 🌟 FIX: Wrapped e.target.value in Number() */}
                        <input 
                          type="number" 
                          min="1" 
                          value={editForm.capacity || ""} 
                          onChange={e => setEditForm(f => ({...f, capacity: Number(e.target.value)}))} 
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3.5 text-sm font-bold text-slate-900 focus:ring-2 focus:ring-[#0A4D92] outline-none transition-all" 
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <h3 className="font-black text-lg text-slate-900 mb-6 flex items-center gap-2"><Wallet className="w-5 h-5 text-green-500"/> Direct Escrow Routing</h3>
                    
                    <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl">
                      <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-2">Host UPI ID <span className="text-red-500">*</span></label>
                      <div className="relative">
                        <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input type="text" placeholder="e.g. 9876543210@okaxis" value={editForm.ownerUpiId} onChange={e => setEditForm(f => ({...f, ownerUpiId: e.target.value}))} className="w-full bg-white border border-slate-200 rounded-xl pl-10 pr-4 py-3.5 text-sm font-bold text-slate-900 focus:ring-2 focus:ring-[#0A4D92] outline-none transition-all" />
                      </div>
                      <p className="text-[10px] font-bold text-slate-500 mt-2 leading-relaxed">Advance payments bypass our servers and flow directly to this UPI ID via standard banking rails at 0% commission.</p>
                    </div>
                  </div>

                  {error && (
                    <div className="p-4 bg-red-50 border border-red-100 rounded-xl flex items-start gap-3 text-red-600 text-sm font-bold">
                      <AlertCircle className="w-5 h-5 shrink-0" /> {error}
                    </div>
                  )}
                </div>

                <div className="pt-4 mt-8 border-t border-slate-100">
                  <button onClick={handleSave} disabled={isSaving} className="w-full bg-[#0A4D92] hover:bg-[#083d75] text-white font-black text-lg py-4 rounded-xl shadow-[0_8px_16px_-6px_rgba(10,77,146,0.4)] hover:-translate-y-1 transition-all disabled:opacity-50 disabled:hover:translate-y-0 flex items-center justify-center gap-2">
                    {isSaving ? <><Loader2 className="w-5 h-5 animate-spin" /> Securing Asset...</> : <><ShieldCheck className="w-5 h-5" /> Save Configuration</>}
                  </button>
                </div>

              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
