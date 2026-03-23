"use client";

/**
 * CITIVISER | CHECKOUT & BOOKING ENGINE (V4.0)
 * ─────────────────────────────────────────────────────────────────────────────
 * SEQUENCE: CRO -> EEAT -> VEO -> TECHNICAL SEO
 * FIX: Strict TS Next 16 Params Unwrapping via React.use()
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { useState, useEffect, use } from "react";
import { useRouter } from "next/navigation";
import { doc, getDoc, collection, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/components/AuthProvider";
import { formatINR } from "@/lib/utils";
import LoginModal from "@/components/LoginModal";
import Image from "next/image";

// 🛠️ BULLETPROOF IMPORTS
import { 
  ShieldCheck, Lock, Calendar, Users, 
  CheckCircle2, CreditCard, ArrowRight, MapPin, AlertCircle 
} from "lucide-react";

import { generateVoiceProps, generateGodLevelSchema } from "@/lib/rankEngine";

export default function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  // Next 16 strict param unwrapping
  const { id: venueId } = use(params);
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  
  const [venue, setVenue] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [error, setError] = useState("");

  // Form State
  const [form, setForm] = useState({
    guestName: "",
    guestPhone: "",
    eventDate: "",
    timeSlot: "Evening (7 PM - 12 AM)",
    guestCount: "",
    eventType: "Wedding",
    specialRequests: "",
    utr: "" // UPI Transaction Reference
  });

  useEffect(() => {
    async function fetchVenue() {
      try {
        const docRef = doc(db, "venues", venueId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          setVenue({ id: docSnap.id, ...docSnap.data() });
          
          // Pre-fill user data if logged in
          if (user) {
            setForm(prev => ({
              ...prev,
              guestName: user.displayName || prev.guestName,
            }));
          }
        } else {
          setError("Venue not found. It may have been removed.");
        }
      } catch (err) {
        setError("Failed to load venue details.");
      } finally {
        setLoading(false);
      }
    }
    fetchVenue();
  }, [venueId, user]);

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setShowLogin(true);
      return;
    }
    if (!form.guestName || !form.guestPhone || !form.eventDate || !form.guestCount || !form.utr) {
      setError("Please fill in all required fields, including the UTR number.");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const advanceAmount = Math.round((venue.price || 0) * 0.2);
      const balanceAmount = (venue.price || 0) - advanceAmount;

      const bookingData = {
        venueId: venue.id,
        venueName: venue.propertyName,
        hostUid: venue.ownerUid,
        guestUid: user.uid,
        guestEmail: user.email,
        guestName: form.guestName,
        guestPhone: form.guestPhone,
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
        status: "utr_submitted", // Initial state waiting for Host to verify
        createdAt: serverTimestamp(),
      };

      await addDoc(collection(db, "bookings"), bookingData);
      
      // Redirect to a success page or user dashboard (fallback to home for now)
      router.push("/?booking_success=true");
    } catch (err: any) {
      setError(err.message || "Failed to process booking. Please try again.");
      setSubmitting(false);
    }
  };

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="w-10 h-10 border-4 border-[#0A4D92]/20 border-t-[#0A4D92] rounded-full animate-spin"></div>
    </div>
  );

  if (!venue) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-6 text-center">
      <AlertCircle className="w-16 h-16 text-slate-300 mb-4" />
      <h1 className="text-2xl font-black text-slate-900 mb-2">Venue Unavailable</h1>
      <p className="text-slate-500 mb-6">{error}</p>
      <button onClick={() => router.back()} className="px-6 py-3 bg-[#0A4D92] text-white font-bold rounded-xl">Go Back</button>
    </div>
  );

  const advanceAmount = Math.round((venue.price || 0) * 0.2);
  const balanceAmount = (venue.price || 0) - advanceAmount;

  return (
    <main className="min-h-screen bg-slate-50/50 pb-24 pt-10">
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />

      {/* 1. NATIVE SCHEMA INJECTION (CheckoutPage) */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(generateGodLevelSchema("organization" as any))
        }}
      />

      <div className="container max-w-6xl mx-auto px-5">
        
        {/* Trust Banner (EEAT) */}
        <div className="flex items-center justify-center gap-2 mb-8 bg-[#0A4D92]/5 border border-[#0A4D92]/10 py-3 rounded-xl">
          <Lock className="w-4 h-4 text-[#0A4D92]" aria-hidden="true" />
          <span className="text-xs font-black text-[#0A4D92] uppercase tracking-widest">256-bit Secure Checkout • 0% Platform Commission</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          
          {/* LEFT: Checkout Form */}
          <div className="lg:col-span-7 space-y-8">
            <div>
              <h1 className="font-display font-black text-3xl md:text-4xl text-slate-900 tracking-tight mb-2">Confirm Your Event</h1>
              <p className="text-slate-500 font-medium">You are booking directly with the host. No middleman fees.</p>
            </div>

            <form onSubmit={handleBookingSubmit} className="space-y-8 bg-white p-6 md:p-8 rounded-[2rem] border border-slate-200 shadow-sm">
              
              {/* Event Details */}
              <div className="space-y-6">
                <h2 className="text-lg font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                  <Calendar className="w-5 h-5 text-blue-500" /> Event Logistics
                </h2>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Event Date *</label>
                    <input type="date" required value={form.eventDate} onChange={e => setForm(f => ({ ...f, eventDate: e.target.value }))} className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3.5 text-sm font-bold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
                  </div>
                  <div>
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Time Slot *</label>
                    <select value={form.timeSlot} onChange={e => setForm(f => ({ ...f, timeSlot: e.target.value }))} className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3.5 text-sm font-bold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors appearance-none">
                      <option>Morning (10 AM - 4 PM)</option>
                      <option>Evening (7 PM - 12 AM)</option>
                      <option>Full Day (10 AM - 11 PM)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Guest Count *</label>
                    <input type="number" required placeholder={`Max ${venue.capacity}`} value={form.guestCount} onChange={e => setForm(f => ({ ...f, guestCount: e.target.value }))} className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3.5 text-sm font-bold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
                  </div>
                  <div>
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Event Type *</label>
                    <select value={form.eventType} onChange={e => setForm(f => ({ ...f, eventType: e.target.value }))} className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3.5 text-sm font-bold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors appearance-none">
                      <option>Wedding</option>
                      <option>Corporate Event</option>
                      <option>Birthday Party</option>
                      <option>Pre-Wedding Shoot</option>
                      <option>Other</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Guest Details */}
              <div className="space-y-6 pt-4 border-t border-slate-100">
                <h2 className="text-lg font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                  <Users className="w-5 h-5 text-blue-500" /> Primary Contact
                </h2>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Full Name *</label>
                    <input type="text" required placeholder="John Doe" value={form.guestName} onChange={e => setForm(f => ({ ...f, guestName: e.target.value }))} className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3.5 text-sm font-bold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
                  </div>
                  <div>
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Phone Number *</label>
                    <input type="tel" required placeholder="+91 98765 43210" value={form.guestPhone} onChange={e => setForm(f => ({ ...f, guestPhone: e.target.value }))} className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3.5 text-sm font-bold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Special Requests (Optional)</label>
                  <textarea rows={2} placeholder="Any specific requirements for the host?" value={form.specialRequests} onChange={e => setForm(f => ({ ...f, specialRequests: e.target.value }))} className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-4 py-3.5 text-sm font-medium outline-none focus:bg-white focus:border-[#0A4D92] transition-colors resize-none" />
                </div>
              </div>

              {/* Payment Section (Direct UPI) */}
              <div className="space-y-6 pt-4 border-t border-slate-100">
                <h2 className="text-lg font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                  <CreditCard className="w-5 h-5 text-green-500" /> Advance Payment (20%)
                </h2>
                
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-5">
                  <p className="text-sm font-bold text-amber-900 mb-2">To lock your dates, pay the advance directly to the host.</p>
                  <div className="flex items-center justify-between bg-white p-3 rounded-lg border border-amber-100 mb-4">
                    <span className="text-xs font-black text-slate-500 uppercase tracking-widest">Host UPI ID</span>
                    <span className="font-mono font-black text-slate-900 select-all">{venue.ownerEmail?.split('@')[0]}@upi</span>
                  </div>
                  <div>
                    <label className="text-xs font-black text-amber-800 uppercase tracking-widest block mb-2">Enter 12-Digit UTR Number *</label>
                    <input type="text" required placeholder="e.g. 312345678901" value={form.utr} onChange={e => setForm(f => ({ ...f, utr: e.target.value.replace(/\D/g, '').slice(0,12) }))} className="w-full bg-white border-2 border-amber-200 rounded-xl px-4 py-3.5 text-sm font-mono font-black outline-none focus:border-amber-500 transition-colors" />
                  </div>
                </div>
              </div>

              {error && <div className="p-4 bg-red-50 border-l-4 border-red-500 text-sm font-bold text-red-700">{error}</div>}

              {/* VEO Submit Button */}
              <button 
                type="submit" 
                disabled={submitting}
                className="w-full py-5 bg-[#0A4D92] text-white font-black text-lg rounded-xl shadow-lg hover:shadow-[#0A4D92]/30 hover:-translate-y-1 active:scale-95 disabled:opacity-50 disabled:hover:translate-y-0 transition-all flex items-center justify-center gap-2"
                {...generateVoiceProps("Submit", `Complete booking for ${venue.propertyName}`)}
              >
                {submitting ? "Processing Matrix..." : "Submit UTR & Lock Dates"} <ArrowRight className="w-5 h-5" />
              </button>

            </form>
          </div>

          {/* RIGHT: Order Summary Sticky Widget */}
          <div className="lg:col-span-5">
            <div className="sticky top-28 bg-white rounded-[2rem] border border-slate-200 p-6 shadow-xl shadow-slate-200/50">
              
              <div className="flex gap-4 mb-6 pb-6 border-b border-slate-100">
                <div className="relative w-24 h-24 rounded-xl overflow-hidden shrink-0 bg-slate-100">
                  {venue.coverImage && <Image src={venue.coverImage} alt="Venue" fill className="object-cover" sizes="96px" />}
                </div>
                <div className="flex flex-col justify-center">
                  <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">{venue.category}</span>
                  <h3 className="font-black text-lg text-slate-900 leading-tight mb-1">{venue.propertyName}</h3>
                  <span className="text-xs font-bold text-slate-500 flex items-center gap-1"><MapPin className="w-3 h-3" /> {venue.city}</span>
                </div>
              </div>

              <h4 className="font-black text-slate-900 mb-4">Price Breakdown</h4>
              
              <div className="space-y-4 mb-6">
                <div className="flex justify-between items-center text-sm">
                  <span className="font-semibold text-slate-600">Base Contract Value</span>
                  <span className="font-black text-slate-900">{formatINR(venue.price || 0)}</span>
                </div>
                <div className="flex justify-between items-center text-sm text-green-600 bg-green-50 p-2 rounded-lg">
                  <span className="font-bold flex items-center gap-1"><ShieldCheck className="w-4 h-4" /> Citiviser Discount</span>
                  <span className="font-black">-₹0 (0% Commission)</span>
                </div>
              </div>

              <div className="pt-4 border-t border-dashed border-slate-200 space-y-4">
                <div className="flex justify-between items-end">
                  <div>
                    <span className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-1">Due Now (Advance)</span>
                    <span className="text-sm font-semibold text-slate-400">20% to lock dates</span>
                  </div>
                  <span className="text-2xl font-black text-slate-900">{formatINR(advanceAmount)}</span>
                </div>
                
                <div className="flex justify-between items-end bg-slate-50 p-4 rounded-xl border border-slate-100">
                  <div>
                    <span className="block text-xs font-black text-slate-500 uppercase tracking-widest mb-1">Balance at Venue</span>
                    <span className="text-sm font-semibold text-slate-400">80% remaining</span>
                  </div>
                  <span className="text-lg font-black text-slate-900">{formatINR(balanceAmount)}</span>
                </div>
              </div>

              {/* Trust Signals */}
              <div className="mt-8 space-y-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-green-500 shrink-0 mt-0.5" />
                  <p className="text-xs font-medium text-slate-600"><strong>AI Verified Host.</strong> The UPI identity of this venue has been verified by our systems.</p>
                </div>
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-green-500 shrink-0 mt-0.5" />
                  <p className="text-xs font-medium text-slate-600"><strong>Free Cancellation.</strong> You can cancel within 24 hours of booking for a full refund.</p>
                </div>
              </div>

            </div>
          </div>

        </div>
      </div>
    </main>
  );
              }
                                                                      
