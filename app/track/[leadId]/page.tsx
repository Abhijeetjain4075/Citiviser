"use client";

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/components/AuthProvider";
import type { Lead } from "@/types";
import { Loader2, ShieldCheck, Clock, CheckCircle2, ArrowRight, AlertTriangle, FileText, XCircle, Search } from "lucide-react";
import LoginModal from "@/components/LoginModal";
import { linkAnonLeadToRealUser } from "@/app/actions/booking";

export default function GuestTrackingPortal() {
  const params = useParams<{ leadId: string }>();
  const leadId = params?.leadId ?? "";
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [lead, setLead] = useState<Lead | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showLogin, setShowLogin] = useState(false);

  // ── 1. SECURITY & REAL-TIME SOCKET ───────────────────────────────────────
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setShowLogin(true);
      setLoading(false);
      return;
    }
    if (!leadId) {
      setError("Invalid tracking link.");
      setLoading(false);
      return;
    }

    let isSubscribed = true;

    // Real-time listener
    const unsubscribe = onSnapshot(doc(db, "leads", leadId), 
      async (docSnap) => {
        if (!isSubscribed) return;

        if (!docSnap.exists()) {
          setError("Inquiry not found. It may have expired.");
          setLoading(false);
          unsubscribe(); // 🚨 KILL SWITCH: Stop listening if deleted
          return;
        }

        const fetchedLead = { id: docSnap.id, ...docSnap.data() } as Lead;

        // FIX #5: Anonymous UID → Real UID migration
        // If the lead's stored guestUid differs from the logged-in user's UID,
        // it likely means the guest submitted the form anonymously and then
        // logged in with Google. We attempt to silently migrate the lead to
        // their real account. If migration fails (e.g. the lead genuinely
        // belongs to a different user) we show the Unauthorized error.
        if (fetchedLead.guestUid !== user.uid) {
          try {
            const fd = new FormData();
            fd.append("leadId",  leadId);
            fd.append("anonUid", fetchedLead.guestUid);
            fd.append("realUid", user.uid);
            if (user.phoneNumber) fd.append("phone", user.phoneNumber);
            const result = await linkAnonLeadToRealUser(fd);
            if (!result.success) {
              setError("Unauthorized. You do not have permission to view this tracking page.");
              setLoading(false);
              unsubscribe();
              return;
            }
            // Migration succeeded — the onSnapshot will re-fire with updated guestUid
            return;
          } catch {
            setError("Unauthorized. You do not have permission to view this tracking page.");
            setLoading(false);
            unsubscribe();
            return;
          }
        }

        setLead(fetchedLead);
        setLoading(false);
      },
      (err) => {
        console.error("Tracking subscription error:", err);
        setError("Secure connection to tracker failed.");
        setLoading(false);
      }
    );

    return () => {
      isSubscribed = false;
      unsubscribe(); 
    };
  }, [leadId, user?.uid, authLoading]); // 🌟 FIXED: Dependency locked to UID

  // ── 2. DYNAMIC TIMELINE ENGINE ───────────────────────────────────────────
  const getProgressLevel = (status: string) => {
    switch (status) {
      case "new": return 1;
      case "pinged": return 2;
      case "quoted": return 3;
      case "pending_utr": return 4;
      case "accepted": 
      case "confirmed": return 5;
      case "rejected": 
      case "expired": return -1; // 🌟 FIXED: The "Pivot" State
      default: return 0;
    }
  };

  if (loading && !error) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
    </div>
  );

  if (error) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-5 font-sans">
      <div className="bg-white p-8 rounded-3xl border border-red-200 shadow-xl shadow-red-900/5 text-center max-w-md w-full">
        <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4" />
        <h2 className="text-xl font-black text-slate-900 mb-2">Tracking Locked</h2>
        <p className="text-slate-500 text-sm font-medium mb-8 leading-relaxed">{error}</p>
        <button onClick={() => router.push("/")} className="w-full py-4 bg-slate-900 text-white font-black rounded-xl active:scale-95 transition-all shadow-lg hover:shadow-xl">
          Return Home
        </button>
      </div>
    </div>
  );

  const level = lead ? getProgressLevel(lead.status) : 0;

  // ── 3. RENDER UI ─────────────────────────────────────────────────────────
  return (
    <>
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />

      <main className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6 font-sans">
        <div className="max-w-2xl mx-auto space-y-6">

          <div className="text-center mb-8">
            <ShieldCheck className="w-12 h-12 text-blue-600 mx-auto mb-3" strokeWidth={1.5} />
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">Enterprise Request Tracker</h1>
            <p className="text-xs font-bold text-slate-400 mt-2 uppercase tracking-widest">
              Lead ID: {lead?.id.split('_')[2]?.toUpperCase()}
            </p>
          </div>

          {/* Request Context Card */}
          {lead && (
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm hover:shadow-md transition-all">
              <h2 className="text-xs font-black text-slate-400 mb-4 uppercase tracking-widest border-b border-slate-100 pb-3">Your Request Parameters</h2>
              <div className="grid grid-cols-2 gap-5 text-sm">
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Venue Target</p>
                  <p className="font-bold text-slate-900 truncate">{lead.venueName}</p>
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Event Date</p>
                  <p className="font-bold text-slate-900">{lead.eventDate}</p>
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Guests</p>
                  <p className="font-bold text-slate-900">{lead.guestCount}</p>
                </div>
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Current Status</p>
                  <p className={`font-black uppercase tracking-wider text-[11px] ${level === -1 ? 'text-red-600' : 'text-blue-600'}`}>
                    {lead.status.replace("_", " ")}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Dynamic Timeline */}
          {lead && (
            <div className="bg-white rounded-[2rem] border border-slate-200 p-6 sm:p-10 shadow-xl shadow-slate-200/50">
              
              {/* THE PIVOT STATE (Host Rejected or Expired) */}
              {level === -1 ? (
                <div className="text-center py-6">
                  <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-4">
                    <XCircle className="w-8 h-8 text-red-500" />
                  </div>
                  <h3 className="font-black text-xl text-slate-900 mb-2">Venue Unavailable</h3>
                  <p className="text-sm font-medium text-slate-600 leading-relaxed mb-6">
                    The host for this venue has indicated they are fully booked for your requested dates, or the request has expired.
                  </p>
                  <div className="bg-blue-50 border border-blue-100 rounded-2xl p-5 mb-6">
                    <p className="text-sm font-bold text-blue-900 mb-1">We have auto-routed alternatives.</p>
                    <p className="text-xs text-blue-700">Check your email. Our system has already sent you 3 verified venues with live availability matching your exact requirements.</p>
                  </div>
                  <button 
                    onClick={() => router.push("/venues")}
                    className="w-full py-4 bg-slate-900 hover:bg-black text-white text-sm font-black rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 active:scale-95"
                  >
                    <Search className="w-4 h-4" /> Browse Alternative Venues
                  </button>
                </div>
              ) : (
                <div className="space-y-10">
                  
                  {/* Step 1: Verification */}
                  <div className="flex gap-5">
                    <div className="flex flex-col items-center">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 shadow-inner ${level >= 1 ? 'bg-green-500 text-white shadow-green-600/50' : 'bg-slate-100 text-slate-400'}`}>
                        <CheckCircle2 className="w-5 h-5" />
                      </div>
                      <div className={`w-0.5 h-full my-2 ${level >= 2 ? 'bg-green-500' : 'bg-slate-100'}`} />
                    </div>
                    <div className="pb-4">
                      <h3 className={`font-black text-lg ${level >= 1 ? 'text-slate-900' : 'text-slate-400'}`}>Request Logged</h3>
                      <p className="text-sm font-medium text-slate-500 mt-1 leading-relaxed">Your parameters have been securely encrypted and logged in the system.</p>
                    </div>
                  </div>

                  {/* Step 2: Routing */}
                  <div className="flex gap-5">
                    <div className="flex flex-col items-center">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 shadow-inner ${level >= 2 ? 'bg-green-500 text-white shadow-green-600/50' : 'bg-blue-50 text-blue-600 shadow-blue-200'}`}>
                        {level >= 2 ? <CheckCircle2 className="w-5 h-5" /> : <Loader2 className="w-5 h-5 animate-spin" />}
                      </div>
                      <div className={`w-0.5 h-full my-2 ${level >= 3 ? 'bg-green-500' : 'bg-slate-100'}`} />
                    </div>
                    <div className="pb-4">
                      <h3 className={`font-black text-lg ${level >= 2 ? 'text-slate-900' : 'text-blue-700'}`}>Venue Negotiation</h3>
                      <p className="text-sm font-medium text-slate-500 mt-1 leading-relaxed">Our system is actively routing your request to venue management for a direct, lowest-price quote.</p>
                    </div>
                  </div>

                  {/* Step 3: Quote Ready (The Core Conversion Action) */}
                  <div className="flex gap-5">
                    <div className="flex flex-col items-center">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 shadow-inner ${level >= 3 ? 'bg-green-500 text-white shadow-green-600/50' : 'bg-slate-100 text-slate-300'}`}>
                        {level === 3 ? <AlertTriangle className="w-5 h-5 text-white" /> : <CheckCircle2 className="w-6 h-6" />}
                      </div>
                      <div className={`w-0.5 h-full my-2 ${level >= 4 ? 'bg-green-500' : 'bg-slate-100'}`} />
                    </div>
                    <div className="pb-4 w-full">
                      <h3 className={`font-black text-lg ${level >= 3 ? 'text-slate-900' : 'text-slate-400'}`}>Quote Formulated</h3>
                      {level === 3 ? (
                        <div className="mt-4 bg-blue-50 border border-blue-200 p-5 rounded-2xl w-full shadow-inner animate-fade-in">
                          <p className="text-sm font-bold text-blue-900 mb-2">The host has successfully formulated a verified quote for your exact dates.</p>
                          {/* 🌟 FIXED: Show the money upfront to build trust */}
                          <p className="text-3xl font-black text-blue-700 tracking-tight mb-4">
                            ₹{lead.hostQuoteAmount?.toLocaleString("en-IN")}
                          </p>
                          <button 
                            onClick={() => router.push(`/booking/${lead.venueId}?leadId=${lead.id}`)}
                            className="w-full py-4 bg-blue-600 hover:bg-blue-700 text-white text-base font-black rounded-xl shadow-lg hover:shadow-xl transition-all flex items-center justify-center gap-2 active:scale-95"
                          >
                            Review & Secure Booking <ArrowRight className="w-5 h-5" />
                          </button>
                        </div>
                      ) : (
                        <p className="text-sm font-medium text-slate-500 mt-1 leading-relaxed">Awaiting final pricing parameters from the host.</p>
                      )}
                    </div>
                  </div>

                  {/* Step 4: Escrow & UTR Check */}
                  <div className="flex gap-5">
                    <div className="flex flex-col items-center">
                      <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 shadow-inner ${level >= 4 ? 'bg-green-500 text-white shadow-green-600/50' : 'bg-slate-100 text-slate-300'}`}>
                        {level === 4 ? <Clock className="w-5 h-5 text-white" /> : <CheckCircle2 className="w-6 h-6" />}
                      </div>
                    </div>
                    <div>
                      <h3 className={`font-black text-lg ${level >= 4 ? 'text-slate-900' : 'text-slate-400'}`}>Payment Escrow</h3>
                      {level === 4 ? (
                        <p className="text-sm font-medium text-amber-600 mt-1 leading-relaxed">UTR submitted. Awaiting host confirmation of bank deposit to generate official Citiviser receipt.</p>
                      ) : level === 5 ? (
                        <div className="mt-3">
                          <p className="text-sm font-bold text-green-600 mb-4">Payment verified. Your slot is permanently locked.</p>
                          <button 
                            onClick={() => router.push(`/guest/bookings`)}
                            className="py-3 px-6 bg-slate-900 hover:bg-black text-white text-sm font-black rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 active:scale-95"
                          >
                            <FileText className="w-4 h-4" /> View Official Receipt
                          </button>
                        </div>
                      ) : (
                        <p className="text-sm font-medium text-slate-500 mt-1 leading-relaxed">Pending 20% advance transfer.</p>
                      )}
                    </div>
                  </div>

                </div>
              )}

            </div>
          )}

        </div>
      </main>
    </>
  );
          }

