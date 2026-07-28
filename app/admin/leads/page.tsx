"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { collection, query, orderBy, getDocs, doc, updateDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/components/AuthProvider";
import type { Lead } from "@/types";
import { Loader2, RefreshCw, Send, MapPin, Calendar, Users, ShieldAlert, CheckCircle, Lock } from "lucide-react";

// FIX (found during login-bug investigation): this hardcoded email array
// bypassed the multi-admin custom-claims system entirely (see lib/auth.ts,
// app/actions/admin.ts, /admin/team) -- a newly-promoted admin, correctly
// authorized everywhere else, would find themselves inexplicably locked out
// of this one page specifically. useAuth()'s isAdmin already correctly
// checks both the bootstrap email AND real custom claims (fixed earlier
// this session -- see components/AuthProvider.tsx). Use that instead.

export default function AdminLeadsDashboard() {
  const { user, loading: authLoading, isAdmin } = useAuth();
  const router = useRouter();

  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [vendorPhones, setVendorPhones] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);
    // ── 1. SECURITY & AUTHORIZATION LOOP ─────────────────────────────────────
  useEffect(() => {
    if (authLoading) return;

    // A. Check via the central isAdmin (bootstrap email OR real custom claim)
    if (!user || !isAdmin) {
      setIsAuthorized(false);
      setLoading(false);
      
      // B. Silent redirect: Kick unauthorized users back to the homepage silently
      router.replace("/");
      return;
    }

    // C. User is strictly verified as the Admin
    setIsAuthorized(true);
  }, [user, isAdmin, authLoading, router]);

  // ── 2. PROTECTED FETCH PIPELINE ──────────────────────────────────────────
  const fetchLeads = async () => {
    if (!isAuthorized) return; // Failsafe data starvation

    setLoading(true);
    try {
      const q = query(collection(db, "leads"), orderBy("createdAt", "desc"));
      const querySnapshot = await getDocs(q);
      const fetchedLeads = querySnapshot.docs.map((doc: any) => ({ id: doc.id, ...doc.data() } as Lead));
      setLeads(fetchedLeads);
    } catch (error: any) {
      console.error("Secure fetch failed", error);
    } finally {
      setLoading(false);
    }
  };

  // Trigger fetch only AFTER authorization is confirmed
  useEffect(() => {
    if (isAuthorized) {
      fetchLeads();
    }
  }, [isAuthorized]);

  const handlePhoneChange = (leadId: string, phone: string) => {
    setVendorPhones(prev => ({ ...prev, [leadId]: phone.replace(/\D/g, "") }));
  };
    // ── 3. THE 1-CLICK FOMO ACQUISITION ENGINE ───────────────────────────────
  const triggerWhatsAppPitch = async (lead: Lead) => {
    const phone = vendorPhones[lead.id];
    if (!phone || phone.length < 10) {
      alert("Please enter a valid 10-digit vendor WhatsApp number.");
      return;
    }

    setProcessingId(lead.id);

    try {
      await updateDoc(doc(db, "leads", lead.id), {
        status: "pinged",
        updatedAt: serverTimestamp(),
      });

      setLeads(prev => prev.map(l => l.id === lead.id ? { ...l, status: "pinged" } : l));

      const magicLink = `${window.location.origin}/host/quote/${lead.id}`;
      const message = 
`Hi, a guest is requesting booking details for your venue (${lead.venueName}) for ${lead.eventDate} for ${lead.guestCount} guests.

We are holding this request for a short time. 

You can view the exact requirements and submit your price quote directly here:
${magicLink}

– Citiviser Venue Management`;

      const whatsappUrl = `https://wa.me/91${phone}?text=${encodeURIComponent(message)}`;
      window.open(whatsappUrl, "_blank");

    } catch (error: any) {
      console.error("Failed to ping vendor:", error);
      alert("Database sync failed. Please check your connection.");
    } finally {
      setProcessingId(null);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "new": return <span className="px-3 py-1 bg-red-100 text-red-700 text-[10px] font-black uppercase tracking-widest rounded-full animate-pulse">Action Required</span>;
      case "pinged": return <span className="px-3 py-1 bg-amber-100 text-amber-700 text-[10px] font-black uppercase tracking-widest rounded-full">Awaiting Quote</span>;
      case "quoted": return <span className="px-3 py-1 bg-blue-100 text-blue-700 text-[10px] font-black uppercase tracking-widest rounded-full">Quote Sent</span>;
      case "pending_utr":
      case "accepted":
      case "confirmed": return <span className="px-3 py-1 bg-green-100 text-green-700 text-[10px] font-black uppercase tracking-widest rounded-full flex items-center gap-1"><CheckCircle className="w-3 h-3" /> Locked</span>;
      default: return <span className="px-3 py-1 bg-slate-100 text-slate-700 text-[10px] font-black uppercase tracking-widest rounded-full">{status}</span>;
    }
  };
    // ── 4. RENDER LOGIC ──────────────────────────────────────────────────────
  
  // Show nothing while verifying identity to prevent flickering data
  if (authLoading || (!isAuthorized && loading)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900">
        <Loader2 className="w-10 h-10 text-slate-600 animate-spin" />
      </div>
    );
  }

  // Double failsafe: If verification finished and they still aren't authorized
  if (!isAuthorized) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 text-slate-500 font-sans">
        <Lock className="w-12 h-12 mb-4 opacity-50" />
        <p className="text-sm font-bold uppercase tracking-widest">Restricted Sector</p>
      </div>
    );
  }

  return (
    <main className="min-h-screen bg-slate-900 py-8 px-4 font-sans text-slate-100">
      <div className="max-w-3xl mx-auto">
        
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
              <ShieldAlert className="w-6 h-6 text-blue-500" /> Lead Triage
            </h1>
            <p className="text-xs text-slate-400 mt-1 font-bold uppercase tracking-widest">God-Mode Operational Control</p>
          </div>
          <button 
            onClick={fetchLeads}
            disabled={loading}
            className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest transition-all active:scale-95 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Sync
          </button>
        </div>

        <div className="space-y-4">
          {leads.length === 0 && !loading ? (
            <div className="text-center py-12 bg-slate-800 rounded-2xl border border-slate-700">
              <p className="text-slate-400 font-bold">No active leads in the pipeline.</p>
            </div>
          ) : (
            leads.map((lead) => (
              <div key={lead.id} className="bg-slate-800 rounded-2xl border border-slate-700 p-5 shadow-xl relative overflow-hidden">
                
                {lead.status === "new" && <div className="absolute top-0 left-0 w-1 h-full bg-red-500" />}

                <div className="flex justify-between items-start mb-4">
                  <div className="min-w-0 pr-4">
                    <h2 className="text-lg font-black text-white truncate">{lead.venueName}</h2>
                    <p className="text-xs text-slate-400 font-medium mt-1">Lead ID: <span className="font-mono text-slate-300">{lead.id.split('_')[2]?.toUpperCase()}</span></p>
                  </div>
                  <div className="flex-shrink-0">{getStatusBadge(lead.status)}</div>
                </div>

                <div className="grid grid-cols-2 gap-3 mb-5 bg-slate-900 rounded-xl p-3 border border-slate-700/50">
                  <div className="space-y-1">
                    <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest flex items-center gap-1"><Calendar className="w-3 h-3" /> Event Date</p>
                    <p className="text-sm font-bold text-slate-200">{lead.eventDate}</p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest flex items-center gap-1"><Users className="w-3 h-3" /> Guests</p>
                    <p className="text-sm font-bold text-slate-200">{lead.guestCount}</p>
                  </div>
                  <div className="col-span-2 space-y-1 pt-2 border-t border-slate-700/50">
                    <p className="text-[10px] text-slate-500 font-black uppercase tracking-widest flex items-center gap-1"><MapPin className="w-3 h-3" /> Parameters</p>
                    <p className="text-xs font-bold text-slate-300 flex gap-2">
                      {lead.djRequired && <span className="bg-slate-700 px-2 py-0.5 rounded">DJ Required</span>}
                      {lead.alcoholServed && <span className="bg-slate-700 px-2 py-0.5 rounded">Alcohol</span>}
                      {lead.outsideCatering && <span className="bg-slate-700 px-2 py-0.5 rounded">Outside Food</span>}
                    </p>
                  </div>
                </div>

                {lead.status === "new" && (
                  <div className="pt-4 border-t border-slate-700">
                    <label className="text-[10px] text-slate-400 font-black uppercase tracking-widest block mb-2">
                      Vendor WhatsApp Target
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="tel"
                        placeholder="10-Digit Mobile"
                        value={vendorPhones[lead.id] || ""}
                        onChange={(e) => handlePhoneChange(lead.id, e.target.value)}
                        className="flex-1 bg-slate-900 border border-slate-600 rounded-xl px-4 text-sm font-bold text-white placeholder-slate-500 outline-none focus:border-blue-500 transition-all"
                      />
                      <button
                        onClick={() => triggerWhatsAppPitch(lead)}
                        disabled={processingId === lead.id}
                        className="bg-green-600 hover:bg-green-500 text-white px-5 rounded-xl font-black shadow-lg shadow-green-900/20 transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center"
                      >
                        {processingId === lead.id ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>
                )}
                
              </div>
            ))
          )}
        </div>
      </div>
    </main>
  );
}
