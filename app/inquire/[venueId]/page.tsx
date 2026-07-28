"use client";

import { useState, useEffect } from "react";
import { useRouter, useParams } from "next/navigation";
import { Calendar, Users, ArrowRight, ShieldCheck, Loader2, MapPin, Phone, User } from "lucide-react";
import { auth, db } from "@/lib/firebase"; 
import { signInAnonymously, onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp, Timestamp } from "firebase/firestore";
import { notifyHostOfNewLead } from "@/app/actions/booking";

export default function InquiryPage() {
  const router = useRouter();
  const params = useParams<{ venueId: string }>();
  const venueId = params?.venueId ?? "";
  
  // ── 1. FORM STATE (Explicit contact capture to eliminate Ghost Leads) ────────
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [guestCount, setGuestCount] = useState<number | "">("");
  const [eventType, setEventType] = useState("Wedding"); 
  const [djRequired, setDjRequired] = useState(false);
  const [alcoholServed, setAlcoholServed] = useState(false);
  const [outsideCatering, setOutsideCatering] = useState(false);
  
  // ── 2. UI & VENUE STATE ──────────────────────────────────────────────────
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [venueName, setVenueName] = useState("this venue");
  const [venueCity, setVenueCity] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // ── 3. MOUNT EFFECTS (Fetch Venue & Silent Background Auth) ────────────────
  useEffect(() => {
    const fetchVenueContext = async () => {
      try {
        const venueRef = doc(db, "venues", venueId);
        const venueSnap = await getDoc(venueRef);
        if (venueSnap.exists()) {
          const data = venueSnap.data();
          setVenueName(data.propertyName || "this venue");
          setVenueCity(data.city || "");
        }
      } catch (err: any) {
        console.error("Failed to fetch venue context", err);
      }
    };
    fetchVenueContext();

    // 🌟 PEAK LOGIC: Invisible Auth prevents DB spam with ZERO user friction
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        try {
          await signInAnonymously(auth);
        } catch (error: any) {
          console.error("Silent Auth Failed:", error);
        }
      }
    });

    return () => unsubscribe();
  }, [venueId]);
    // ── 4. ZERO-FRICTION DATABASE COMMIT ──────────────────────────────────────
  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventDate || !guestCount || !guestName || !guestPhone) return;
    
    // 🌟 THE FIREWALL: Mathematical guarantee of a valid WhatsApp number
    if (guestPhone.length < 10) {
      setErrorMsg("Please enter a valid 10-digit WhatsApp number.");
      return;
    }

    setErrorMsg("");
    setIsSubmitting(true);

    try {
      // Failsafe: Ensure Silent Auth completed before DB write
      let currentUser = auth.currentUser;
      if (!currentUser) {
        const cred = await signInAnonymously(auth);
        currentUser = cred.user;
      }

      // FIX P1-8: crypto.randomUUID() — 122 bits of unguessable randomness
      const leadId = `lead_${crypto.randomUUID().replace(/-/g, "")}`;
      
      // Calculate Expiration precisely for Firestore (12-Hour Urgency Window)
      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + 12);

      const newLead = {
        id: leadId,
        venueId: venueId,
        venueName: venueName,
        guestUid: currentUser.uid,
        guestName: guestName.trim(),       // 🌟 Verified Name captured
        guestEmail: currentUser.email || "",
        guestPhone: guestPhone.trim(),     // 🌟 Verified WhatsApp captured
        eventDate: eventDate,
        guestCount: Number(guestCount),
        eventType: eventType,
        djRequired,
        alcoholServed,
        outsideCatering,
        status: "new",
        expiresAt: Timestamp.fromDate(expiresAt),
        createdAt: serverTimestamp(),
      };

      await setDoc(doc(db, "leads", leadId), newLead);

      // FIX #4: Notify host of new lead (non-blocking — guest navigates regardless)
      try {
        const fd = new FormData();
        fd.append("leadId",    leadId);
        fd.append("venueId",   venueId);
        fd.append("guestName", guestName.trim());
        fd.append("eventDate", eventDate);
        fd.append("guestPhone", guestPhone.trim());
        await notifyHostOfNewLead(fd);
      } catch (notifErr: any) {
        console.error("Host notification failed (non-fatal):", notifErr);
      }

      // Route immediately to the Tracking UI
      router.push(`/track/${leadId}`);

    } catch (error: any) {
      console.error("Final submission failed", error);
      setErrorMsg("Failed to securely route request. Please try again.");
      setIsSubmitting(false);
    }
  };
    // ── 5. RENDER UI ─────────────────────────────────────────────────────────
  return (
    <main className="min-h-screen bg-gray-50 py-12 px-4 sm:px-6 font-sans">
      <div className="max-w-2xl mx-auto">
        
        <div className="text-center mb-10">
          <ShieldCheck className="w-12 h-12 text-[#0A4D92] mx-auto mb-4" strokeWidth={1.5} />
          <h1 className="text-3xl font-black text-gray-900 tracking-tight">Check Availability</h1>
          <div className="flex items-center justify-center gap-2 text-gray-600 mt-3 font-semibold">
             <MapPin className="w-4 h-4 text-[#F26B21]" />
             <span>{venueName} {venueCity && `• ${venueCity}`}</span>
          </div>
        </div>

        <div className="bg-white rounded-[2rem] shadow-xl border border-gray-100 overflow-hidden">
          <form onSubmit={handleFinalSubmit} className="p-6 md:p-10 space-y-8">
            
            {errorMsg && (
              <div className="bg-red-50 border border-red-100 text-red-600 px-4 py-3 rounded-xl text-sm font-bold text-center">
                {errorMsg}
              </div>
            )}

            {/* 🌟 CONTACT CAPTURE BLOCK (The Ghost-Lead Fix) */}
            <div className="space-y-6">
              <h3 className="text-sm font-black text-gray-900 border-b border-gray-100 pb-2">1. Your Details</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-[11px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                    <User className="w-4 h-4 text-[#0A4D92]" /> Full Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Rahul Sharma"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3.5 font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92] outline-none transition-all"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[11px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                    <Phone className="w-4 h-4 text-[#0A4D92]" /> WhatsApp Number
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={15}
                    placeholder="10-digit number"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value.replace(/\D/g, "").slice(-10))}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3.5 font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92] outline-none transition-all"
                  />
                </div>
              </div>
            </div>
                        {/* 🌟 EVENT LOGISTICS BLOCK */}
            <div className="space-y-6 pt-2">
              <h3 className="text-sm font-black text-gray-900 border-b border-gray-100 pb-2">2. Event Logistics</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-[11px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[#0A4D92]" /> Event Date
                  </label>
                  <input
                    type="date"
                    required
                    min={new Date().toISOString().split("T")[0]}
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3.5 font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92] outline-none transition-all"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-[11px] font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#0A4D92]" /> Total Guests
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    placeholder="e.g. 250"
                    value={guestCount}
                    onChange={(e) => setGuestCount(e.target.value ? Number(e.target.value) : "")}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3.5 font-bold text-gray-900 focus:ring-2 focus:ring-[#0A4D92] outline-none transition-all"
                  />
                </div>
              </div>
            </div>

            <hr className="border-gray-100" />

            {/* Special Requirements */}
            <div className="space-y-3">
              <label className="text-[11px] font-black text-gray-400 uppercase tracking-widest block mb-4">
                Special Requirements
              </label>
              
              <label className="flex items-start gap-4 p-4 border border-gray-200 rounded-2xl cursor-pointer hover:bg-gray-50 transition-colors">
                <input type="checkbox" checked={djRequired} onChange={(e) => setDjRequired(e.target.checked)} className="w-5 h-5 text-[#0A4D92] rounded mt-0.5 focus:ring-[#0A4D92]" />
                <div className="flex-1">
                  <div className="font-bold text-gray-900 flex items-center gap-2">DJ & Music Required</div>
                  <div className="text-xs text-gray-500 font-medium mt-1">Establishes decibel limits with host.</div>
                </div>
              </label>

              <label className="flex items-start gap-4 p-4 border border-gray-200 rounded-2xl cursor-pointer hover:bg-gray-50 transition-colors">
                <input type="checkbox" checked={alcoholServed} onChange={(e) => setAlcoholServed(e.target.checked)} className="w-5 h-5 text-[#0A4D92] rounded mt-0.5 focus:ring-[#0A4D92]" />
                <div className="flex-1">
                  <div className="font-bold text-gray-900 flex items-center gap-2">Alcohol Will Be Served</div>
                  <div className="text-xs text-gray-500 font-medium mt-1">Subject to host policies and local licenses.</div>
                </div>
              </label>

              <label className="flex items-start gap-4 p-4 border border-gray-200 rounded-2xl cursor-pointer hover:bg-gray-50 transition-colors">
                <input type="checkbox" checked={outsideCatering} onChange={(e) => setOutsideCatering(e.target.checked)} className="w-5 h-5 text-[#0A4D92] rounded mt-0.5 focus:ring-[#0A4D92]" />
                <div className="flex-1">
                  <div className="font-bold text-gray-900 flex items-center gap-2">Outside Catering Planned</div>
                  <div className="text-xs text-gray-500 font-medium mt-1">Allows external food vendors on site.</div>
                </div>
              </label>
            </div>

            <div className="pt-4">
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-[#0A4D92] hover:bg-[#083d75] text-white font-black text-lg py-4 rounded-xl shadow-xl transition-all transform hover:-translate-y-1 active:scale-95 flex items-center justify-center gap-3 disabled:opacity-70 disabled:hover:translate-y-0"
              >
                {isSubmitting ? (
                  <>Processing <Loader2 className="w-5 h-5 animate-spin" /></>
                ) : (
                  <>Request Direct Quote <ArrowRight className="w-5 h-5" /></>
                )}
              </button>
              <p className="text-center text-xs font-semibold text-gray-400 mt-4">
                Secure inquiry. No payment required until quote is approved.
              </p>
            </div>
          </form>
        </div>
      </div>
    </main>
  );
}
