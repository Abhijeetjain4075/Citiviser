"use client";

/**
 * CITIVISER | B2B HOST ACQUISITION PORTAL (V4.0 - P2P SYNCED)
 * ARCHITECTURE: Omni-Matrix Routing, Zero-Bypass Financial Capture, 100/100 CWV
 */

import React, { useState, useEffect, useCallback, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { createVenue } from "@/app/actions/venue";
import { submitVenueClaimRequest } from "@/app/actions/venueClaims";
import type { Venue } from "@/types";
import { formatINR, VENUE_CATEGORIES, INDIAN_CITIES } from "@/lib/utils";
import { TARGET_CITIES } from "@/lib/rankEngine";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import LoginModal from "@/components/LoginModal";
import Image from "next/image";
import { 
  CheckCircle, Building2, Plus, Zap, 
  ShieldCheck, Wallet, Upload, Loader2, LayoutDashboard, Search
} from "lucide-react";
import * as RankEngine from "@/lib/rankEngine";
import { generateGodLevelSchema } from "@/lib/rankEngine";

const AMENITIES_LIST = ["Parking","AC","Catering","DJ Setup","Pool","WiFi","Power Backup","Security","Decor","Projector","Lawn","Stage","Valet","Bar","CCTV","Changing Room","Bridal Suite"];

type ClaimableVenueSearchResult = {
  id: string;
  propertyName: string;
  category: string;
  listingType: string | null;
  city: string | null;
  state: string | null;
};

// ── 14. GHO: Secure Cloudinary Upload Protocol ────────────────────────────────
const CLOUD_NAME    = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME!;
const UPLOAD_PRESET = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET!;

function uploadToCloudinary(file: File, folder: string, onProgress: (pct: number) => void): Promise<{ secureUrl: string }> {
  return new Promise((resolve, reject) => {
    if (!CLOUD_NAME || !UPLOAD_PRESET) return reject(new Error("Cloud Storage not configured."));
    if (file.size > 5 * 1024 * 1024) return reject(new Error("Media exceeds 5MB limit. Optimize before upload."));
    if (!file.type.startsWith("image/")) return reject(new Error("Invalid format. Images only."));

    const fd = new FormData();
    fd.append("file", file);
    fd.append("upload_preset", UPLOAD_PRESET);
    fd.append("folder", folder);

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

// 🌟 PEAK LOGIC: Safe Suspense Wrapper to prevent Next.js build crash
export default function HostPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-[#0A4D92]" /></div>}>
      <HostAcquisitionPortal />
    </Suspense>
  );
}
function HostAcquisitionPortal() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const claimId = searchParams.get("claimId");

  const [venues, setVenues] = useState<Venue[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  useEffect(() => {
    if (!formOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [formOpen]);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ venueId: string; kind: "listing" | "claim" } | null>(null);
  const [error, setError] = useState("");
  const [showLogin, setShowLogin] = useState(false);

  // Claim discovery is private to verified host accounts. Search responses
  // contain only a small listing summary; claim submission never transfers
  // ownership until a separate administrator evidence review is approved.
  const [isClaimMode, setIsClaimMode] = useState(false);
  const [claimSearchQuery, setClaimSearchQuery] = useState("");
  const [claimSearchResults, setClaimSearchResults] = useState<ClaimableVenueSearchResult[]>([]);
  const [claimSearchLoading, setClaimSearchLoading] = useState(false);
  const [claimSearchError, setClaimSearchError] = useState("");
  const [claimSearchSubmitted, setClaimSearchSubmitted] = useState(false);
  const claimSearchController = useRef<AbortController | null>(null);
  const [claimDeclarationAccepted, setClaimDeclarationAccepted] = useState(false);

  // CLOUDINARY UPLOAD STATE
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [coverImageUrl, setCoverImageUrl] = useState("");

  const [form, setForm] = useState({
    propertyName: "", description: "", category: "Banquet Hall", listingType: "Venue", priceUnit: "",
    location: "", city: "", state: "", pincode: "", price: "", capacity: "",
    amenities: [] as string[], ownerPhone: "", ownerUpiId: "", ownerName: ""
  });

  useEscapeKey(formOpen, () => {
    setFormOpen(false);
    if (isClaimMode) {
      setIsClaimMode(false);
      setClaimDeclarationAccepted(false);
      router.replace("/host");
    }
  });

  const loadVenues = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      // Postgres-backed host listings endpoint (identity from session)
      const res = await fetch("/api/host/listings", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load listings");
      const data = await res.json();
      setVenues((data.venues ?? []) as Venue[]);
    } catch (e: any) { 
      console.error(e); 
    } finally { setLoading(false); }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { setLoading(false); return; }
    loadVenues();
  }, [user, authLoading, loadVenues]);

  // Resolve a selected claim candidate through a separate authenticated,
  // minimal-projection endpoint. The public guest venue endpoint is not used.
  useEffect(() => {
    let cancelled = false;
    async function checkClaimId() {
      if (!claimId || !user) return;
      setClaimSearchError("");
      try {
        const res = await fetch(
          `/api/host/claimable-venues/${encodeURIComponent(claimId)}`,
          { credentials: "include", cache: "no-store" },
        );
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(typeof body.error === "string" ? body.error : "This listing cannot be requested right now.");
        }
        const venue = body.venue;
        if (!cancelled && venue?.id === claimId) {
          setIsClaimMode(true);
          setForm(f => ({
            ...f,
            propertyName: venue.propertyName || "",
            category: venue.category || "Other",
            listingType: venue.listingType || "Venue",
            city: venue.city === "New Delhi" ? "Delhi" : venue.city || "",
            state: venue.state || "",
          }));
          setFormOpen(true);
        }
      } catch (error) {
        if (!cancelled) {
          setClaimSearchError(error instanceof Error ? error.message : "Unable to load this claim candidate.");
        }
      }
    }
    checkClaimId();
    return () => { cancelled = true; };
  }, [claimId, user]);

  useEffect(() => () => {
    claimSearchController.current?.abort();
  }, []);

  const handleClaimSearch = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = claimSearchQuery.trim().replace(/\s+/g, " ");
    setClaimSearchError("");
    setClaimSearchSubmitted(true);
    setClaimSearchResults([]);

    if (query.length < 3 || query.length > 80) {
      setClaimSearchError("Enter at least 3 characters (maximum 80).");
      return;
    }

    claimSearchController.current?.abort();
    const controller = new AbortController();
    claimSearchController.current = controller;
    setClaimSearchLoading(true);
    try {
      const response = await fetch(
        `/api/host/claimable-venues?q=${encodeURIComponent(query)}`,
        { credentials: "include", cache: "no-store", signal: controller.signal },
      );
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof body.error === "string" ? body.error : "Existing listing search is temporarily unavailable.");
      }
      setClaimSearchResults(Array.isArray(body.venues) ? body.venues : []);
    } catch (searchError) {
      if (searchError instanceof Error && searchError.name === "AbortError") return;
      setClaimSearchError(searchError instanceof Error ? searchError.message : "Existing listing search failed. Please retry.");
    } finally {
      if (claimSearchController.current === controller) {
        claimSearchController.current = null;
        setClaimSearchLoading(false);
      }
    }
  };

  const closeForm = () => {
    setFormOpen(false);
    if (isClaimMode) {
      setIsClaimMode(false);
      setClaimDeclarationAccepted(false);
      router.replace("/host");
    }
  };

  const toggleAmenity = (a: string) => {
    setForm(f => ({
      ...f,
      amenities: f.amenities.includes(a) ? f.amenities.filter(x => x !== a) : [...f.amenities, a],
    }));
  };
    const handleImageUpload = async (file: File) => {
    if (!user) return;
    setUploadingImage(true);
    setError("");
    try {
      const tempFolder = `citiviser/venues/temp_${Date.now()}`;
      const { secureUrl } = await uploadToCloudinary(file, tempFolder, setUploadProgress);
      setCoverImageUrl(secureUrl);
    } catch (err: any) {
      setError(err.message || "Failed to upload image.");
    } finally {
      setUploadingImage(false);
      setUploadProgress(0);
    }
  };

  const handleSubmit = async () => {
    if (!user) return;
    setSubmitting(true);
    setError("");

    if (isClaimMode && claimId) {
      try {
        const requestForm = new FormData();
        requestForm.set("venueId", claimId);
        requestForm.set("authorityRelationship", "owner");
        if (claimDeclarationAccepted) requestForm.set("declarationAccepted", "on");
        const response = await submitVenueClaimRequest(requestForm);
        if (!response.success) throw new Error(response.error || "Claim request could not be submitted.");
        setResult({ venueId: claimId, kind: "claim" });
        setFormOpen(false);
        setIsClaimMode(false);
        setClaimDeclarationAccepted(false);
        router.replace("/host");
      } catch (error) {
        setError(error instanceof Error ? error.message : "Claim request could not be submitted.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!form.propertyName || !form.price || !form.priceUnit || !form.capacity || !form.city || !form.ownerPhone || !form.ownerUpiId || !form.ownerName) {
      setError("Please fill out all required fields, including Direct Payment Routing.");
      setSubmitting(false); return;
    }

    if (!/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/.test(form.ownerUpiId.trim())) {
      setError("Invalid UPI ID. Use the format name@bank (letters, digits, . - _).");
      setSubmitting(false); return;
    }

    // ORIGINAL ORGANIC PUMP (FormData Creation)
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => {
      if (k === "amenities") {
        (v as string[]).forEach(a => fd.append("amenities", a));
      } else if (k === "capacity") {
        fd.append("maxGuestCapacity", String(v));
        fd.append("capacity", String(v));
      } else if (k === "ownerUpiId") {
  fd.append("upiId", String(v));
} else {
  fd.append(k, String(v));
} 
    });
    fd.append("ownerUid", user.uid);
    fd.append("ownerEmail", user.email ?? "");
    if (coverImageUrl) fd.append("coverImage", coverImageUrl);
    
    const res = await createVenue(fd);
    if (res.success && res.data) { 
      setResult({ ...res.data, kind: "listing" }); 
      setFormOpen(false);
      resetForm();
      loadVenues(); 
    } else {
      setError(res.error ?? "Submission failed.");
    }
    setSubmitting(false);
  };

  const resetForm = () => {
    setForm({
      propertyName: "", description: "", category: "Banquet Hall", listingType: "Venue", priceUnit: "",
      location: "", city: "", state: "", pincode: "", price: "", capacity: "",
      amenities: [] as string[], ownerPhone: "", ownerUpiId: "", ownerName: ""
    });
    setCoverImageUrl("");
  };
        // =========================================================================
  // GUEST STATE: B2B ACQUISITION LANDING PAGE
  // =========================================================================
  if (!user && !authLoading) return (
    <>
      {/* Organization schema comes from the root layout — no duplicate here */}
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />
      <main className="min-h-[80vh] flex flex-col items-center justify-center bg-slate-50/50 px-4 pt-12">
        <div className="text-center max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#0A4D92]/10 text-[#0A4D92] font-black text-xs uppercase tracking-widest mb-6">
            <Zap className="w-4 h-4" /> B2B SaaS Platform
          </div>
          <h1 className="font-display font-black text-4xl md:text-5xl text-slate-900 mb-6 tracking-tight">
            Grow Your Venue Business with <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#0A4D92] to-[#F26B21]">0% Booking Commission</span>
          </h1>
          <p className="text-lg text-slate-500 mb-10 max-w-xl mx-auto">
            Use the host tools to manage inquiries and send quotes. Guests pay you directly by UPI after agreeing terms; Citiviser does not process or hold guest funds. Optional promotional services, if offered, have separate disclosed pricing.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
              <Wallet className="w-8 h-8 text-green-500 mb-4 mx-auto" />
              <h3 className="font-bold text-slate-900 mb-2">Direct UPI Payments</h3>
              <p className="text-xs text-slate-500">Guests pay your UPI ID directly. Bank processing times vary; check your statement before confirming.</p>
            </div>
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
              <LayoutDashboard className="w-8 h-8 text-amber-500 mb-4 mx-auto" />
              <h3 className="font-bold text-slate-900 mb-2">Free CRM & Tools</h3>
              <p className="text-xs text-slate-500">Manage bookings, generate quotes, and track analytics in one dashboard.</p>
            </div>
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
              <ShieldCheck className="w-8 h-8 text-[#0A4D92] mb-4 mx-auto" />
              <h3 className="font-bold text-slate-900 mb-2">Listing review</h3>
              <p className="text-xs text-slate-500">AI may assist with listing copy. Listings are reviewed before publication; this is not an identity or onsite property verification.</p>
            </div>
          </div>

          <button 
            onClick={() => setShowLogin(true)} 
            className="px-8 py-4 bg-gradient-to-r from-[#0A4D92] to-[#125ba8] text-white font-black text-lg rounded-2xl shadow-[0_8px_16px_-6px_rgba(10,77,146,0.4)] hover:-translate-y-1 transition-all"
            {...RankEngine.generateVoiceProps("Sign In", "Access Host Portal")}
          >
            Access Host Portal
          </button>
        </div>
      </main>
    </>
  );

  // =========================================================================
  // AUTHENTICATED STATE: HOST DASHBOARD & FORM
  // =========================================================================
  return (
    <>
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />
      <div className="min-h-screen bg-slate-50/30 pb-20">
        
        <header className="bg-gradient-to-r from-[#0b1120] to-[#1e293b] py-12 border-b border-white/10 relative overflow-hidden">
          <div className="container px-5 mx-auto max-w-7xl relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div>
              <h1 className="font-display font-black text-3xl text-white tracking-tight">Host Dashboard</h1>
              <p className="text-slate-400 text-sm mt-2 font-medium">Manage your portfolio, track bookings, and generate quotes.</p>
            </div>
            <div className="flex gap-4 w-full md:w-auto">
              <Link 
                href="/host/listings"
                className="flex-1 md:flex-none flex items-center justify-center gap-2 px-6 py-3 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl border border-slate-700 transition-all"
                {...RankEngine.generateVoiceProps("Portfolio", "View existing properties")}
              >
                <LayoutDashboard className="w-4 h-4" /> Portfolio
              </Link>
              <button 
                onClick={() => setFormOpen(true)}
                className="flex-1 md:flex-none flex items-center justify-center gap-2 px-6 py-3 bg-[#F26B21] hover:bg-[#d95a18] text-white font-bold rounded-xl shadow-[0_8px_16px_-6px_rgba(242,107,33,0.4)] hover:-translate-y-0.5 transition-all"
                {...RankEngine.generateVoiceProps("List Property", "Open new venue listing form")}
              >
                <Plus className="w-4 h-4" /> List New
              </button>
            </div>
          </div>
        </header>

        <section className="container px-5 mx-auto max-w-7xl py-10">
          <section className="mb-10 rounded-3xl border border-blue-100 bg-white p-5 shadow-sm sm:p-7" aria-labelledby="claim-existing-heading">
            <div className="max-w-2xl">
              <p className="mb-2 inline-flex items-center gap-2 rounded-full bg-[#0A4D92]/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-[#0A4D92]">
                <Search className="h-3.5 w-3.5" /> Existing inventory
              </p>
              <h2 id="claim-existing-heading" className="text-xl font-black tracking-tight text-slate-900">
                Is your property already listed on Citiviser?
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Search by the beginning of its name or city. Submitting a claim request does not transfer ownership, grant host access or publish the listing. An administrator must review evidence first.
              </p>
            </div>

            <form onSubmit={handleClaimSearch} className="mt-5 flex flex-col gap-3 sm:flex-row">
              <label htmlFor="claimable-venue-search" className="sr-only">Search existing listing name or city</label>
              <input
                id="claimable-venue-search"
                type="search"
                value={claimSearchQuery}
                onChange={(event) => {
                  claimSearchController.current?.abort();
                  claimSearchController.current = null;
                  setClaimSearchLoading(false);
                  setClaimSearchQuery(event.target.value);
                  setClaimSearchResults([]);
                  setClaimSearchSubmitted(false);
                  setClaimSearchError("");
                }}
                minLength={3}
                maxLength={80}
                placeholder="Enter property name or city (at least 3 characters)"
                className="min-h-12 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-semibold text-slate-900 outline-none transition-colors placeholder:font-normal placeholder:text-slate-400 focus:border-[#0A4D92] focus:bg-white focus:ring-2 focus:ring-[#0A4D92]/10"
              />
              <button
                type="submit"
                disabled={claimSearchLoading || claimSearchQuery.trim().length < 3}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#0A4D92] px-6 text-sm font-black text-white transition-colors hover:bg-[#083d75] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {claimSearchLoading
                  ? <><Loader2 className="h-4 w-4 animate-spin" /> Searching</>
                  : <><Search className="h-4 w-4" /> Find my listing</>}
              </button>
            </form>

            {claimSearchError && (
              <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {claimSearchError}
              </p>
            )}

            {claimSearchSubmitted && !claimSearchLoading && !claimSearchError && claimSearchResults.length === 0 && (
              <p role="status" className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
                No eligible matching listings were found. Try a shorter name or another city, or use “List New” to submit a new property.
              </p>
            )}

            {claimSearchResults.length > 0 && (
              <div className="mt-4 space-y-2" aria-live="polite">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {claimSearchResults.length} matching listing{claimSearchResults.length === 1 ? "" : "s"}
                </p>
                <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                  {claimSearchResults.map((listing) => (
                    <li key={listing.id}>
                      <Link
                        href={`/host?claimId=${encodeURIComponent(listing.id)}`}
                        className="flex min-h-16 items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 transition-colors hover:border-[#0A4D92]/40 hover:bg-blue-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A4D92]"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-black text-slate-900">{listing.propertyName}</span>
                          <span className="mt-1 block truncate text-xs font-medium text-slate-500">
                            {[listing.city, listing.state, listing.category].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs font-black text-[#0A4D92]">Request review →</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Search returns listing name and location only. A request is private and does not change listing ownership or availability.
                </p>
              </div>
            )}
          </section>

          {result && (
            <div className="mb-8 p-5 bg-green-50/50 border border-green-200/60 rounded-2xl flex items-start gap-4 animate-fade-in" role="alert">
              <CheckCircle className="w-6 h-6 text-green-500 flex-shrink-0 mt-0.5" />
              <div>
                {result.kind === "claim" ? (
                  <>
                    <p className="font-bold text-green-800 text-sm mb-1">Claim request submitted for review</p>
                    <p className="text-sm text-green-700/80">No ownership or host access has been transferred. Citiviser must review the authority evidence first; any approved listing still undergoes separate publication review.</p>
                  </>
                ) : (
                  <>
                    <p className="font-bold text-green-800 text-sm mb-1">Property submitted for review</p>
                    <p className="text-sm text-green-700/80">Your new listing remains unpublished until the required moderation checks are complete.</p>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between mb-6">
            <h2 className="font-black text-xl text-slate-900 tracking-tight">Recent Additions</h2>
            <span className="text-sm font-bold text-slate-400 bg-white px-3 py-1 rounded-lg border border-slate-200 shadow-sm">{venues.length} Active</span>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[...Array(3)].map((_,i)=>(
                <div key={i} className="bg-white rounded-3xl border border-slate-100 overflow-hidden shadow-sm">
                  <div className="animate-pulse bg-slate-100 h-48 w-full" />
                  <div className="p-5 space-y-3">
                    <div className="animate-pulse bg-slate-100 h-5 w-3/4 rounded" />
                    <div className="animate-pulse bg-slate-100 h-4 w-1/2 rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : venues.length === 0 ? (
            <div className="w-full py-24 bg-white rounded-[2.5rem] border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-center px-10">
              <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mb-6">
                <Building2 className="w-10 h-10 text-slate-300" />
              </div>
              <h3 className="text-xl font-black text-slate-900 mb-2">Your Portfolio is Empty</h3>
              <p className="text-sm text-slate-500 max-w-sm mb-8 leading-relaxed">List your first property today and start receiving zero-commission bookings directly via UPI.</p>
              <button onClick={() => setFormOpen(true)} className="px-8 py-4 bg-[#0A4D92] text-white font-black rounded-xl shadow-lg hover:-translate-y-1 transition-all">
                + Create Your First Listing
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {venues.map(v => (
                <article key={v.id} className="group bg-white rounded-3xl border border-slate-100 overflow-hidden hover:shadow-2xl hover:border-[#0A4D92]/20 transition-all duration-300">
                  {v.coverImage ? (
                    <div className="relative w-full h-48 overflow-hidden">
                      <Image src={v.coverImage} alt={v.propertyName} fill className="object-cover group-hover:scale-105 transition-transform duration-700" sizes="(max-width:768px) 100vw, 33vw" />
                      <div className="absolute top-3 right-3 bg-white/90 backdrop-blur-sm px-3 py-1 rounded-full shadow-sm flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${v.status === 'published' ? 'bg-green-500' : v.status === 'rejected' ? 'bg-red-500' : 'bg-amber-500'}`}></span>
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-700">{v.status}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="w-full h-48 bg-slate-50 flex items-center justify-center border-b border-slate-100">
                      <Building2 className="w-8 h-8 text-slate-300" />
                    </div>
                  )}
                  <div className="p-6">
                    <h3 className="font-black text-lg text-slate-900 mb-1 line-clamp-1 group-hover:text-[#0A4D92] transition-colors">{v.propertyName}</h3>
                    <p className="text-xs font-semibold text-slate-500 mb-4 uppercase tracking-wider">📍 {v.city} · {v.category}</p>
                    <div className="flex items-end justify-between pt-4 border-t border-slate-100">
                      <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Base Price</p>
                        <p className="font-black text-xl text-slate-900">{formatINR(v.price)}<span className="text-sm text-slate-400 font-semibold">/{v.priceUnit || 'day'}</span></p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Capacity</p>
                        <p className="text-sm font-bold text-[#0A4D92] bg-[#0A4D92]/5 px-2 py-1 rounded-lg">Up to {v.capacity || v.maxGuestCapacity || '—'}</p>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
                    {/* LISTING FORM MODAL */}
          {formOpen && (
            <div className="fixed inset-0 z-50 bg-[#0b1120]/80 backdrop-blur-md flex items-start justify-center overflow-y-auto py-10 px-4" role="dialog" aria-modal="true">
              <div className="bg-white rounded-[2.5rem] w-full max-w-3xl shadow-2xl animate-fade-up overflow-hidden">
                <div className="p-8 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                  <div>
                    <h2 className="font-display font-black text-2xl text-slate-900 tracking-tight">
                      {isClaimMode ? "Request a Listing Claim" : "List Property"}
                    </h2>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mt-1">
                      {isClaimMode ? "Administrator review required" : "Network Entry Form"}
                    </p>
                  </div>
                  <button onClick={closeForm} aria-label="Close modal" className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center font-bold text-slate-400 hover:text-slate-900 hover:border-slate-300 hover:shadow-sm transition-all">✕</button>
                </div>

                <form className="p-8 space-y-8" onSubmit={(e) => { e.preventDefault(); handleSubmit(); }}>
                  {isClaimMode ? (
                    <div className="space-y-7">
                      <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-5">
                        <p className="text-[10px] font-black uppercase tracking-widest text-[#0A4D92]">Selected legacy listing</p>
                        <h3 className="mt-2 text-lg font-black text-slate-900">{form.propertyName}</h3>
                        <p className="mt-1 text-sm text-slate-600">{[form.city, form.state, form.category].filter(Boolean).join(" · ")}</p>
                        <p className="mt-3 text-xs leading-relaxed text-slate-600">
                          This request does not assign ownership, provide access to guest inquiries or payout data, or make the property bookable.
                        </p>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <p className="text-xs font-black uppercase tracking-widest text-slate-500">Claimant role</p>
                        <p className="mt-2 text-sm font-bold text-slate-900">Legal property owner</p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          This workflow assigns owner-level control, so only the legal property owner can submit an ownership claim. Authorized representatives and property managers must contact support for a separately reviewed delegation arrangement.
                        </p>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                        <label htmlFor="claim-declaration" className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-slate-800">
                          <input
                            id="claim-declaration"
                            type="checkbox"
                            required
                            checked={claimDeclarationAccepted}
                            onChange={(event) => setClaimDeclarationAccepted(event.target.checked)}
                            className="mt-1 h-4 w-4 shrink-0 accent-[#0A4D92]"
                          />
                          <span>
                            I confirm that I am the legal property owner of this property and can provide suitable independent evidence of ownership for review. I understand this request does not transfer ownership, provide host access, or publish the listing.
                          </span>
                        </label>
                      </div>

                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900">
                        An administrator must independently review suitable evidence of authority before ownership can transfer. Do not upload or paste sensitive documents into this note. Approval does not verify the property physically and does not publish the listing.
                      </div>

                      {error && <div className="rounded-lg border-l-4 border-red-500 bg-red-50 p-4 text-sm font-semibold text-red-700" role="alert">{error}</div>}

                      <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-6 sm:flex-row">
                        <button type="button" onClick={closeForm} className="min-h-12 rounded-xl bg-slate-100 px-8 font-bold text-slate-600 transition-colors hover:bg-slate-200">Cancel</button>
                        <button type="submit" disabled={submitting} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#0A4D92] px-8 text-base font-black text-white shadow-md transition-all hover:bg-[#083d75] disabled:opacity-50">
                          {submitting ? <><Loader2 className="h-5 w-5 animate-spin" /> Submitting request</> : "Submit claim request →"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                  <div className="space-y-6">
                    <h3 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2">1. Core Details</h3>
                    <div>
                      <label htmlFor="propertyName" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Property Name <span className="text-red-500">*</span></label>
                      <input id="propertyName" autoFocus={formOpen} value={form.propertyName} onChange={e => setForm(f=>({...f,propertyName:e.target.value}))}
                        placeholder="e.g. Royal Heritage Banquet"
                        className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                        <label htmlFor="category" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Category <span className="text-red-500">*</span></label>
                        <select id="category" value={form.category} onChange={e => setForm(f=>({...f,category:e.target.value}))}
                          className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors appearance-none">
                          {VENUE_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="listingType" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Listing Type</label>
                        <select id="listingType" value={form.listingType} onChange={e => setForm(f=>({...f,listingType:e.target.value,priceUnit:""}))}
                          className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors appearance-none">
                          <option>Venue</option><option>Stay</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="description" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Description <span className="text-red-500">*</span></label>
                      <textarea id="description" value={form.description} rows={4} onChange={e => setForm(f=>({...f,description:e.target.value}))}
                        placeholder="Detail the architecture, vibe, and unique selling points..."
                        className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors resize-none leading-relaxed" />
                    </div>
                  </div>

                  <div className="space-y-6 pt-6 border-t border-slate-100">
                    <h3 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2">2. Cover Media</h3>
                    <label htmlFor="coverImageUpload" className={`flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-8 transition-all ${uploadingImage ? "border-[#0A4D92] bg-[#0A4D92]/5 cursor-not-allowed" : coverImageUrl ? "border-green-500 bg-green-50" : "border-slate-300 bg-slate-50 cursor-pointer hover:border-[#0A4D92] hover:bg-[#0A4D92]/5"}`}>
                      {coverImageUrl ? (
                        <CheckCircle className="w-8 h-8 mb-3 text-green-500" />
                      ) : (
                        <Upload className={`w-8 h-8 mb-3 ${uploadingImage ? "text-[#0A4D92] animate-bounce" : "text-slate-400"}`} />
                      )}
                      
                      <span className={`text-sm font-bold ${coverImageUrl ? "text-green-700" : "text-slate-700"}`}>
                        {coverImageUrl ? "Cover Image Uploaded Successfully" : uploadingImage ? "Uploading Securely..." : "Upload High-Res Cover Photo"}
                      </span>
                      {!coverImageUrl && <span className="text-xs font-medium text-slate-400 mt-1">JPEG, PNG under 5MB</span>}
                      
                      <input id="coverImageUpload" type="file" accept="image/*" className="hidden" disabled={uploadingImage} onChange={e => { if (e.target.files?.[0]) handleImageUpload(e.target.files[0]); e.target.value = ""; }} />
                    </label>

                    {uploadingImage && (
                      <div className="mt-2">
                        <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden"><div className="h-full bg-[#0A4D92] transition-all duration-300 ease-out" style={{ width: `${uploadProgress}%` }} /></div>
                        <p className="text-xs text-[#0A4D92] font-bold mt-2 text-right">{uploadProgress}% Transferring</p>
                      </div>
                    )}
                  </div>

                  <div className="space-y-6 pt-6 border-t border-slate-100">
                    <h3 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2">3. Geolocation</h3>
                    <div>
                      <label htmlFor="location" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Street Address <span className="text-red-500">*</span></label>
                      <input id="location" value={form.location} onChange={e => setForm(f=>({...f,location:e.target.value}))}
                        placeholder="e.g. Plot 42, Industrial Area Phase 1"
                        className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      <div>
<label
  htmlFor="city"
  className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2"
>
  City <span className="text-red-500">*</span>
</label>

<select
  id="city"
  value={form.city}
  onChange={(e) =>
    setForm((f) => ({
      ...f,
      city: e.target.value,
    }))
  }
  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#0A4D92]"
>
  <option value="">Select city</option>
  {[...TARGET_CITIES, ...INDIAN_CITIES.filter((c) => !(TARGET_CITIES as string[]).includes(c))].map((c) => (
    <option key={c} value={c}>{c}</option>
  ))}
  <option value="Other">Other</option>
</select>
                        <label htmlFor="state" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">State <span className="text-red-500">*</span></label>
                        <input id="state" value={form.state} onChange={e => setForm(f=>({...f,state:e.target.value}))}
                          placeholder="e.g. Punjab"
                          className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
                      </div>
                      <div>
                        <label htmlFor="pincode" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Pincode <span className="text-red-500">*</span></label>
                        <input id="pincode" value={form.pincode} maxLength={6} onChange={e => setForm(f=>({...f,pincode:e.target.value.replace(/\D/g,"")}))}
                          placeholder="141001"
                          className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors font-mono" />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-6 pt-6 border-t border-slate-100">
                    <h3 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2">4. Logistics & Pricing</h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      <div>
                        <label htmlFor="price" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Base Price (₹) <span className="text-red-500">*</span></label>
                        <div className="relative">
                          <span className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">₹</span>
                          <input id="price" type="number" min="1" inputMode="numeric" value={form.price} onChange={e => setForm(f=>({...f,price:e.target.value}))}
                            placeholder="50000"
                            className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl pl-9 pr-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
                        </div>
                      </div>
                      <div>
                        <label htmlFor="priceUnit" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Price Unit <span className="text-red-500">*</span></label>
                        <select id="priceUnit" value={form.priceUnit} onChange={e => setForm(f=>({...f,priceUnit:e.target.value}))}
                          className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors appearance-none">
                          <option value="">Select the actual pricing unit</option>
                          {form.listingType === "Stay" ? (
                            <><option value="per_night">Per night</option><option value="per_month">Per month</option></>
                          ) : (
                            <><option value="per_event">Per event</option><option value="per_day">Per day</option><option value="per_hour">Per hour</option><option value="per_person">Per person</option></>
                          )}
                        </select>
                        <p className="mt-1 text-xs text-slate-500">Choose the unit from your actual host pricing terms. Citiviser never infers it from Venue or Stay.</p>
                      </div>
                      <div>
                        <label htmlFor="capacity" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Max Capacity <span className="text-red-500">*</span></label>
                        <div className="relative">
                          <input id="capacity" type="number" min="1" inputMode="numeric" value={form.capacity} onChange={e => setForm(f=>({...f,capacity:e.target.value}))}
                            placeholder="500"
                            className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
                        </div>
                      </div>
                      <div>
                        <label htmlFor="ownerPhone" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Direct Phone <span className="text-red-500">*</span></label>
                        <input id="ownerPhone" type="tel" inputMode="numeric" autoComplete="tel-national" value={form.ownerPhone} onChange={e => setForm(f=>({...f,ownerPhone:e.target.value}))}
                          placeholder="9876543210"
                          className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-6 pt-6 border-t border-slate-100">
                    <h3 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2">5. Direct Payment Routing</h3>
                    <div className="p-5 bg-blue/5 border border-blue/20 rounded-2xl space-y-4">
                      <div className="flex items-center gap-2 mb-2">
                        <Wallet className="w-5 h-5 text-blue" />
                        <h4 className="font-black text-slate-900">Direct Guest-to-Host Payments</h4>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div>
                          <label htmlFor="ownerUpiId" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Host UPI ID <span className="text-red-500">*</span></label>
                          <input id="ownerUpiId" type="text" autoComplete="off" autoCapitalize="off" spellCheck={false} value={form.ownerUpiId} onChange={e => setForm(f=>({...f,ownerUpiId:e.target.value}))}
                            placeholder="e.g. 9876543210@ybl"
                            className="w-full bg-white border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:border-[#0A4D92] transition-colors" />
                        </div>
                        <div>
                          <label htmlFor="ownerName" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Bank Registered Name <span className="text-red-500">*</span></label>
                          <input id="ownerName" type="text" value={form.ownerName} onChange={e => setForm(f=>({...f,ownerName:e.target.value}))}
                            placeholder="e.g. John Doe"
                            className="w-full bg-white border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:border-[#0A4D92] transition-colors" />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4 pt-6 border-t border-slate-100">
                    <h3 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2">6. Features Matrix</h3>
                    <div className="flex flex-wrap gap-2.5">
                      {AMENITIES_LIST.map(a => (
                        <button key={a} type="button" aria-pressed={form.amenities.includes(a)} onClick={() => toggleAmenity(a)}
                          className={`px-4 py-2 rounded-xl text-xs font-bold border-2 transition-all ${
                            form.amenities.includes(a)
                              ? "bg-slate-900 border-slate-900 text-white shadow-md"
                              : "bg-white border-slate-200 text-slate-500 hover:border-slate-300 hover:text-slate-800"
                          }`}>
                          {a}
                        </button>
                      ))}
                    </div>
                  </div>

                  {error && <div className="p-4 bg-red-50 border-l-4 border-red-500 text-sm font-semibold text-red-700" role="alert">Error: {error}</div>}

                  <div className="flex flex-col-reverse sm:flex-row gap-4 pt-8 mt-8 border-t border-slate-100">
                    <button type="button" onClick={closeForm} className="px-8 py-4 bg-slate-100 hover:bg-slate-200 rounded-xl font-bold text-slate-600 transition-colors">Cancel</button>
                    <button type="submit" disabled={submitting || uploadingImage}
                      className="flex-1 py-4 bg-[#0A4D92] hover:bg-[#083d75] text-white font-black text-lg rounded-xl shadow-[0_8px_16px_-6px_rgba(10,77,146,0.4)] hover:-translate-y-1 transition-all disabled:opacity-50 disabled:hover:translate-y-0 flex items-center justify-center gap-2"
                      {...RankEngine.generateVoiceProps(
                        isClaimMode ? "Submit claim request" : "Submit property",
                        isClaimMode ? "Request administrator review; ownership is not transferred" : "Submit property to network",
                      )}
                    >
                      {submitting ? (
                        <><Loader2 className="w-5 h-5 animate-spin" /> Processing Matrix...</>
                      ) : (
                        <>{isClaimMode ? "Submit claim request →" : "Submit to Network →"}</>
                      )}
                    </button>
                  </div>
                
                    </>
                  )}
</form>
              </div>
            </div>
          )}
        </section>
      </div>
    </>
  );
              }
                      
