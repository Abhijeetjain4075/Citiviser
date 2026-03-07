"use client";
import { useState, useEffect, useCallback } from "react";
import { collection, query, where, getDocs, doc, updateDoc } from "firebase/firestore";
import { db }                     from "@/lib/firebase";
import { useAuth }                from "@/components/AuthProvider";
import type { Venue }             from "@/types";
import { formatINR, formatDate }  from "@/lib/utils";
import LoginModal                 from "@/components/LoginModal";
import { Upload, CheckCircle, X, AlertCircle } from "lucide-react";
import Image                      from "next/image";

// ── Cloudinary unsigned upload ────────────────────────────────────────────────
const CLOUD_NAME    = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME!;
const UPLOAD_PRESET = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET!;

interface UploadResult { secureUrl: string }

function uploadToCloudinary(
  file: File,
  folder: string,
  onProgress: (pct: number) => void,
): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    if (!CLOUD_NAME || !UPLOAD_PRESET) {
      reject(new Error("Cloudinary env vars not set. Add NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME and NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET in Vercel."));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error("Image must be under 5 MB."));
      return;
    }
    if (!file.type.startsWith("image/")) {
      reject(new Error("Only image files are allowed."));
      return;
    }

    const fd = new FormData();
    fd.append("file",          file);
    fd.append("upload_preset", UPLOAD_PRESET);
    fd.append("folder",        folder);
    fd.append("quality",       "auto");
    fd.append("fetch_format",  "auto");

    const xhr = new XMLHttpRequest();

    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    });

    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const res = JSON.parse(xhr.responseText);
          resolve({ secureUrl: res.secure_url as string });
        } catch {
          reject(new Error("Cloudinary returned invalid JSON."));
        }
      } else {
        try {
          const err = JSON.parse(xhr.responseText);
          reject(new Error(err?.error?.message ?? `Upload failed (HTTP ${xhr.status})`));
        } catch {
          reject(new Error(`Upload failed (HTTP ${xhr.status})`));
        }
      }
    });

    xhr.addEventListener("error",  () => reject(new Error("Network error — check your connection and try again.")));
    xhr.addEventListener("abort",  () => reject(new Error("Upload was cancelled.")));

    xhr.open("POST", `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`);
    xhr.send(fd);
  });
}

