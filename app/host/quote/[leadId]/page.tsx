"use client";
// app/host/quote/[leadId]/page.tsx — Host Quote Gateway (Postgres-backed)
//
// SECURITY MODEL (v2 — Supabase-only):
//   • Lead + venue load from /api/host/quote-context (IDOR-protected: only
//     the venue owner may read a lead).
//   • Identity is ALWAYS the verified Supabase session — the legacy Firebase
//     phone-OTP anonymous flow (which let a browser assert venue ownership)
//     is retired. Unclaimed venues are claimed atomically server-side as
//     part of submitQuote, with the verified caller becoming the owner.
//   • KYC/cover uploads go to Cloudinary (same unsigned preset as the host
//     portal); URLs are validated server-side before persistence.

// NEW SECURITY ARCHITECTURE (v1 context, preserved for history):
//   → Host receives secure link with leadId → hosted page loads lead+venue
//   → Requires Supabase login (owner match, or claim-if-unclaimed)
//   → Server action validates ownership, quote amount, state, and persists
//     the quote + claim in one atomic transaction.

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { submitQuote } from "@/app/actions/booking";
import { useAuth, type AppUser } from "@/components/AuthProvider";
import LoginModal from "@/components/LoginModal";
import type { Lead, Venue } from "@/types";
import {
  Loader2, CheckCircle, ShieldAlert, UploadCloud, IndianRupee,
  MapPin, Users, Calendar, Clock, FileCheck, PartyPopper, Shield, Phone,
} from "lucide-react";

const CLOUD_NAME    = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME!;
const UPLOAD_PRESET = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET!;

