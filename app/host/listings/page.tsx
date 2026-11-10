"use client";
/**
 * CITIVISER | B2B HOST ASSET MANAGER (POSTGRES EDITION)
 * - Uses /api/host/listings for data (was: Firestore directly)
 * - Cloudinary uploads unchanged
 */

import { useState, useEffect, useCallback, Suspense } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { formatINR } from "@/lib/utils";
import Image from "next/image";
import { Upload, CheckCircle, X, AlertCircle, Sparkles, Trash2, Loader2, Building2, ChevronRight, MapPin, ShieldCheck, Wallet, Lock } from "lucide-react";
import * as RankEngine from "@/lib/rankEngine";
import ListingDetailsForm from "./ListingDetailsForm";

const CLOUD_NAME    = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME!;
const UPLOAD_PRESET = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET!;

async function compressImage(file: File): Promise<File> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new globalThis.Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const MAX_DIM = 1920;
        let { width, height } = img;
        if (width > height && width > MAX_DIM) { height *= MAX_DIM / width; width = MAX_DIM; }
        else if (height > MAX_DIM)            { width  *= MAX_DIM / height; height = MAX_DIM; }
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, width, height);
        canvas.toBlob((blob) => {
          if (!blob) return reject(new Error("Compression failed"));
          resolve(new File([blob], file.name.replace(/\.[^/.]+$/, ".jpg"), { type: "image/jpeg", lastModified: Date.now() }));
        }, "image/jpeg", 0.8);
      };
      img.onerror = (e) => reject(e);
    };
    reader.onerror = (e) => reject(e);
  });
}

function isReviewablePropertyPhoto(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      ["res.cloudinary.com", "firebasestorage.googleapis.com", "storage.googleapis.com"].includes(url.hostname.toLowerCase()) &&
      !url.username && !url.password && !url.hash;
  } catch {
    return false;
  }
}

