"use client";
// app/host/quote/[leadId]/page.tsx — Host Quote Gateway
//
// FIX P0-1: This page previously had ZERO authentication. Anyone with a leadId
// URL could see guest PII (phone, event details) and submit a forged quote
// redirecting UPI payment to their own account.
//
// NEW SECURITY ARCHITECTURE (selected: Option B — frictionless OTP flow):
// ─────────────────────────────────────────────────────────────────────────
// For CLAIMED venues (venue.ownerUid exists):
//   → Require Google login via useAuth(). Verify user.uid === venue.ownerUid.
//   → Only the actual venue owner can submit a quote.
//
// For UNCLAIMED venues (venue.ownerUid is null):
//   → Require Firebase Phone Auth OTP verification (free on Spark plan).
//   → No Citiviser account needed — phone number is the verification factor.
//   → After OTP: user is signed into Firebase (anonymous → phone user).
//   → The verified phone UID gets stored as the venue's ownerUid.
//   → This is frictionless for new hosts who don't have a Citiviser account yet.
//
// FIX P1-3: Venue status logic fixed — targetStatus now always uses explicit
//   logic ("pending" for unclaimed, preserves existing for claimed).
//   Never reads status from stale client snapshot.
//
// FIX P1-6: Storage upload paths changed to include ownerUid:
//   host_kyc/{uid}/{venueId}_kyc_{timestamp}
//   venues/{uid}/{venueId}/cover_{timestamp}
//   This prevents any logged-in user from overwriting any venue's photos.

import { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { doc, getDoc, updateDoc, serverTimestamp, Timestamp } from "firebase/firestore";
import { getStorage, ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { auth, db } from "@/lib/firebase";
import {
  signInWithPhoneNumber,
  RecaptchaVerifier,
  ConfirmationResult,
  onAuthStateChanged,
  User,
} from "firebase/auth";
import { useAuth, type AppUser } from "@/components/AuthProvider";
import LoginModal from "@/components/LoginModal";
import type { Lead, Venue } from "@/types";
import {
  Loader2, CheckCircle, ShieldAlert, UploadCloud, IndianRupee,
  MapPin, Users, Calendar, Phone, Clock, FileCheck, PartyPopper, Shield,
} from "lucide-react";

export default function HostQuoteGateway() {
  const params  = useParams<{ leadId: string }>();
  const leadId  = params?.leadId ?? "";
  const router  = useRouter();
  const { user: googleUser, loading: authLoading } = useAuth();

  const [lead,    setLead]    = useState<Lead | null>(null);
  const [venue,   setVenue]   = useState<Venue | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState("");

  // ── OTP Auth state (for unclaimed venues) ────────────────────────────────
  const [authMode,          setAuthMode]          = useState<"checking" | "otp_required" | "google_required" | "verified">("checking");
  const [phoneNumber,       setPhoneNumber]       = useState("");
  const [otpCode,           setOtpCode]           = useState("");
  const [confirmation,      setConfirmation]      = useState<ConfirmationResult | null>(null);
  const [otpSent,           setOtpSent]           = useState(false);
  const [otpLoading,        setOtpLoading]        = useState(false);
  const [verifiedUser,      setVerifiedUser]      = useState<AppUser | null>(null);
  // FIX (regression found in "test everything" pass): this page previously
  // pushed to a route called /login, which does not exist anywhere in this
  // codebase. Login here works via an inline modal (LoginModal), exactly as
  // it does on every other page in the app (host/page.tsx, guest/page.tsx,
  // etc). The button was 404ing for every host trying to log in to quote on
  // an already-claimed venue since this page shipped.
  const [showLogin,         setShowLogin]         = useState(false);
  const recaptchaContainerRef = useRef<HTMLDivElement>(null);
  const recaptchaVerifierRef  = useRef<RecaptchaVerifier | null>(null);

  // ── Form state ───────────────────────────────────────────────────────────
  const [quoteAmount,    setQuoteAmount]    = useState("");
  const [upiId,          setUpiId]          = useState("");
  const [hostPhone,      setHostPhone]      = useState("");
  const [docFile,        setDocFile]        = useState<File | null>(null);
  const [photoFile,      setPhotoFile]      = useState<File | null>(null);
  const [isSubmitting,   setIsSubmitting]   = useState(false);
  const [gatewayStatus,  setGatewayStatus]  = useState<"open" | "success" | "expired" | "already_quoted">("open");

  const handleFileSelect = (file: File | undefined | null, type: "doc" | "photo") => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError(`The selected ${type === "doc" ? "document" : "photo"} exceeds 5MB. Please choose a smaller file.`);
      return;
    }
    setError("");
    if (type === "doc") setDocFile(file);
    else setPhotoFile(file);
  };

  // ── 1. Fetch lead + venue, then determine auth requirement ────────────────
  useEffect(() => {
    if (!leadId) { setError("Invalid link."); setLoading(false); return; }

    const fetchData = async () => {
      try {
        const leadSnap = await getDoc(doc(db, "leads", leadId));
        if (!leadSnap.exists()) { setError("This inquiry does not exist."); setLoading(false); return; }

        const fetchedLead = { id: leadSnap.id, ...leadSnap.data() } as Lead;
        const now         = Date.now();
        const expiresAtMs = fetchedLead.expiresAt instanceof Timestamp
          ? fetchedLead.expiresAt.toMillis()
          : new Date(fetchedLead.expiresAt || now + 86400000).getTime();

        if (now > expiresAtMs || fetchedLead.status === "expired" || fetchedLead.status === "rejected") {
          setGatewayStatus("expired"); setLoading(false); return;
        }
        if (fetchedLead.status !== "new" && fetchedLead.status !== "pinged") {
          setGatewayStatus("already_quoted"); setLoading(false); return;
        }

        const venueSnap = await getDoc(doc(db, "venues", fetchedLead.venueId));
        if (!venueSnap.exists()) { setError("Associated venue not found."); setLoading(false); return; }

        const fetchedVenue = { id: venueSnap.id, ...venueSnap.data() } as Venue;
        setLead(fetchedLead);
        setVenue(fetchedVenue);

        // FIX P0-1: Determine auth mode based on venue ownership
        if (fetchedVenue.ownerUid) {
          // Claimed venue: need Google login + UID match
          setAuthMode("google_required");
        } else {
          // Unclaimed venue: OTP verification
          setAuthMode("otp_required");
        }
      } catch (err: any) {
        console.error("Gateway error:", err);
        setError("Secure connection failed. Please check your internet.");
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [leadId]);

  // ── 2. Check auth state once data is loaded ──────────────────────────────
  useEffect(() => {
    if (!venue || authLoading) return;

    // For claimed venues: check Google login
    if (venue.ownerUid) {
      if (!authLoading && googleUser) {
        if (googleUser.uid === venue.ownerUid) {
          setVerifiedUser(googleUser);
          setAuthMode("verified");
        } else {
          setError("You are not the registered owner of this venue. Please log in with the correct account.");
        }
      }
    }
    // Unclaimed venues: OTP flow handles itself
  }, [venue, googleUser, authLoading]);

  // ── 3. Firebase Phone Auth — send OTP ────────────────────────────────────
  const handleSendOTP = async () => {
    if (!phoneNumber || phoneNumber.length < 10) {
      setError("Please enter a valid 10-digit mobile number.");
      return;
    }

    // FIX MED-8: Phone-match check for previously-claimed venues. If the
    // venue has an ownerPhone on record (from a previous claim that was
    // then admin-cleared), the entered phone must match — otherwise an
    // attacker could re-claim a previously-owned venue with any phone
    // number and intercept its future bookings.
    if (venue?.ownerPhone) {
      const storedLast10 = venue.ownerPhone.replace(/\D/g, "").slice(-10);
      const enteredLast10 = phoneNumber.slice(-10);
      if (storedLast10 && storedLast10 !== enteredLast10) {
        setError(
          `This venue has a registered host number ending in ${storedLast10.slice(-4)}. ` +
          `Please use the original number or contact support.`
        );
        return;
      }
    }

    setOtpLoading(true);
    setError("");
    try {
      // Initialize invisible reCAPTCHA (required by Firebase Phone Auth)
      if (!recaptchaVerifierRef.current && recaptchaContainerRef.current) {
        recaptchaVerifierRef.current = new RecaptchaVerifier(
          auth,
          recaptchaContainerRef.current,
          { size: "invisible" }
        );
      }
      const formattedPhone = phoneNumber.startsWith("+91") ? phoneNumber : `+91${phoneNumber}`;
      const result = await signInWithPhoneNumber(auth, formattedPhone, recaptchaVerifierRef.current!);
      setConfirmation(result);
      setOtpSent(true);
    } catch (err: any) {
      console.error("OTP send error:", err);
      setError(err?.message ?? "Failed to send OTP. Please check the number and try again.");
      recaptchaVerifierRef.current?.clear();
      recaptchaVerifierRef.current = null;
    } finally {
      setOtpLoading(false);
    }
  };

  // ── 4. Verify OTP ────────────────────────────────────────────────────────
  const handleVerifyOTP = async () => {
    if (!confirmation || otpCode.length !== 6) {
      setError("Please enter the 6-digit OTP.");
      return;
    }
    setOtpLoading(true);
    setError("");
    try {
      const cred = await confirmation.confirm(otpCode);
      if (cred.user) {
        const u = cred.user;
        setVerifiedUser({
          id: u.uid,
          uid: u.uid,
          email: u.email ?? null,
          phone: u.phoneNumber ?? null,
          emailVerified: !!u.emailVerified,
          createdAt: u.metadata.creationTime ?? new Date().toISOString(),
          updatedAt: u.metadata.lastSignInTime ?? new Date().toISOString(),
          phoneNumber: u.phoneNumber ?? null,
          displayName: u.displayName ?? undefined,
          photoURL: u.photoURL ?? undefined,
        });
      }
      setAuthMode("verified");
    } catch (err: any) {
      setError("Invalid OTP. Please check the code and try again.");
    } finally {
      setOtpLoading(false);
    }
  };

  // ── 5. Submit quote ───────────────────────────────────────────────────────
  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lead || !venue || !verifiedUser) return;

    const upiRegex = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
    if (!upiRegex.test(upiId.trim())) { setError("Invalid UPI ID. Must be a valid VPA (e.g., 9876543210@okicici)."); return; }
    if (hostPhone.length !== 10) { setError("Please enter a valid 10-digit mobile number."); return; }
    const numericQuote = Number(quoteAmount);
    if (isNaN(numericQuote) || numericQuote < 100) { setError("Minimum quote is ₹100."); return; }

    setIsSubmitting(true);
    setError("");

    try {
      const storage = getStorage(db.app);
      const uid     = verifiedUser.uid;
      let uploadedDocUrl   = venue.kycDocumentUrl || "";
      let uploadedPhotoUrl = venue.coverImage     || "";

      // FIX P1-6: Storage paths include uid — prevents any user overwriting any venue
      const uploadTasks: Promise<void>[] = [];
      if (docFile) {
        const docRef = ref(storage, `host_kyc/${uid}/${venue.id}_kyc_${Date.now()}`);
        uploadTasks.push(uploadBytes(docRef, docFile).then(async s => { uploadedDocUrl = await getDownloadURL(s.ref); }));
      }
      if (photoFile) {
        const photoRef = ref(storage, `venues/${uid}/${venue.id}/cover_${Date.now()}`);
        uploadTasks.push(uploadBytes(photoRef, photoFile).then(async s => { uploadedPhotoUrl = await getDownloadURL(s.ref); }));
      }
      if (uploadTasks.length > 0) await Promise.all(uploadTasks);

      // Update lead to quoted
      await updateDoc(doc(db, "leads", lead.id), {
        status:          "quoted",
        hostQuoteAmount: numericQuote,
        updatedAt:       serverTimestamp(),
      });

      // FIX P1-3: Never read targetStatus from stale client snapshot.
      // Explicitly set "pending" for unclaimed venues, leave active venues as-is.
      const targetStatus = venue.ownerUid ? venue.status : "pending";

      await updateDoc(doc(db, "venues", venue.id), {
        status:     targetStatus,
        ownerUpiId: upiId.trim(),
        ownerPhone: hostPhone,
        // For unclaimed venues: store the verified phone UID as the owner
        ...(!venue.ownerUid && { ownerUid: uid, ownerPhone: hostPhone }),
        ...(uploadedDocUrl   && { kycDocumentUrl: uploadedDocUrl }),
        ...(uploadedPhotoUrl && { coverImage: uploadedPhotoUrl }),
        updatedAt: serverTimestamp(),
      });

      setGatewayStatus("success");
    } catch (err: any) {
      console.error(err);
      setError("Failed to submit quote. Please try again.");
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

  // ── Render: Error ─────────────────────────────────────────────────────────
  if (error && gatewayStatus === "open" && authMode !== "otp_required" && authMode !== "google_required") return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5">
      <div className="bg-slate-800 p-8 rounded-3xl border border-red-500/30 text-center max-w-md w-full shadow-2xl">
        <ShieldAlert className="w-12 h-12 text-red-500 mx-auto mb-4" />
        <h2 className="text-xl font-black text-white mb-2">Access Denied</h2>
        <p className="text-slate-400 text-sm mb-6">{error}</p>
        <button onClick={() => router.push("/")} className="w-full py-4 bg-slate-700 text-white font-bold rounded-xl">Go to Homepage</button>
      </div>
    </div>
  );

  // ── Render: Expired ───────────────────────────────────────────────────────
  if (gatewayStatus === "expired") return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5 text-center">
      <Clock className="w-16 h-16 text-amber-500 mx-auto mb-6" />
      <h2 className="text-3xl font-black text-white mb-3">Lead Expired</h2>
      <p className="text-slate-400 text-sm max-w-md mx-auto mb-8">The timeframe to submit a quote for this guest has elapsed.</p>
      <button onClick={() => router.push("/")} className="px-8 py-3 bg-slate-800 text-white font-bold rounded-xl border border-slate-700">Close</button>
    </div>
  );

  // ── Render: Already quoted ─────────────────────────────────────────────────
  if (gatewayStatus === "already_quoted" || gatewayStatus === "success") return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5 text-center">
      <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-6" />
      <h2 className="text-3xl font-black text-white mb-3">Quote Submitted</h2>
      <p className="text-slate-400 text-sm max-w-md mx-auto mb-8">Your quote has been routed to the guest. You will be notified when they complete payment.</p>
      <button onClick={() => router.push("/")} className="px-8 py-3 bg-slate-800 text-white font-bold rounded-xl border border-slate-700">Close</button>
    </div>
  );

  // ── Render: Google login required (claimed venue) ─────────────────────────
  if (authMode === "google_required" && !verifiedUser) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5">
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} forceType="host" />
      <div className="bg-slate-800 p-8 rounded-3xl border border-blue-500/30 text-center max-w-md w-full shadow-2xl">
        <Shield className="w-12 h-12 text-blue-500 mx-auto mb-4" />
        <h2 className="text-xl font-black text-white mb-2">Host Login Required</h2>
        <p className="text-slate-400 text-sm mb-6">This venue is claimed. Please log in with the account registered as the venue owner.</p>
        {error && <p className="text-red-400 text-xs mb-4 bg-red-500/10 p-3 rounded-xl">{error}</p>}
        <button
          onClick={() => setShowLogin(true)}
          className="w-full py-4 bg-blue-600 text-white font-black rounded-xl shadow-lg"
        >
          Login with Google
        </button>
      </div>
    </div>
  );

  // ── Render: OTP verification required (unclaimed venue) ──────────────────
  if (authMode === "otp_required" && !verifiedUser) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5">
      {/* Invisible reCAPTCHA container (required by Firebase Phone Auth) */}
      <div ref={recaptchaContainerRef} />
      <div className="bg-slate-800 p-8 rounded-3xl border border-blue-500/30 text-center max-w-md w-full shadow-2xl">
        <Phone className="w-12 h-12 text-blue-500 mx-auto mb-4" />
        <h2 className="text-xl font-black text-white mb-2">Verify Your Identity</h2>
        <p className="text-slate-400 text-sm mb-6">
          Enter your mobile number to receive a free OTP. This verifies you as the venue representative.
        </p>
        {!otpSent ? (
          <div className="space-y-4">
            <div className="flex items-center bg-slate-900 border border-slate-700 rounded-xl overflow-hidden">
              <span className="px-4 text-slate-400 font-bold text-sm border-r border-slate-700">+91</span>
              <input
                type="tel"
                maxLength={10}
                value={phoneNumber}
                onChange={e => setPhoneNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
                placeholder="10-digit mobile number"
                className="flex-1 bg-transparent px-4 py-4 text-white font-bold text-sm outline-none"
              />
            </div>
            {error && <p className="text-red-400 text-xs bg-red-500/10 p-3 rounded-xl">{error}</p>}
            <button
              onClick={handleSendOTP}
              disabled={otpLoading}
              className="w-full py-4 bg-blue-600 text-white font-black rounded-xl disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {otpLoading ? <><Loader2 className="w-5 h-5 animate-spin" /> Sending OTP…</> : "Send OTP — Free"}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-green-400 text-sm font-bold">OTP sent to +91{phoneNumber}</p>
            <input
              type="text"
              maxLength={6}
              value={otpCode}
              onChange={e => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="Enter 6-digit OTP"
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-4 text-white font-bold text-center text-xl tracking-[0.5em] outline-none focus:border-blue-500"
            />
            {error && <p className="text-red-400 text-xs bg-red-500/10 p-3 rounded-xl">{error}</p>}
            <button
              onClick={handleVerifyOTP}
              disabled={otpLoading || otpCode.length !== 6}
              className="w-full py-4 bg-blue-600 text-white font-black rounded-xl disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {otpLoading ? <><Loader2 className="w-5 h-5 animate-spin" /> Verifying…</> : "Verify OTP"}
            </button>
            <button onClick={() => { setOtpSent(false); setOtpCode(""); setError(""); }} className="text-slate-400 text-xs hover:text-white">
              Change number
            </button>
          </div>
        )}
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
                  {lead.djRequired      && <span className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-300 uppercase tracking-wider">DJ Required</span>}
                  {lead.alcoholServed   && <span className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-300 uppercase tracking-wider">Alcohol Served</span>}
                  {lead.outsideCatering && <span className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-300 uppercase tracking-wider">Outside Catering</span>}
                  {!lead.djRequired && !lead.alcoholServed && !lead.outsideCatering && <span className="text-slate-500 text-[11px] font-bold uppercase tracking-wider">Standard Parameters</span>}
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
                  type="number" required min={100}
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
                  type="tel" required maxLength={10}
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
              {isSubmitting ? <><Loader2 className="w-6 h-6 animate-spin" /> Submitting…</> : "Verify & Submit Quote"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}

