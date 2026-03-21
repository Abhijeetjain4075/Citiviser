"use client";
import { useState, useEffect, useCallback } from "react";
import { 
  collection, query, where, getDocs, doc, 
  updateDoc, arrayUnion, arrayRemove 
} from "firebase/firestore";
import { db }                     from "@/lib/firebase";
import { useAuth }                from "@/components/AuthProvider";
import type { Venue }             from "@/types";
import { formatINR, formatDate }  from "@/lib/utils";
import LoginModal                 from "@/components/LoginModal";
import { 
  Upload, CheckCircle, X, AlertCircle, 
  Sparkles, Trash2, Loader2 
} from "lucide-react";
import Image                      from "next/image";
import VenueImageAnalysis         from "@/components/VenueImageAnalysis";

// ── Secure Cloudinary Setup ───────────────────────────────────────────────────
const CLOUD_NAME    = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME!;
const UPLOAD_PRESET = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET!;

interface UploadResult { secureUrl: string }

function uploadToCloudinary(file: File, folder: string, onProgress: (pct: number) => void): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    if (!CLOUD_NAME || !UPLOAD_PRESET) return reject(new Error("Cloudinary env vars not set."));
    if (file.size > 5 * 1024 * 1024) return reject(new Error("Image must be under 5 MB."));
    if (!file.type.startsWith("image/")) return reject(new Error("Only image files are allowed."));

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
    xhr.addEventListener("error", () => reject(new Error("Network error.")));
    xhr.open("POST", `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`);
    xhr.send(fd);
  });
}
// ── Main Component Start ──────────────────────────────────────────────────────
export default function HostListingsPage() {
  const { user, loading: authLoading } = useAuth();
  
  // App State
  const [venues,    setVenues]    = useState<Venue[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [showLogin, setShowLogin] = useState(false);
  const [editing,   setEditing]   = useState<Venue | null>(null);
  
  // Upload States
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError,    setUploadError]    = useState("");
  const [lastUploadedUrl, setLastUploadedUrl] = useState("");
  
  // Editing & AI States
  const [saving,    setSaving]    = useState(false);
  const [saved,     setSaved]     = useState(false);
  const [saveError, setSaveError] = useState("");
  const [enhancing, setEnhancing] = useState(false);
  const [editForm,  setEditForm]  = useState({ price: "", capacity: "", description: "" });

  // ── Data Fetching ───────────────────────────────────────────────────────────
  const loadVenues = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const snap = await getDocs(query(collection(db, "venues"), where("ownerUid", "==", user.uid)));
      setVenues(snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue)));
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { setShowLogin(true); setLoading(false); return; }
    loadVenues();
  }, [user, authLoading, loadVenues]);
    // ── Handlers ────────────────────────────────────────────────────────────────
  function openEdit(v: Venue) {
    setEditing(v);
    setEditForm({ price: String(v.price), capacity: String(v.capacity), description: v.description || "" });
    setSaved(false); setSaveError(""); setUploadError(""); setLastUploadedUrl("");
  }

  async function saveEdit() {
    if (!editing) return;
    setSaving(true); setSaveError("");
    try {
      await updateDoc(doc(db, "venues", editing.id), {
        price: Number(editForm.price), capacity: Number(editForm.capacity),
        description: editForm.description, updatedAt: new Date().toISOString(),
      });
      setSaved(true);
      loadVenues();
    } catch (err: any) { setSaveError(err.message || "Save failed."); } 
    finally { setSaving(false); }
  }

  // ✨ AI Magic: Connects to your backend Groq endpoint
  async function handleAIEnhance() {
    if (!editing || !editForm.description.trim()) return setSaveError("Write a few words first.");
    setEnhancing(true); setSaveError("");
    try {
      const res = await fetch("/api/enhance-listing", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...editing, capacity: Number(editForm.capacity), price: Number(editForm.price), description: editForm.description })
      });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      if (data.aiDescription) setEditForm(f => ({ ...f, description: data.aiDescription }));
    } catch (err: any) { setSaveError(err.message || "AI failed."); } 
    finally { setEnhancing(false); }
  }

  // Safe Upload (Prevents Data Loss)
  async function handleImagePick(venueId: string, file: File) {
    setUploading(true); setUploadProgress(0); setUploadError(""); setSaved(false);
    try {
      const { secureUrl } = await uploadToCloudinary(file, `citiviser/venues/${venueId}`, setUploadProgress);
      const venueRef = doc(db, "venues", venueId);
      
      await updateDoc(venueRef, { images: arrayUnion(secureUrl), updatedAt: new Date().toISOString() });
      
      setEditing(prev => {
        if (!prev) return prev;
        const newImages = [...(prev.images || []), secureUrl];
        if (!prev.coverImage) updateDoc(venueRef, { coverImage: secureUrl }).catch(console.error);
        return { ...prev, images: newImages, coverImage: prev.coverImage || secureUrl };
      });
      
      setLastUploadedUrl(secureUrl);
      loadVenues();
    } catch (err: any) { setUploadError(err.message || "Upload failed."); } 
    finally { setUploading(false); setUploadProgress(0); }
  }

  // Safe Deletion
  async function handleDeleteImage(venueId: string, imgUrl: string) {
    if (!confirm("Remove this photo?")) return;
    try {
      const venueRef = doc(db, "venues", venueId);
      await updateDoc(venueRef, { images: arrayRemove(imgUrl), updatedAt: new Date().toISOString() });

            setEditing(prev => {
        if (!prev) return prev;
        const remaining = prev.images.filter(i => i !== imgUrl);
        if (prev.coverImage === imgUrl) {
          const newCover = remaining.length > 0 ? remaining[0] : null;
          
          // We pass null to Firebase, but an empty string "" to local state to satisfy TypeScript
          updateDoc(venueRef, { coverImage: newCover }).catch(console.error);
          return { ...prev, images: remaining, coverImage: newCover || "" };
        }
        return { ...prev, images: remaining };
      });
      loadVenues();
    } catch { setUploadError("Failed to delete."); }
  }

  const STATUS_BADGE: Record<string, string> = {
    active: "bg-green-50 text-green-700 border border-green-200",
    pending: "bg-amber-50 text-amber-700 border border-amber-200",
    rejected: "bg-red-50 text-red-600 border border-red-200",
    inactive: "bg-slate-100 text-slate-600 border border-slate-200",
  };
                  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <>
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />

      {/* ── Edit Modal Popup ── */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-[#0d2137]/60 backdrop-blur-sm flex items-start justify-center overflow-y-auto py-8 px-4" onClick={e => { if (e.target === e.currentTarget) setEditing(null); }}>
          <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl animate-in slide-in-from-bottom-4">
            
            <div className="p-5 border-b border-slate-200 flex justify-between">
              <h3 className="font-bold text-lg text-citiviser-navy">Edit Listing</h3>
              <button onClick={() => setEditing(null)} className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center hover:bg-slate-200"><X className="w-4 h-4 text-citiviser-navy" /></button>
            </div>

            <div className="p-5 space-y-5">
              
              {/* Pricing & Capacity */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Price (&#8377;/day)</label>
                  <input type="number" value={editForm.price} onChange={e => setEditForm(f => ({ ...f, price: e.target.value }))} className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-citiviser-blue focus:ring-4 focus:ring-citiviser-blue/10" />
                </div>
                <div>
                  <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Max Guests</label>
                  <input type="number" value={editForm.capacity} onChange={e => setEditForm(f => ({ ...f, capacity: e.target.value }))} className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-citiviser-blue focus:ring-4 focus:ring-citiviser-blue/10" />
                </div>
              </div>

              {/* Description & AI Enhance */}
              <div>
                <div className="flex justify-between mb-1.5">
                  <label className="text-xs font-black text-slate-500 uppercase tracking-widest">Description</label>
                  <button onClick={handleAIEnhance} disabled={enhancing || !editForm.description.trim()} className="flex gap-1.5 text-xs font-bold text-citiviser-orange hover:text-citiviser-orange/80 disabled:opacity-50">
                    {enhancing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    {enhancing ? "Enhancing..." : "✨ AI Enhance"}
                  </button>
                </div>
                <textarea value={editForm.description} rows={4} onChange={e => setEditForm(f => ({ ...f, description: e.target.value }))} placeholder="E.g. A beautiful hall..." className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-citiviser-blue focus:ring-4 focus:ring-citiviser-blue/10 resize-none" />
              </div>

              {/* Photos & Analysis */}
              <div>
                <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Photos</label>
                <label className={`flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-6 transition-all ${uploading ? "border-citiviser-blue bg-citiviser-light cursor-not-allowed" : "border-slate-300 cursor-pointer hover:border-citiviser-blue hover:bg-citiviser-light"}`}>
                  <Upload className={`w-6 h-6 mb-2 ${uploading ? "text-citiviser-blue animate-bounce" : "text-slate-400"}`} />
                  <span className="text-sm font-bold text-slate-600">{uploading ? "Uploading securely…" : "Click to upload image"}</span>
                  <input type="file" accept="image/*" className="hidden" disabled={uploading} onChange={e => { if (e.target.files?.[0]) handleImagePick(editing.id, e.target.files[0]); e.target.value = ""; }} />
                </label>

                {uploading && (
                  <div className="mt-3">
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden"><div className="h-full bg-citiviser-blue transition-all duration-200" style={{ width: `${uploadProgress}%` }} /></div>
                    <p className="text-xs text-citiviser-blue font-bold mt-1.5 text-center">{uploadProgress}% complete</p>
                  </div>
                )}

                {uploadError && <div className="flex gap-2 mt-3 p-3 bg-red-50 border border-red-200 rounded-xl text-sm font-semibold text-red-600"><AlertCircle className="w-4 h-4 flex-shrink-0" />{uploadError}</div>}
                
                {lastUploadedUrl && <div className="mt-3"><VenueImageAnalysis imageUrl={lastUploadedUrl} autoRun={true} /></div>}

                {editing.images?.length > 0 && (
                  <div className="grid grid-cols-4 gap-3 mt-4">
                    {editing.images.map((img, i) => (
                      <div key={i} className="relative aspect-square rounded-xl overflow-hidden bg-slate-100 border border-slate-200 group">
                        <Image src={img} alt={"Photo " + (i+1)} fill className="object-cover" sizes="100px" />
                        {i === 0 && <span className="absolute bottom-0 left-0 right-0 bg-citiviser-blue/90 text-white text-[0.6rem] font-bold text-center py-1">Cover</span>}
                        <button onClick={() => handleDeleteImage(editing.id, img)} className="absolute top-1.5 right-1.5 w-6 h-6 bg-red-500/90 text-white rounded-md flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-red-600 transition-opacity"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Status Messages & Save Buttons */}
              {saveError && <div className="flex gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm font-semibold text-red-600"><AlertCircle className="w-4 h-4 flex-shrink-0" />{saveError}</div>}
              {saved && <div className="flex gap-2 p-3 bg-green-50 border border-green-200 rounded-xl text-sm font-bold text-green-700"><CheckCircle className="w-4 h-4" /> Changes saved successfully!</div>}

              <div className="flex gap-3 pt-2 border-t border-slate-100">
                <button onClick={() => setEditing(null)} className="px-6 py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-600 hover:bg-slate-50">Close</button>
                <button onClick={saveEdit} disabled={saving} className="flex-1 py-3 bg-citiviser-blue text-white font-bold rounded-xl shadow-lg hover:-translate-y-0.5 disabled:opacity-50 flex items-center justify-center gap-2">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null} {saving ? "Saving…" : "Save Changes"}
                </button>
              </div>

            </div>
          </div>
        </div>
      )}
                      {/* ── Main Dashboard Background & Cards ── */}
      <div className="min-h-screen bg-slate-50">
        
        {/* Header Banner */}
        <div className="bg-gradient-to-r from-citiviser-navy to-citiviser-blue py-12">
          <div className="container px-4 mx-auto max-w-6xl">
            <div className="flex items-center gap-3 mb-6">
              <a href="/host" className="text-white/60 hover:text-white text-sm font-semibold transition-colors">← Host Portal</a>
              <span className="text-white/30">/</span>
              <span className="text-white text-sm font-semibold">My Listings</span>
            </div>
            <h1 className="font-heading font-black text-3xl md:text-4xl text-white">My Listings</h1>
            <p className="text-blue-100 text-sm md:text-base mt-2">Edit details, upload AI-verified photos, and manage your properties.</p>
          </div>
        </div>

        {/* Dashboard Content */}
        <div className="container px-4 mx-auto max-w-6xl py-10">
          <div className="flex items-center justify-between mb-8">
            <p className="text-sm font-bold text-slate-500 uppercase tracking-widest">{venues.length} propert{venues.length !== 1 ? "ies" : "y"}</p>
            <a href="/host" className="flex items-center gap-2 px-5 py-2.5 bg-citiviser-orange text-white font-bold rounded-xl text-sm shadow-md hover:-translate-y-0.5 transition-all hover:shadow-lg">
              + Add New Property
            </a>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[...Array(3)].map((_,i) => (
                <div key={i} className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
                  <div className="animate-pulse bg-slate-200 h-48 w-full" />
                  <div className="p-5 space-y-3"><div className="animate-pulse bg-slate-200 h-5 w-3/4 rounded" /><div className="animate-pulse bg-slate-200 h-4 w-1/2 rounded" /></div>
                </div>
              ))}
            </div>
          ) : venues.length === 0 ? (
            <div className="text-center py-20 bg-white rounded-3xl border-2 border-dashed border-slate-300">
              <p className="text-5xl mb-4">🏢</p>
              <h3 className="font-black text-xl text-citiviser-navy mb-2">No listings yet</h3>
              <p className="text-sm text-slate-500 mb-6">Start accepting bookings by adding your first venue.</p>
              <a href="/host" className="inline-flex items-center justify-center px-6 py-3 bg-citiviser-blue text-white font-bold rounded-xl hover:-translate-y-0.5 shadow-lg transition-all">
                + Add your first property
              </a>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {venues.map(v => (
                <div key={v.id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden hover:shadow-xl transition-all hover:-translate-y-1 flex flex-col group">
                  
                  {/* Card Image Area */}
                  <div className="relative h-52 bg-slate-100">
                    {v.coverImage ? (
                      <Image src={v.coverImage} alt={v.propertyName} fill className="object-cover group-hover:scale-105 transition-transform duration-500" sizes="(max-width:640px) 100vw, 33vw" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400 text-sm font-semibold bg-citiviser-light">No photos yet</div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-60" />
                    <div className="absolute top-3 right-3 z-10"><span className={`text-[0.65rem] font-black uppercase tracking-wider px-2.5 py-1 rounded-md shadow-sm ${STATUS_BADGE[v.status] ?? ""}`}>{v.status}</span></div>
                    {v.images?.length > 0 && <div className="absolute bottom-3 left-3 z-10 bg-black/50 backdrop-blur-md text-white text-[0.65rem] font-bold px-2 py-1 rounded-md">{v.images.length} Photo{v.images.length !== 1 ? "s" : ""}</div>}
                  </div>
                  
                  {/* Card Details Area */}
                  <div className="p-5 flex-1 flex flex-col">
                    <h3 className="font-heading font-black text-lg text-citiviser-navy mb-1 line-clamp-1">{v.propertyName}</h3>
                    <p className="text-xs font-semibold text-slate-500 mb-4">📍 {v.city} · {v.category}</p>
                    
                    <div className="flex items-center justify-between text-sm mb-4 pb-4 border-b border-slate-100">
                      <span className="font-black text-citiviser-blue text-lg">{formatINR(v.price)}<span className="text-xs font-semibold text-slate-500">/{v.priceUnit}</span></span>
                      <span className="text-slate-500 text-xs font-bold bg-slate-100 px-2 py-1 rounded-md">{v.bookingCount} bookings</span>
                    </div>
                    
                    {v.aiVerified && (
                      <div className="flex items-center gap-1.5 text-xs font-bold text-green-600 mb-4 bg-green-50 w-fit px-2 py-1 rounded-md">
                        <CheckCircle className="w-3.5 h-3.5" /> AI Verified · Score: {v.aiScore}
                      </div>
                    )}
                    
                    <div className="mt-auto pt-2">
                      <button onClick={() => openEdit(v)} className="w-full py-2.5 bg-citiviser-light border border-slate-200 rounded-xl text-sm font-bold text-citiviser-navy hover:border-citiviser-blue hover:text-citiviser-blue transition-all">
                        ✏️ Manage Listing
                      </button>
                    </div>
                  </div>

                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}