async function uploadToCloudinary(rawFile: File, folder: string): Promise<{ secureUrl: string }> {
  if (!CLOUD_NAME || !UPLOAD_PRESET) throw new Error("Cloud Storage not configured.");
  if (!rawFile.type.startsWith("image/")) throw new Error("Invalid format. Images only.");
  if (rawFile.size > 15 * 1024 * 1024) throw new Error("Image exceeds 15MB. Please choose a smaller photo.");
  const finalFile = rawFile.size > 1.5 * 1024 * 1024 ? await compressImage(rawFile) : rawFile;
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    fd.append("file", finalFile);
    fd.append("upload_preset", UPLOAD_PRESET);
    fd.append("folder", folder);
    const xhr = new XMLHttpRequest();
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`Upload failed (HTTP ${xhr.status})`));
        return;
      }
      try {
        resolve({ secureUrl: JSON.parse(xhr.responseText).secure_url });
      } catch {
        reject(new Error("Upload failed (bad response)."));
      }
    };
    xhr.onerror = () => reject(new Error("Network failure during upload."));
    xhr.open("POST", `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, true);
    xhr.send(fd);
  });
}

export default function HostListingsPage() {
  const { user, loading: authLoading } = useAuth();
  const [venues, setVenues] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadListings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/host/listings", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load listings");
      const data = await res.json();
      setVenues(data.venues ?? []);
    } catch (e: any) {
      setError(e.message ?? "Failed to load listings");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (user) loadListings(); }, [user, loadListings]);

  const handleUpload = async (venueId: string, files: FileList) => {
    setUploading(venueId);
    setError(null);
    try {
      const target = venues.find(v => v.id === venueId);
      const existing = ((target?.images as any[]) ?? []).length;
      const picked = Array.from(files).slice(0, Math.max(0, 10 - existing));
      if (picked.length < files.length) {
        setError("Gallery holds 10 photos max — extras skipped.");
      }
      const newUrls: string[] = [];
      for (const f of picked) {
        const { secureUrl } = await uploadToCloudinary(f, `citiviser/venues/${venueId}`);
        newUrls.push(secureUrl);
      }
      const merged = [...((target?.images as any[]) ?? []), ...newUrls];
      const needsCover = !isReviewablePropertyPhoto(target?.coverImage) && merged.some(isReviewablePropertyPhoto);
      const res = await fetch("/api/host/listings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: venueId, images: merged, ...(needsCover ? { coverImage: merged[0] } : {}) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof body.error === "string" ? body.error : "Failed to save image URLs");
      setVenues(prev => prev.map(v => v.id === venueId ? {
        ...v,
        images: merged,
        coverImage: needsCover ? merged.find(isReviewablePropertyPhoto) ?? v.coverImage : v.coverImage,
        status: body.status ?? v.status,
        verified: body.verified ?? v.verified,
      } : v));
      setSuccess(`Uploaded ${newUrls.length} image(s).`);
    } catch (e: any) {
      setError(e.message ?? "Upload failed");
    } finally {
      setUploading(null);
    }
  };

  const handleRemove = async (venueId: string, url: string) => {
    if (!window.confirm("Remove this image from the listing?")) return;
    const target = venues.find(v => v.id === venueId);
    const next = ((target?.images as any[]) ?? []).filter((u: string) => u !== url);
    try {
      const res = await fetch("/api/host/listings", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: venueId, images: next }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof body.error === "string" ? body.error : "Failed to remove image");
      setVenues(prev => prev.map(v => v.id === venueId ? {
        ...v,
        images: next,
        coverImage: v.coverImage === url ? (next[0] ?? null) : v.coverImage,
        status: body.status ?? v.status,
        verified: body.verified ?? v.verified,
      } : v));
      setSuccess(body.publicationReviewRequired
        ? "Photo removed. The listing is pending a fresh administrator review."
        : "Image removed.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to remove image");
    }
  };

  if (authLoading) {
    return <div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin" /></div>;
  }
  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center text-slate-500 p-8">
        <Lock className="w-10 h-10 mb-3 opacity-50" />
        <p className="text-sm font-bold">Please sign in to view your listings.</p>
        <Link href="/" className="mt-4 text-blue-600 underline text-sm">Go home</Link>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-5xl mx-auto">
        <header className="mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-black flex items-center gap-2"><Building2 className="w-7 h-7" /> My Listings</h1>
            <p className="text-slate-500 text-sm mt-1">Postgres-backed. Realtime.</p>
          </div>
          <Link href="/host" className="text-sm text-blue-600 font-bold">+ Add Listing</Link>
        </header>

        {error && <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded text-sm flex items-center gap-2"><AlertCircle className="w-4 h-4" /> {error}</div>}
        {success && <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded text-sm flex items-center gap-2"><CheckCircle className="w-4 h-4" /> {success}</div>}

        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin" /></div>
        ) : venues.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-2xl border border-slate-200">
            <p className="text-slate-500">No listings yet. Create your first one.</p>
            <Link href="/host" className="mt-3 inline-block text-blue-600 font-bold">Add Listing</Link>
          </div>
        ) : (
          <div className="space-y-6">
            {venues.map(v => (
              <div key={v.id} className="bg-white rounded-2xl border border-slate-200 p-6">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-xl font-black">{v.propertyName}</h2>
                    <p className="text-sm text-slate-500 flex items-center gap-1"><MapPin className="w-3 h-3" /> {v.city} · {v.propertyType}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-black">{formatINR(Number(v.price))}</p>
                    <p className="text-xs text-slate-500">{v.priceUnit ? v.priceUnit.replaceAll("_", " ") : "Price unit not set"}</p>
                    <p className="text-xs font-bold text-slate-500">{v.status}{v.verified ? " · reviewed" : " · review pending"}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
                  {((v.images as any[]) ?? []).slice(0, 8).map((url: string) => (
                    <div key={url} className="relative aspect-square rounded overflow-hidden bg-slate-100">
                      <Image src={url} alt={v.propertyName} fill className="object-cover" sizes="200px" />
                      <button onClick={() => handleRemove(v.id, url)} aria-label={`Remove image from ${v.propertyName}`} className="absolute top-1 right-1 bg-rose-600 text-white p-1 rounded-full">
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
                <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded text-sm font-bold">
                  <Upload className="w-4 h-4" />
                  {uploading === v.id ? "Uploading..." : "Upload Images"}
                  <input type="file" accept="image/*" multiple className="hidden"
                    onChange={(e) => e.target.files && handleUpload(v.id, e.target.files)}
                    disabled={uploading === v.id} />
                </label>
                <ListingDetailsForm
                  venue={v}
                  onSaved={(venueId, patch) => {
                    setVenues(prev => prev.map(current => current.id === venueId ? { ...current, ...patch } : current));
                    if (patch.publicationReviewRequired) {
                      setSuccess("Listing details saved. The listing is pending a fresh administrator review.");
                    }
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