export default function HostListingsPage() {
  const { user, loading: authLoading } = useAuth();
  const [venues,    setVenues]    = useState<Venue[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [showLogin, setShowLogin] = useState(false);
  const [editing,   setEditing]   = useState<Venue | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError,    setUploadError]    = useState("");
  const [saving,    setSaving]    = useState(false);
  const [saved,     setSaved]     = useState(false);
  const [saveError, setSaveError] = useState("");
  const [editForm,  setEditForm]  = useState({ price: "", capacity: "", description: "" });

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

  function openEdit(v: Venue) {
    setEditing(v);
    setEditForm({ price: String(v.price), capacity: String(v.capacity), description: v.description });
    setSaved(false);
    setSaveError("");
    setUploadError("");
  }

  async function saveEdit() {
    if (!editing) return;
    setSaving(true);
    setSaveError("");
    try {
      await updateDoc(doc(db, "venues", editing.id), {
        price:       Number(editForm.price),
        capacity:    Number(editForm.capacity),
        description: editForm.description,
        updatedAt:   new Date().toISOString(),
      });
      setSaved(true);
      loadVenues();
    } catch (err: unknown) {
      setSaveError(err instanceof Error ? err.message : "Save failed. Please try again.");
    } finally { setSaving(false); }
  }

  async function handleImagePick(venueId: string, file: File) {
    setUploading(true);
    setUploadProgress(0);
    setUploadError("");
    try {
      const { secureUrl } = await uploadToCloudinary(
        file,
        `citiviser/venues/${venueId}`,
        (pct) => setUploadProgress(pct),
      );
      const venue     = venues.find(v => v.id === venueId);
      const newImages = [...(venue?.images ?? []), secureUrl];
      await updateDoc(doc(db, "venues", venueId), {
        images:     newImages,
        coverImage: newImages[0],
        updatedAt:  new Date().toISOString(),
      });
      await loadVenues();
      setEditing(prev => prev ? { ...prev, images: newImages, coverImage: newImages[0] } : prev);
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : "Upload failed. Try again.");
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  }

  const STATUS_BADGE: Record<string, string> = {
    active:   "bg-green-50 text-green-700 border border-green-200",
    pending:  "bg-amber-50 text-amber-700 border border-amber-200",
    rejected: "bg-red-50 text-red-600 border border-red-200",
    inactive: "bg-slate-100 text-slate-600 border border-slate-200",
  };

  return (
    <>
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />

      {editing && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center overflow-y-auto py-8 px-4"
          onClick={e => { if (e.target === e.currentTarget) setEditing(null); }}
        >
          <div className="bg-white rounded-3xl w-full max-w-lg shadow-[0_32px_80px_rgba(0,0,0,.3)] animate-fade-up">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-lg">Edit Listing</h3>
              <button onClick={() => setEditing(null)} className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Price (&#8377;/day)</label>
                  <input
                    type="number" value={editForm.price}
                    onChange={e => setEditForm(f => ({ ...f, price: e.target.value }))}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue"
                  />
                </div>
                <div>
                  <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Max Guests</label>
                  <input
                    type="number" value={editForm.capacity}
                    onChange={e => setEditForm(f => ({ ...f, capacity: e.target.value }))}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Description</label>
                <textarea
                  value={editForm.description} rows={4}
                  onChange={e => setEditForm(f => ({ ...f, description: e.target.value }))}
                  className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue resize-none"
                />
              </div>

              <div>
                <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Add Photos</label>
                <label className={`flex flex-col items-center justify-center border-2 border-dashed rounded-xl p-6 transition-all ${
                  uploading
                    ? "border-blue bg-blue-soft/30 cursor-not-allowed"
                    : "border-slate-300 cursor-pointer hover:border-blue hover:bg-blue-soft/30"
                }`}>
                  <Upload className="w-6 h-6 text-slate-400 mb-2" />
                  <span className="text-sm font-bold text-slate-500">
                    {uploading ? "Uploading to Cloudinary…" : "Click to upload image"}
                  </span>
                  <span className="text-xs text-slate-400 mt-0.5">JPG, PNG, WebP — max 5 MB</span>
                  <input
                    type="file" accept="image/*" className="hidden" disabled={uploading}
                    onChange={e => {
                      const file = e.target.files?.[0];
                      if (file) handleImagePick(editing.id, file);
                      e.target.value = "";
                    }}
                  />
                </label>

                {uploading && (
                  <div className="mt-2">
                    <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-blue to-blue-light rounded-full transition-all duration-200"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                    <p className="text-xs text-blue font-semibold mt-1 text-center">{uploadProgress}%</p>
                  </div>
                )}

                {uploadError && (
                  <div className="flex items-start gap-2 mt-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm font-semibold text-red-600">
                    <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                    {uploadError}
                  </div>
                )}

                {editing.images?.length > 0 && (
                  <div className="grid grid-cols-4 gap-2 mt-3">
                    {editing.images.map((img, i) => (
                      <div key={i} className="relative aspect-square rounded-lg overflow-hidden bg-slate-100">
                        <Image src={img} alt={"Photo " + (i + 1)} fill className="object-cover" sizes="80px" />
                        {i === 0 && (
                          <span className="absolute bottom-0 left-0 right-0 bg-black/60 text-white text-[0.55rem] font-bold text-center py-0.5">
                            Cover
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {saveError && (
                <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm font-semibold text-red-600">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  {saveError}
                </div>
              )}

              {saved && (
                <div className="flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-xl text-sm font-bold text-green-700">
                  <CheckCircle className="w-4 h-4" /> Changes saved successfully!
                </div>
              )}

              <div className="flex gap-3">
                <button onClick={() => setEditing(null)} className="px-5 py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-600">Cancel</button>
                <button
                  onClick={saveEdit} disabled={saving}
                  className="flex-1 py-3 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all disabled:opacity-50"
                >
                  {saving ? "Saving…" : "Save Changes"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="min-h-screen">
        <div className="bg-gradient-to-r from-navy to-blue py-10">
          <div className="container">
            <div className="flex items-center gap-3 mb-6">
              <a href="/host" className="text-white/60 hover:text-white text-sm font-semibold transition-colors">← Host Portal</a>
              <span className="text-white/30">/</span>
              <span className="text-white text-sm font-semibold">My Listings</span>
            </div>
            <h1 className="font-display font-black text-3xl text-white">My Listings</h1>
            <p className="text-slate-300 text-sm mt-1">Edit details, upload photos, manage your properties</p>
          </div>
        </div>

        <div className="container py-8">
          <div className="flex items-center justify-between mb-6">
            <p className="text-sm font-bold text-slate-600">{venues.length} propert{venues.length !== 1 ? "ies" : "y"}</p>
            <a href="/host" className="flex items-center gap-2 px-4 py-2 bg-blue text-white font-bold rounded-xl text-sm hover:-translate-y-0.5 transition-all">
              + Add New Property
            </a>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[...Array(3)].map((_,i) => (
                <div key={i} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                  <div className="skeleton h-44" />
                  <div className="p-4 space-y-2"><div className="skeleton h-4 w-3/4" /><div className="skeleton h-3 w-1/2" /></div>
                </div>
              ))}
            </div>
          ) : venues.length === 0 ? (
            <div className="text-center py-16 bg-white rounded-2xl border border-dashed border-slate-300">
              <p className="text-4xl mb-3">🏢</p>
              <h3 className="font-bold text-slate-600 mb-2">No listings yet</h3>
              <a href="/host" className="text-blue font-bold text-sm hover:underline">+ Add your first property →</a>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {venues.map(v => (
                <div key={v.id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden hover:shadow-card-hover transition-all">
                  <div className="relative h-44 bg-slate-100">
                    {v.coverImage ? (
                      <Image src={v.coverImage} alt={v.propertyName} fill className="object-cover" sizes="(max-width:640px) 100vw, 33vw" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400 text-sm font-semibold">No photos yet</div>
                    )}
                    <div className="absolute top-2.5 right-2.5">
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${STATUS_BADGE[v.status] ?? ""}`}>{v.status}</span>
                    </div>
                    {v.images?.length > 0 && (
                      <div className="absolute bottom-2 left-2 bg-black/60 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                        {v.images.length} photo{v.images.length !== 1 ? "s" : ""}
                      </div>
                    )}
                  </div>
                  <div className="p-4">
                    <h3 className="font-bold text-slate-900 mb-1">{v.propertyName}</h3>
                    <p className="text-xs text-slate-500 mb-2">📍 {v.city} · {v.category}</p>
                    <div className="flex items-center justify-between text-sm mb-3">
                      <span className="font-black text-blue">{formatINR(v.price)}/{v.priceUnit}</span>
                      <span className="text-slate-500 text-xs">{v.bookingCount} bookings</span>
                    </div>
                    {v.aiVerified && (
                      <div className="flex items-center gap-1 text-xs font-bold text-green-600 mb-3">
                        <CheckCircle className="w-3 h-3" /> AI Verified · Score: {v.aiScore}
                      </div>
                    )}
                    <p className="text-xs text-slate-400 mb-3">Added: {formatDate(v.createdAt)}</p>
                    <button onClick={() => openEdit(v)} className="w-full py-2.5 border-2 border-slate-200 rounded-xl text-sm font-bold text-slate-700 hover:border-blue hover:text-blue transition-all">
                      ✏️ Edit Listing
                    </button>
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