async function uploadToCloudinary(file: File, folder: string): Promise<string> {
  if (!CLOUD_NAME || !UPLOAD_PRESET) throw new Error("Cloud Storage not configured.");
  if (file.size > 5 * 1024 * 1024) throw new Error("File exceeds the 5MB limit.");
  const fd = new FormData();
  fd.append("file", file);
  fd.append("upload_preset", UPLOAD_PRESET);
  fd.append("folder", folder);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/auto/upload`, {
    method: "POST", body: fd,
  });
  if (!res.ok) throw new Error("Upload failed. Please try again.");
  const data = await res.json();
  if (typeof data.secure_url !== "string" || !data.secure_url.startsWith("https://")) {
    throw new Error("Upload failed (bad response).");
  }
  return data.secure_url as string;
}

export default function HostQuoteGateway() {
  const params  = useParams<{ leadId: string }>();
  const leadId  = params?.leadId ?? "";
  const router  = useRouter();
  const { user: sessionUser, loading: authLoading } = useAuth();

  const [lead,    setLead]    = useState<Lead | null>(null);
  const [venue,   setVenue]   = useState<Venue | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState("");
  const [showLogin, setShowLogin] = useState(false);
  const [gatewayStatus, setGatewayStatus] = useState<"open" | "expired" | "already_quoted" | "success">("open");

  // ── Quote form state ────────────────────────────────────────────────────────
  const [quoteAmount,   setQuoteAmount]   = useState("");
  const [upiId,         setUpiId]         = useState("");
  const [hostPhone,     setHostPhone]     = useState("");
  const [docFile,       setDocFile]       = useState<File | null>(null);
  const [photoFile,     setPhotoFile]     = useState<File | null>(null);
  const [isSubmitting,  setIsSubmitting]  = useState(false);

  // Whether the caller must CLAIM the venue (unclaimed) as part of quoting
  const [isClaimMode, setIsClaimMode] = useState(false);

  const verifiedUser: AppUser | null = sessionUser;

  const handleFileSelect = (file: File | undefined, type: "doc" | "photo") => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setError("File exceeds the 5MB limit."); return; }
    if (type === "doc") setDocFile(file);
    else setPhotoFile(file);
  };

  // ── 1. Fetch lead + venue (server-verified: caller must own the venue) ─────
  useEffect(() => {
    if (!leadId) { setError("Invalid link."); setLoading(false); return; }
    if (authLoading) return;
    if (!sessionUser) { setLoading(false); return; }

    const fetchData = async () => {
      try {
        const res = await fetch(`/api/host/quote-context?leadId=${encodeURIComponent(leadId)}`, {
          credentials: "include",
        });
        if (res.status === 403) {
          setError("This inquiry is not for a venue you own.");
          setLoading(false);
          return;
        }
        if (!res.ok) {
          setError("This inquiry does not exist.");
          setLoading(false);
          return;
        }
        const { lead: fetchedLead, venue: fetchedVenue } = await res.json();

        const now = Date.now();
        const expiresAtMs = fetchedLead.expiresAt
          ? new Date(fetchedLead.expiresAt).getTime()
          : now + 86400000;

        if (now > expiresAtMs || fetchedLead.status === "expired" || fetchedLead.status === "rejected") {
          setGatewayStatus("expired"); setLoading(false); return;
        }
        if (fetchedLead.status !== "new" && fetchedLead.status !== "pinged") {
          setGatewayStatus("already_quoted"); setLoading(false); return;
        }

        setLead(fetchedLead as Lead);
        setVenue(fetchedVenue as Venue);
        // Unclaimed venue: the caller claims it as part of quoting
        setIsClaimMode(!fetchedVenue.ownerUid);
        setLoading(false);
      } catch (err: any) {
        setError("Failed to load the inquiry. Please try again.");
        setLoading(false);
      }
    };

    fetchData();
  }, [leadId, sessionUser, authLoading]);

  // ── 2. Submit quote (Cloudinary upload + atomic server action) ─────────────
  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lead || !venue || !verifiedUser) return;

    const upiRegex = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
    if (!upiRegex.test(upiId.trim())) { setError("Invalid UPI ID. Must be a valid VPA (e.g., 9876543210@okicici)."); return; }
    if (!/^[6-9]\d{9}$/.test(hostPhone.trim())) { setError("Enter a valid 10-digit Indian mobile number."); return; }
    const numericQuote = Number(quoteAmount);
    if (isNaN(numericQuote) || numericQuote < 500) { setError("Minimum quote is ₹500."); return; }

    setIsSubmitting(true);
    setError("");

    try {
      let uploadedDocUrl   = (venue as any).kycDocUrl || (venue as any).kycDocumentUrl || "";
      let uploadedPhotoUrl = venue.coverImage     || "";

      const uid = verifiedUser.uid;
      if (docFile)   uploadedDocUrl   = await uploadToCloudinary(docFile,   `citiviser/host_kyc/${uid}`);
      if (photoFile) uploadedPhotoUrl = await uploadToCloudinary(photoFile, `citiviser/venues/${uid}/${venue.id}`);

      const fd = new FormData();
      fd.append("leadId", lead.id);
      fd.append("hostQuoteAmount", String(numericQuote));
      fd.append("upiId", upiId.trim());
      fd.append("ownerPhone", hostPhone);
      if (uploadedDocUrl)   fd.append("kycDocUrl", uploadedDocUrl);
      if (uploadedPhotoUrl) fd.append("coverImage", uploadedPhotoUrl);

      const result = await submitQuote(fd);
      if (!result.success) throw new Error(result.error || "Failed to submit quote.");

      setGatewayStatus("success");
    } catch (err: any) {
      console.error(err);
      setError(err?.message || "Failed to submit quote. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Render: Loading ───────────────────────────────────────────────────────
  if (loading || authLoading) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-900">
      <Loader2 className="w-10 h-10 text-blue-500 animate-spin" />
    </div>
  );

  // ── Render: Error (authenticated wrong-venue 403 included — never render an empty form) ──
  if (error && (!lead || gatewayStatus === "open")) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5">
      <div className="bg-slate-800 p-8 rounded-3xl border border-red-500/30 text-center max-w-md w-full shadow-2xl">
        <ShieldAlert className="w-12 h-12 text-red-500 mx-auto mb-4" />
        <h2 className="text-xl font-black text-white mb-2">Access Denied</h2>
        <p className="text-slate-400 text-sm mb-6">{error}</p>
        <button onClick={() => router.push(verifiedUser ? "/host/bookings" : "/")} className="w-full py-4 bg-slate-700 text-white font-bold rounded-xl">{verifiedUser ? "Back to Bookings" : "Go to Homepage"}</button>
      </div>
    </div>
  );

  // ── Render: Expired ───────────────────────────────────────────────────────
  if (gatewayStatus === "expired") return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5 text-center">
      <Clock className="w-16 h-16 text-amber-500 mx-auto mb-6" />
      <h2 className="text-3xl font-black text-white mb-3">Lead Expired</h2>
      <p className="text-slate-400 text-sm max-w-md mx-auto mb-8">The timeframe to submit a quote for this guest has elapsed.</p>
      <button onClick={() => router.push("/host/bookings")} className="px-8 py-3 bg-slate-800 text-white font-bold rounded-xl border border-slate-700">Back to Bookings</button>
    </div>
  );

  // ── Render: Already quoted ─────────────────────────────────────────────────
  if (gatewayStatus === "already_quoted" || gatewayStatus === "success") return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5 text-center">
      <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-6" />
      <h2 className="text-3xl font-black text-white mb-3">Quote Submitted</h2>
      <p className="text-slate-400 text-sm max-w-md mx-auto mb-8">Your quote has been routed to the guest. You will be notified when they complete payment.</p>
      <button onClick={() => router.push("/host/bookings")} className="px-8 py-3 bg-slate-800 text-white font-bold rounded-xl border border-slate-700">Back to Bookings</button>
    </div>
  );

  // ── Render: Login required ─────────────────────────────────────────────────
  if (!verifiedUser) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5">
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} forceType="host" />
      <div className="bg-slate-800 p-8 rounded-3xl border border-blue-500/30 text-center max-w-md w-full shadow-2xl">
        <Shield className="w-12 h-12 text-blue-500 mx-auto mb-4" />
        <h2 className="text-xl font-black text-white mb-2">Host Login Required</h2>
        <p className="text-slate-400 text-sm mb-6">
          Sign in to submit your quote. If this venue is unclaimed, signing in lets you claim it instantly.
        </p>
        <button
          onClick={() => setShowLogin(true)}
          className="w-full py-4 bg-blue-600 text-white font-black rounded-xl shadow-lg"
        >
          Sign In
        </button>
      </div>
    </div>
  );

  // ── Render: Main quote form (auth verified) ───────────────────────────────
  return (
    <main className="min-h-screen bg-slate-900 py-10 px-4 sm:px-6 font-sans text-slate-100">
      <div className="max-w-2xl mx-auto space-y-8">
        <div className="text-center mb-10">
          <ShieldAlert className="w-10 h-10 text-blue-500 mx-auto mb-4" />
          <h1 className="text-3xl font-black text-white tracking-tight">Citiviser Host Portal</h1>
          <div className="flex items-center justify-center gap-2 mt-3">
            <span className="text-[10px] font-black text-green-400 uppercase tracking-widest bg-green-500/10 px-3 py-1 rounded-full border border-green-500/20">
              ✓ Identity Verified
            </span>
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-800 px-3 py-1 rounded-full border border-slate-700">
              0% Commission
            </span>
          </div>
          {isClaimMode && (
            <p className="mt-3 text-xs font-bold text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-xl px-4 py-2 inline-block">
              This venue is unclaimed — submitting your quote claims it for your account (subject to admin review).
            </p>
          )}
        </div>

        {lead && (
          <div className="bg-slate-800 rounded-3xl border border-slate-700 p-6 sm:p-8 shadow-2xl">
            <h2 className="text-xs font-black text-slate-400 mb-5 uppercase tracking-widest">Guest Requirements</h2>
            <div className="grid grid-cols-2 gap-6 bg-slate-900 p-6 rounded-2xl border border-slate-700/50">
              <div className="col-span-2 pb-4 border-b border-slate-800">
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-2"><PartyPopper className="w-3.5 h-3.5" /> Event Type</p>
                <p className="font-black text-blue-400 text-xl">{lead.eventType}</p>
              </div>
              <div>
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-2"><Calendar className="w-3.5 h-3.5" /> Event Date</p>
                <p className="font-black text-white text-lg">{lead.eventDate}</p>
              </div>
              <div>
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-2"><Users className="w-3.5 h-3.5" /> Guests</p>
                <p className="font-black text-white text-lg">{lead.guestCount}</p>
              </div>
              <div className="col-span-2 pt-4 border-t border-slate-800">
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-3"><MapPin className="w-3.5 h-3.5" /> Event Rules</p>
                <div className="flex flex-wrap gap-2">
                  {(lead as any).message?.includes("DJ")      && <span className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-300 uppercase tracking-wider">DJ Required</span>}
                  {(lead as any).message?.includes("Alcohol")   && <span className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-300 uppercase tracking-wider">Alcohol Served</span>}
                  {(lead as any).message?.includes("Outside catering") && <span className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-300 uppercase tracking-wider">Outside Catering</span>}
                  {!(lead as any).message?.includes("DJ") && !(lead as any).message?.includes("Alcohol") && !(lead as any).message?.includes("Outside catering") && <span className="text-slate-500 text-[11px] font-bold uppercase tracking-wider">Standard Parameters</span>}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="bg-slate-800 rounded-[2rem] border border-slate-700 p-6 sm:p-10 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-600 via-blue-400 to-transparent" />
          <form onSubmit={handleSubmitQuote} className="space-y-8">
            <div className="space-y-3">
              <label className="text-xs font-black text-white uppercase tracking-widest flex items-center gap-2">
                <IndianRupee className="w-4 h-4 text-blue-500" /> Your Total Quote (₹)
              </label>
              <div className="relative">
                <span className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400 font-black text-2xl">₹</span>
                <input
                  type="number" required min={500} inputMode="numeric"
                  value={quoteAmount}
                  onChange={e => setQuoteAmount(e.target.value)}
                  className="w-full bg-slate-900 border-2 border-slate-700 rounded-2xl pl-12 pr-4 py-5 text-2xl font-black text-white outline-none focus:border-blue-500"
                  placeholder="e.g. 150000"
                />
              </div>
            </div>
            <hr className="border-slate-700" />
            <div className="space-y-4">
              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-2">Payout UPI ID *</label>
                <input
                  type="text" required value={upiId}
                  onChange={e => setUpiId(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-4 text-sm font-bold text-white outline-none focus:border-blue-500"
                  placeholder="e.g. 9876543210@paytm"
                />
              </div>
              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-2">WhatsApp Number *</label>
                <input
                  type="tel" required maxLength={10} inputMode="numeric" autoComplete="tel-national"
                  value={hostPhone}
                  onChange={e => setHostPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-4 text-sm font-bold text-white outline-none focus:border-blue-500"
                  placeholder="10-digit mobile number"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(["doc", "photo"] as const).map(type => {
                  const file    = type === "doc" ? docFile : photoFile;
                  const label   = type === "doc" ? "Electricity Bill / Lease" : "Venue Cover Photo";
                  const accept  = type === "doc" ? ".pdf,.jpg,.jpeg,.png" : "image/jpeg,image/png,image/webp";
                  return (
                    <label key={type} className={`relative border-2 border-dashed ${file ? "border-green-500/50 bg-green-500/5" : "border-slate-600"} rounded-xl p-5 flex flex-col items-center justify-center text-center cursor-pointer`}>
                      <input type="file" className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" accept={accept} onChange={e => handleFileSelect(e.target.files?.[0], type)} />
                      {file ? (
                        <><FileCheck className="w-7 h-7 text-green-500 mb-2" /><span className="text-[10px] font-black text-green-400 truncate w-full px-2">{file.name}</span></>
                      ) : (
                        <><UploadCloud className="w-7 h-7 text-slate-400 mb-2" /><span className="text-xs font-black text-slate-300">{label}</span><span className="text-[10px] font-bold text-slate-500 mt-1 uppercase tracking-widest">Under 5MB</span></>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
            {error && (
              <div className="bg-red-500/10 border border-red-500/20 text-red-400 px-4 py-4 rounded-xl text-xs font-bold text-center">{error}</div>
            )}
            <button
              type="submit" disabled={isSubmitting}
              className="w-full py-6 bg-blue-600 hover:bg-blue-500 text-white text-base font-black uppercase tracking-widest rounded-xl shadow-[0_8px_30px_rgba(37,99,235,0.3)] transition-all active:scale-95 flex items-center justify-center gap-3 disabled:opacity-50"
            >
              {isSubmitting ? <><Loader2 className="w-6 h-6 animate-spin" /> Submitting...</> : "Verify & Submit Quote"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
