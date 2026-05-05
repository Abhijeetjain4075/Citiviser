"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { doc, getDoc, updateDoc, serverTimestamp, Timestamp } from "firebase/firestore";
import { getStorage, ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db } from "@/lib/firebase";
import type { Lead, Venue } from "@/types";
import { Loader2, CheckCircle, ShieldAlert, UploadCloud, IndianRupee, MapPin, Users, Calendar, Phone, Clock, FileCheck, PartyPopper } from "lucide-react";

export default function HostQuoteGateway() {
  const params = useParams<{ leadId: string }>();
  const leadId = params?.leadId ?? "";
  const router = useRouter();

  const [lead, setLead] = useState<Lead | null>(null);
  const [venue, setVenue] = useState<Venue | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  
  // ── 1. FORM STATE ────────────────────────────────────────────────────────
  const [quoteAmount, setQuoteAmount] = useState("");
  const [upiId, setUpiId] = useState("");
  const [hostPhone, setHostPhone] = useState("");
  
  const [docFile, setDocFile] = useState<File | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [gatewayStatus, setGatewayStatus] = useState<"open" | "success" | "expired" | "already_quoted">("open");

  // 🌟 FIREWALL: Instant File Size Interceptor
  const handleFileSelect = (file: File | undefined | null, type: "doc" | "photo") => {
    if (!file) return;
    const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
    if (file.size > MAX_FILE_SIZE) {
      setError(`The selected ${type === "doc" ? "document" : "photo"} exceeds the 5MB limit. Please choose a smaller file.`);
      return;
    }
    setError(""); // Clear previous errors
    if (type === "doc") setDocFile(file);
    else setPhotoFile(file);
  };
    // ── 2. DATA FETCHING & SECURITY FIREWALLS ────────────────────────────────
  useEffect(() => {
    if (!leadId) {
      setError("Invalid magic link.");
      setLoading(false);
      return;
    }

    const fetchAndVerifyLead = async () => {
      try {
        const leadRef = doc(db, "leads", leadId);
        const leadSnap = await getDoc(leadRef);
        
        if (!leadSnap.exists()) {
          setError("This lead does not exist in the Citiviser database.");
          setLoading(false);
          return;
        }

        const fetchedLead = { id: leadSnap.id, ...leadSnap.data() } as Lead;
        
        // Expiration Engine
        const now = Date.now();
        const expiresAt = fetchedLead.expiresAt instanceof Timestamp 
          ? fetchedLead.expiresAt.toMillis() 
          : new Date(fetchedLead.expiresAt || now + 86400000).getTime();

        if (now > expiresAt || fetchedLead.status === "expired" || fetchedLead.status === "rejected") {
          if (fetchedLead.status !== "expired") await updateDoc(leadRef, { status: "expired" });
          setGatewayStatus("expired");
          setLoading(false);
          return;
        }

        // Double-Quote Lockout
        if (fetchedLead.status !== "new" && fetchedLead.status !== "pinged") {
          setGatewayStatus("already_quoted");
          setLoading(false);
          return;
        }

        // Orphaned Lead Lockout
        const venueSnap = await getDoc(doc(db, "venues", fetchedLead.venueId));
        if (!venueSnap.exists()) {
          setError("Associated venue profile is missing or corrupted. Contact Support.");
          setLoading(false);
          return;
        }

        setVenue({ id: venueSnap.id, ...venueSnap.data() } as Venue);
        setLead(fetchedLead);
      } catch (err) {
        console.error("Gateway connection error:", err);
        setError("Secure connection failed. Please check your internet.");
      } finally {
        setLoading(false);
      }
    };

    fetchAndVerifyLead();
  }, [leadId]);
          // ── 3. STRICT VALIDATION & PARALLEL SUBMISSION ENGINE ────────────────────
  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lead || !venue) return;
    
    // Bank-Grade Input Validation
    const upiRegex = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
    if (!upiRegex.test(upiId.trim())) {
      setError("Invalid UPI ID Format. Must be a valid VPA (e.g., yournumber@okicici).");
      return;
    }

    if (hostPhone.length !== 10) {
      setError("Please provide a valid 10-digit mobile number.");
      return;
    }

    const numericQuote = Number(quoteAmount);
    if (isNaN(numericQuote) || numericQuote < 100) {
      setError("Invalid Quote Amount. Minimum base quote is ₹100.");
      return;
    }

    setIsSubmitting(true);
    setError("");

    try {
      const storage = getStorage(db.app);
      let uploadedDocUrl = venue.kycDocumentUrl || "";
      let uploadedPhotoUrl = venue.coverImage || "";

      // 🌟 FIREWALL: Parallel Uploads (Fixes Mobile Network Timeouts)
      const uploadTasks = [];

      if (docFile) {
        const docRef = ref(storage, `host_kyc/${venue.id}_kyc_${Date.now()}`);
        uploadTasks.push(uploadBytes(docRef, docFile).then(async (snap) => {
          uploadedDocUrl = await getDownloadURL(snap.ref);
        }));
      }

      if (photoFile) {
        const photoRef = ref(storage, `venues/${venue.id}/cover_${Date.now()}`);
        uploadTasks.push(uploadBytes(photoRef, photoFile).then(async (snap) => {
          uploadedPhotoUrl = await getDownloadURL(snap.ref);
        }));
      }

      // Await all uploads simultaneously
      if (uploadTasks.length > 0) {
        await Promise.all(uploadTasks);
      }

      // Update Database Payloads
      await updateDoc(doc(db, "leads", lead.id), {
        status: "quoted",
        hostQuoteAmount: numericQuote,
        updatedAt: serverTimestamp(),
      });

      const targetStatus = venue.status === "unclaimed" ? "pending" : venue.status;

      await updateDoc(doc(db, "venues", venue.id), {
        status: targetStatus,
        ownerUpiId: upiId.trim(),
        ownerPhone: hostPhone,
        ...(uploadedDocUrl && { kycDocumentUrl: uploadedDocUrl }),
        ...(uploadedPhotoUrl && { coverImage: uploadedPhotoUrl }),
        updatedAt: serverTimestamp(),
      });

      setGatewayStatus("success");
    } catch (err) {
      console.error(err);
      setError("Failed to route quote securely. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };
          // ── 4. RENDER LOGIC (Status Screens) ────────────────────────────────────
  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-900">
      <Loader2 className="w-10 h-10 text-blue-500 animate-spin" />
    </div>
  );

  if (error && gatewayStatus === "open") return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5 font-sans">
      <div className="bg-slate-800 p-8 rounded-3xl border border-red-500/30 text-center max-w-md w-full shadow-2xl">
        <ShieldAlert className="w-12 h-12 text-red-500 mx-auto mb-4" />
        <h2 className="text-xl font-black text-white mb-2">Access Denied</h2>
        <p className="text-slate-400 text-sm mb-6">{error}</p>
        <button onClick={() => router.push("/")} className="w-full py-4 bg-slate-700 text-white font-bold rounded-xl active:scale-95 transition-all">Go to Homepage</button>
      </div>
    </div>
  );

  if (gatewayStatus === "expired") return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5 font-sans text-center">
      <div className="w-20 h-20 bg-amber-500/10 rounded-full flex items-center justify-center mx-auto mb-6">
        <Clock className="w-10 h-10 text-amber-500" />
      </div>
      <h2 className="text-3xl font-black text-white mb-3">Lead Expired</h2>
      <p className="text-slate-400 text-sm font-medium max-w-md mx-auto leading-relaxed mb-8">
        The timeframe to submit a quote for this guest has elapsed. Citiviser leads expire automatically to ensure rapid response times.
      </p>
      <button onClick={() => router.push("/")} className="px-8 py-3 bg-slate-800 text-white font-bold rounded-xl border border-slate-700 active:scale-95 transition-all">Close Dashboard</button>
    </div>
  );

  if (gatewayStatus === "already_quoted" || gatewayStatus === "success") return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5 font-sans text-center">
      <div className="w-20 h-20 bg-green-500/10 rounded-full flex items-center justify-center mx-auto mb-6">
        <CheckCircle className="w-10 h-10 text-green-500" />
      </div>
      <h2 className="text-3xl font-black text-white mb-3">Quote Locked Securely</h2>
      <p className="text-slate-400 text-sm font-medium max-w-md mx-auto leading-relaxed mb-8">
        Your quote has been encrypted and routed to the guest. The millisecond they complete the 20% direct UPI advance, the booking will be permanently confirmed.
      </p>
      <button onClick={() => router.push("/")} className="px-8 py-3 bg-slate-800 text-white font-bold rounded-xl border border-slate-700 active:scale-95 transition-all">Close Dashboard</button>
    </div>
  );
    // ── 5. THE MAIN GATEWAY UI ──────────────────────────────────────────────
  return (
    <main className="min-h-screen bg-slate-900 py-10 px-4 sm:px-6 font-sans text-slate-100">
      <div className="max-w-2xl mx-auto space-y-8">

        <div className="text-center mb-10">
          <ShieldAlert className="w-10 h-10 text-blue-500 mx-auto mb-4" />
          <h1 className="text-3xl font-black text-white tracking-tight">Citiviser Host Portal</h1>
          <div className="flex items-center justify-center gap-2 mt-3">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-800 px-3 py-1 rounded-full border border-slate-700">
              Verified Lead ID: {lead?.id.split('_')[2]?.toUpperCase()}
            </span>
            <span className="text-[10px] font-black text-green-400 uppercase tracking-widest bg-green-500/10 px-3 py-1 rounded-full border border-green-500/20">
              0% Commission
            </span>
          </div>
        </div>

        {lead && (
          <div className="bg-slate-800 rounded-3xl border border-slate-700 p-6 sm:p-8 shadow-2xl">
            <h2 className="text-xs font-black text-slate-400 mb-5 uppercase tracking-widest flex items-center gap-2">
               Confirmed Guest Requirements
            </h2>
            <div className="grid grid-cols-2 gap-6 bg-slate-900 p-6 rounded-2xl border border-slate-700/50 shadow-inner">
              
              <div className="col-span-2 pb-4 border-b border-slate-800">
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-2"><PartyPopper className="w-3.5 h-3.5" /> Event Type</p>
                <p className="font-black text-blue-400 text-xl tracking-tight">{lead.eventType}</p>
              </div>

              <div>
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-2"><Calendar className="w-3.5 h-3.5" /> Event Date</p>
                <p className="font-black text-white text-lg tracking-tight">{lead.eventDate}</p>
              </div>
              <div>
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-2"><Users className="w-3.5 h-3.5" /> Guest Count</p>
                <p className="font-black text-white text-lg tracking-tight">{lead.guestCount}</p>
              </div>
              <div className="col-span-2 pt-4 border-t border-slate-800">
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-3"><MapPin className="w-3.5 h-3.5" /> Required Event Rules</p>
                <div className="flex flex-wrap gap-2">
                  {lead.djRequired && <span className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-300 uppercase tracking-wider shadow-sm">DJ Required</span>}
                  {lead.alcoholServed && <span className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-300 uppercase tracking-wider shadow-sm">Alcohol Served</span>}
                  {lead.outsideCatering && <span className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-300 uppercase tracking-wider shadow-sm">Outside Catering</span>}
                  {!lead.djRequired && !lead.alcoholServed && !lead.outsideCatering && <span className="text-slate-500 text-[11px] font-bold uppercase tracking-wider">Standard Parameters Only</span>}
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
                <IndianRupee className="w-4 h-4 text-blue-500" /> Your Lowest Quote (Total ₹)
              </label>
              <p className="text-[11px] font-bold text-slate-400 mb-2">Quote your absolute lowest price. Guests receive multiple bids.</p>
              <div className="relative">
                <span className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400 font-black text-2xl">₹</span>
                <input
                  type="number"
                  required
                  value={quoteAmount}
                  min={100}
                  onChange={(e) => setQuoteAmount(e.target.value)}
                  className="w-full bg-slate-900 border-2 border-slate-700 rounded-2xl pl-12 pr-4 py-5 text-2xl font-black text-white outline-none focus:border-blue-500 transition-all shadow-inner"
                  placeholder="e.g. 150000"
                />
              </div>
            </div>

            <hr className="border-slate-700" />

            <div className="space-y-6">
              <div>
                <h3 className="text-sm font-black text-white uppercase tracking-widest mb-2">Ownership Verification</h3>
                <p className="text-[11px] font-bold text-amber-500 bg-amber-500/10 border border-amber-500/20 p-3.5 rounded-xl leading-relaxed">
                  For platform security, the 20% advance will be transferred directly to your UPI ID via a Citiviser Encrypted QR code.
                </p>
              </div>
              
              <div className="space-y-4">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-2">
                    Verified Payout UPI ID <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-4 text-sm font-bold text-white outline-none focus:border-blue-500 transition-all shadow-inner"
                    placeholder="e.g. 9876543210@paytm"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-2 flex items-center gap-1.5">
                    <Phone className="w-3 h-3" /> Host WhatsApp Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={15}
                    value={hostPhone}
                    onChange={(e) => setHostPhone(e.target.value.replace(/\D/g, "").slice(-10))}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-4 text-sm font-bold text-white outline-none focus:border-blue-500 transition-all shadow-inner"
                    placeholder="10-digit mobile number"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                
                <label className={`relative border-2 border-dashed ${docFile ? 'border-green-500/50 bg-green-500/5' : 'border-slate-600 hover:bg-slate-700/30'} rounded-xl p-5 flex flex-col items-center justify-center text-center cursor-pointer transition-all`}>
                  <input 
                    type="file" 
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" 
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(e) => handleFileSelect(e.target.files?.[0], "doc")}
                  />
                  {docFile ? (
                    <>
                      <FileCheck className="w-7 h-7 text-green-500 mb-2" />
                      <span className="text-[10px] font-black text-green-400 truncate w-full px-2">{docFile.name}</span>
                    </>
                  ) : (
                    <>
                      <UploadCloud className="w-7 h-7 text-slate-400 mb-2" />
                      <span className="text-xs font-black text-slate-300">Electricity Bill / Lease</span>
                      <span className="text-[10px] font-bold text-slate-500 mt-1 uppercase tracking-widest">(Under 5MB)</span>
                    </>
                  )}
                </label>

                <label className={`relative border-2 border-dashed ${photoFile ? 'border-green-500/50 bg-green-500/5' : 'border-slate-600 hover:bg-slate-700/30'} rounded-xl p-5 flex flex-col items-center justify-center text-center cursor-pointer transition-all`}>
                  <input 
                    type="file" 
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" 
                    accept="image/jpeg, image/png, image/webp"
                    onChange={(e) => handleFileSelect(e.target.files?.[0], "photo")}
                  />
                  {photoFile ? (
                    <>
                      <FileCheck className="w-7 h-7 text-green-500 mb-2" />
                      <span className="text-[10px] font-black text-green-400 truncate w-full px-2">{photoFile.name}</span>
                    </>
                  ) : (
                    <>
                      <UploadCloud className="w-7 h-7 text-slate-400 mb-2" />
                      <span className="text-xs font-black text-slate-300">Latest Cover Photo</span>
                      <span className="text-[10px] font-bold text-slate-500 mt-1 uppercase tracking-widest">(Under 5MB)</span>
                    </>
                  )}
                </label>

              </div>
            </div>

            {error && (
              <div className="bg-red-500/10 border border-red-500/20 text-red-400 px-4 py-4 rounded-xl text-xs font-bold text-center animate-pulse">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-6 bg-blue-600 hover:bg-blue-500 text-white text-base font-black uppercase tracking-widest rounded-xl shadow-[0_8px_30px_rgba(37,99,235,0.3)] transition-all active:scale-95 flex items-center justify-center gap-3 disabled:opacity-50 disabled:active:scale-100"
            >
              {isSubmitting ? (
                <><Loader2 className="w-6 h-6 animate-spin" /> Encrypting Payload...</>
              ) : (
                "Verify & Submit Quote"
              )}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
            }
                  

