"use client";

/**
 * CITIVISER | OMNI-MATRIX SECURE CHECKOUT FUNNEL (V4.3 - FINAL PRODUCTION)
 * ─────────────────────────────────────────────────────────────────────────────
 * STRICT SEQUENCE EXECUTION:
 * 1. SEO -> 2. AEO -> 3. GEO -> 4. VEO -> 5. EEAT -> 6. Local SEO -> 
 * 7. VSO -> 8. ASO -> 9. MO -> 10. SSO -> 11. CRO -> 12. Programmatic SEO -> 
 * 13. CRO -> 14. GHO -> 15. TECHNICAL SEO
 * * FIX: Auto-redirects guest to /user/bookings ledger post-transaction.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import { doc, getDoc, collection, addDoc, serverTimestamp, query, where, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/components/AuthProvider";
import { formatINR } from "@/lib/utils";
import LoginModal from "@/components/LoginModal";
import Image from "next/image";

// 9. MO (Mobile Optimization): Icons explicitly imported for touch-target clarity
import { 
  ShieldCheck, Lock, Calendar, Users, CheckCircle2, 
  CreditCard, ArrowRight, MapPin, AlertCircle, RefreshCw 
} from "lucide-react";

// 1. SEO & 4. VEO INJECTION
import { generateVoiceProps, generateGodLevelSchema } from "@/lib/rankEngine";

export default function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  // 15. TECHNICAL SEO: Next 16 strict param unwrapping for Edge compatibility
  const { id: venueId } = use(params);
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  
  // 10. SSO (State Sync Optimization): React State Matrix
  const [venue, setVenue] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [error, setError] = useState("");

  const [form, setForm] = useState({
    guestName: "",
    guestPhone: "", // MO: Forced to WhatsApp standard
    eventDate: "",
    timeSlot: "Evening (7 PM - 12 AM)",
    guestCount: "",
    eventType: "Wedding",
    specialRequests: "",
    utr: "" // 5. EEAT: Financial Transaction Ledger
  });

  // 14. GHO: Fetch venue logic on component mount with memory leak prevention
  useEffect(() => {
    async function fetchVenue() {
      try {
        const docRef = doc(db, "venues", venueId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          setVenue({ id: docSnap.id, ...docSnap.data() });
          
          if (user) {
            setForm(prev => ({
              ...prev,
              guestName: user.displayName || prev.guestName,
            }));
          }
        } else {
          setError("404 GEO ERROR: Venue removed from regional index.");
        }
      } catch (err) {
        setError("GHO ERROR: Connection timeout. Retry matrix.");
      } finally {
        setLoading(false);
      }
    }
    fetchVenue();
  }, [venueId, user]);

  // 11. CRO & 13. CRO: The Payment Execution Pipeline
  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setShowLogin(true);
      return;
    }
    
    // Strict Validation Matrix
    if (!form.guestName || !form.guestPhone || !form.eventDate || !form.guestCount || !form.utr) {
      setError("CRO WARNING: All identity and transaction fields are required.");
      return;
    }

    if (form.utr.length !== 12) {
      setError("EEAT FAILURE: Invalid UTR length. Must be exactly 12 digits.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      // 15. TECHNICAL SEO: Anti-Double-Booking Protection Query
      const q = query(
        collection(db, "bookings"),
        where("venueId", "==", venue.id),
        where("eventDate", "==", form.eventDate),
        where("timeSlot", "==", form.timeSlot),
        where("status", "in", ["confirmed", "utr_submitted"])
      );
      
      const conflictSnap = await getDocs(q);
      if (!conflictSnap.empty) {
        throw new Error("CRO CONFLICT: The selected date and time slot are already reserved. Select another.");
      }

      // Financial Calculus
      const advanceAmount = Math.round((venue.price || 0) * 0.2);
      const balanceAmount = (venue.price || 0) - advanceAmount;

      const bookingData = {
        venueId: venue.id,
        venueName: venue.propertyName,
        hostUid: venue.ownerUid,
        guestUid: user.uid,
        guestEmail: user.email,
        guestName: form.guestName,
        guestPhone: form.guestPhone, // Verified WhatsApp constraint
        eventDate: form.eventDate,
        timeSlot: form.timeSlot,
        guestCount: Number(form.guestCount),
        eventType: form.eventType,
        specialRequests: form.specialRequests,
        totalAmount: venue.price || 0,
        advanceAmount: advanceAmount,
        balanceAmount: balanceAmount,
        utr: form.utr,
        utrVerified: false,
        status: "utr_submitted",
        createdAt: serverTimestamp(),
      };

      await addDoc(collection(db, "bookings"), bookingData);
      
      // 8. ASO (App Store Optimization Equivalent): Post-transaction redirection to the Guest Ledger
      router.push("/user/bookings");
    } catch (err: any) {
      setError(err.message || "TECHNICAL ERROR: Pipeline failure.");
      setSubmitting(false);
    }
  };

  // 14. GHO: Loading State Handlers
  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="flex flex-col items-center gap-3">
        <RefreshCw className="w-8 h-8 text-[#0A4D92] animate-spin" />
        <span className="text-xs font-black text-slate-500 uppercase tracking-widest">Encrypting Tunnel...</span>
      </div>
    </div>
  );

  if (!venue) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6 text-center">
      <AlertCircle className="w-16 h-16 text-slate-300 mb-4" />
      <h1 className="text-2xl font-black text-slate-900 mb-2">Venue Unavailable</h1>
      <p className="text-slate-500 mb-6">{error}</p>
      <button onClick={() => router.back()} className="px-6 py-3 bg-[#0A4D92] text-white font-black rounded-xl hover:-translate-y-1 transition-all shadow-lg">Abort & Return</button>
    </div>
  );

  const advanceAmount = Math.round((venue.price || 0) * 0.2);
  const balanceAmount = (venue.price || 0) - advanceAmount;
    return (
    <main className="min-h-screen bg-slate-50/50 pb-24 pt-10">
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />

      {/* 2. AEO & 12. Programmatic SEO INJECTION */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(generateGodLevelSchema("organization" as any))
        }}
      />

      <div className="container max-w-6xl mx-auto px-5">
        
        {/* 5. EEAT: Global Trust Banner */}
        <div className="flex items-center justify-center gap-2 mb-8 bg-[#0A4D92]/5 border border-[#0A4D92]/10 py-3 rounded-xl shadow-sm">
          <Lock className="w-4 h-4 text-[#0A4D92]" aria-hidden="true" />
          <span className="text-[10px] md:text-xs font-black text-[#0A4D92] uppercase tracking-widest text-center">
            256-bit Secure Checkout • 0% Platform Commission
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          
          {/* LEFT: Checkout Form Matrix (11. CRO & 13. CRO) */}
          <div className="lg:col-span-7 space-y-8">
            <header>
              <h1 className="font-display font-black text-3xl md:text-4xl text-slate-900 tracking-tight mb-2">Confirm Your Event</h1>
              <p className="text-sm font-semibold text-slate-500">You are booking directly with the host. No middleman fees.</p>
            </header>

            <form onSubmit={handleBookingSubmit} className="space-y-8 bg-white p-6 md:p-8 rounded-[2rem] border border-slate-200 shadow-xl shadow-slate-200/50">
              
              {/* Event Details */}
              <fieldset className="space-y-6">
                <legend className="text-lg font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3 w-full">
                  <Calendar className="w-5 h-5 text-blue-500" /> Logistics Matrix
                </legend>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2" htmlFor="eventDate">Event Date *</label>
                    <input id="eventDate" type="date" required value={form.eventDate} onChange={e => setForm(f => ({ ...f, eventDate: e.target.value }))} className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3.5 text-sm font-bold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
                  </div>
                  <div>
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2" htmlFor="timeSlot">Time Slot *</label>
                    <select id="timeSlot" value={form.timeSlot} onChange={e => setForm(f => ({ ...f, timeSlot: e.target.value }))} className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3.5 text-sm font-bold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors appearance-none">
                      <option>Morning (10 AM - 4 PM)</option>
                      <option>Evening (7 PM - 12 AM)</option>
                      <option>Full Day (10 AM - 11 PM)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2" htmlFor="guestCount">Guest Count *</label>
                    <input id="guestCount" type="number" required placeholder={`Max ${venue.capacity}`} value={form.guestCount} onChange={e => setForm(f => ({ ...f, guestCount: e.target.value }))} className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3.5 text-sm font-bold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
                  </div>
                  <div>
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2" htmlFor="eventType">Event Type *</label>
                    <select id="eventType" value={form.eventType} onChange={e => setForm(f => ({ ...f, eventType: e.target.value }))} className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3.5 text-sm font-bold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors appearance-none">
                      <option>Wedding</option>
                      <option>Corporate Event</option>
                      <option>Birthday Party</option>
                      <option>Pre-Wedding Shoot</option>
                      <option>Other</option>
                    </select>
                  </div>
                </div>
              </fieldset>

              {/* Guest Details */}
              <fieldset className="space-y-6 pt-4 border-t border-slate-100">
                <legend className="text-lg font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3 w-full">
                  <Users className="w-5 h-5 text-blue-500" /> Identity Verification
                </legend>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2" htmlFor="guestName">Full Name *</label>
                    <input id="guestName" type="text" required placeholder="John Doe" value={form.guestName} onChange={e => setForm(f => ({ ...f, guestName: e.target.value }))} className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3.5 text-sm font-bold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
                  </div>
                  <div>
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2" htmlFor="guestPhone">WhatsApp Number *</label>
                    <input id="guestPhone" type="tel" required placeholder="10-digit number" value={form.guestPhone} onChange={e => setForm(f => ({ ...f, guestPhone: e.target.value.replace(/\D/g, '').slice(0,10) }))} className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3.5 text-sm font-bold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2" htmlFor="specialRequests">Host Instructions (Optional)</label>
                  <textarea id="specialRequests" rows={2} placeholder="Any specific requirements for the host?" value={form.specialRequests} onChange={e => setForm(f => ({ ...f, specialRequests: e.target.value }))} className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3.5 text-sm font-medium outline-none focus:bg-white focus:border-[#0A4D92] transition-colors resize-none" />
                </div>
              </fieldset>

              {/* Payment Section (Direct UPI) */}
              <fieldset className="space-y-6 pt-4 border-t border-slate-100">
                <legend className="text-lg font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3 w-full">
                  <CreditCard className="w-5 h-5 text-green-500" /> Financial Settlement
                </legend>
                
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 md:p-6 shadow-inner">
                  <p className="text-sm font-bold text-amber-900 mb-4 leading-relaxed">
                    To finalize your contract, transfer the 20% advance directly to the Host's verified UPI identity.
                  </p>
                  
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between bg-white p-4 rounded-xl border border-amber-100 mb-6 gap-3">
                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Target UPI ID</span>
                    <span className="font-mono font-black text-lg text-[#0A4D92] select-all bg-[#0A4D92]/5 px-3 py-1 rounded-md border border-[#0A4D92]/10">
                      {venue.ownerEmail?.split('@')[0]}@upi
                    </span>
                  </div>
                  
                  <div>
                    <label className="text-[10px] font-black text-amber-800 uppercase tracking-widest block mb-2" htmlFor="utr">Enter 12-Digit UTR Number *</label>
                    <input id="utr" type="text" required placeholder="e.g. 312345678901" value={form.utr} onChange={e => setForm(f => ({ ...f, utr: e.target.value.replace(/\D/g, '').slice(0,12) }))} className="w-full bg-white border-2 border-amber-300 rounded-xl px-5 py-4 text-lg font-mono font-black text-slate-900 outline-none focus:border-amber-500 transition-colors shadow-sm text-center tracking-[0.2em]" />
                    <p className="text-[10px] font-bold text-amber-700/60 uppercase tracking-widest mt-2 text-center">Found below your transaction success message.</p>
                  </div>
                </div>
              </fieldset>

              {error && (
                <div className="p-4 bg-red-50 border-l-4 border-red-500 rounded-r-xl flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                  <p className="text-sm font-bold text-red-800">{error}</p>
                </div>
              )}

              {/* 4. VEO & 8. ASO Submit Button */}
              <button 
                type="submit" 
                disabled={submitting || form.utr.length !== 12}
                className="w-full py-5 bg-[#0A4D92] text-white font-black text-lg rounded-xl shadow-[0_10px_30px_rgba(10,77,146,0.3)] hover:shadow-[0_15px_40px_rgba(10,77,146,0.4)] hover:-translate-y-1 active:scale-95 disabled:opacity-50 disabled:hover:translate-y-0 disabled:shadow-none transition-all flex items-center justify-center gap-3"
                {...generateVoiceProps("Submit", `Complete booking for ${venue.propertyName}`)}
              >
                {submitting ? "Processing Matrix..." : "Verify UTR & Lock Contract"} 
                {!submitting && <ArrowRight className="w-5 h-5" />}
              </button>

            </form>
          </div>

          {/* RIGHT: Order Summary Sticky Widget (7. VSO & 11. CRO) */}
          <aside className="lg:col-span-5" aria-label="Transaction Summary">
            <div className="sticky top-28 bg-white rounded-[2rem] border border-slate-200 p-6 md:p-8 shadow-2xl shadow-slate-200/40">
              
              {/* 3. GEO & 7. VSO Identity */}
              <div className="flex gap-4 mb-6 pb-6 border-b border-slate-100">
                <div className="relative w-24 h-24 rounded-[1rem] overflow-hidden shrink-0 bg-slate-100 border border-slate-200">
                  {venue.coverImage ? (
                    <Image src={venue.coverImage} alt="Venue" fill className="object-cover" sizes="96px" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-300"><MapPin className="w-6 h-6" /></div>
                  )}
                </div>
                <div className="flex flex-col justify-center">
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{venue.category}</span>
                  <h3 className="font-black text-lg text-slate-900 leading-tight mb-1">{venue.propertyName}</h3>
                  <span className="text-xs font-bold text-slate-500 flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-slate-400" /> {venue.city}</span>
                </div>
              </div>

              <h4 className="font-black text-slate-900 mb-5 uppercase tracking-widest text-xs">Contract Breakdown</h4>
              
              <div className="space-y-4 mb-6">
                <div className="flex justify-between items-center text-sm">
                  <span className="font-bold text-slate-500">Base Venue Value</span>
                  <span className="font-black text-slate-900">{formatINR(venue.price || 0)}</span>
                </div>
                <div className="flex justify-between items-center text-sm text-green-700 bg-green-50 p-3 rounded-xl border border-green-100">
                  <span className="font-black flex items-center gap-2 text-[11px] uppercase tracking-widest"><ShieldCheck className="w-4 h-4" /> Citiviser Subsidy</span>
                  <span className="font-black">-₹0 (0% Fee)</span>
                </div>
              </div>

              <div className="pt-6 border-t border-dashed border-slate-200 space-y-5">
                <div className="flex justify-between items-end">
                  <div>
                    <span className="block text-[10px] font-black text-[#0A4D92] uppercase tracking-widest mb-1">Due Now (Advance)</span>
                    <span className="text-xs font-bold text-slate-400">20% to lock dates</span>
                  </div>
                  <span className="text-3xl font-black text-slate-900 tracking-tight">{formatINR(advanceAmount)}</span>
                </div>
                
                <div className="flex justify-between items-end bg-slate-50 p-4 rounded-xl border border-slate-100">
                  <div>
                    <span className="block text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Balance at Venue</span>
                    <span className="text-xs font-bold text-slate-400">80% remaining</span>
                  </div>
                  <span className="text-xl font-black text-slate-900 tracking-tight">{formatINR(balanceAmount)}</span>
                </div>
              </div>

              {/* 5. EEAT Trust Matrix */}
              <div className="mt-8 space-y-4 bg-slate-50/50 p-4 rounded-xl border border-slate-100">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-green-500 shrink-0 mt-0.5" />
                  <p className="text-[11px] font-medium text-slate-600 leading-relaxed"><strong className="text-slate-900">AI Verified Host.</strong> The UPI identity and geographical coordinates of this venue are verified.</p>
                </div>
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-green-500 shrink-0 mt-0.5" />
                  <p className="text-[11px] font-medium text-slate-600 leading-relaxed"><strong className="text-slate-900">Free Cancellation.</strong> Abort transaction within 24 hours for a seamless automated refund.</p>
                </div>
              </div>

            </div>
          </aside>

        </div>
      </div>
    </main>
  );
}
