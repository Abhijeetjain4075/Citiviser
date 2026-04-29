"use client";
/**
 * app/booking/[venueId]/page.tsx
 * ARCHITECTURE: Zero-Bypass P2P Checkout, Dynamic QR Generation, Strict Schema Sync
 */

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { doc, getDoc }          from "firebase/firestore";
import { db }                   from "@/lib/firebase";
import { useAuth }              from "@/components/AuthProvider";
import { createBooking, submitUTR } from "@/app/actions/booking";
import type { Venue }           from "@/types";
import { formatINR, calcBookingAmounts, EVENT_TYPES } from "@/lib/utils";
import Image from "next/image";
import { CheckCircle, ArrowRight, Copy, Shield, QrCode, Smartphone } from "lucide-react";
import LoginModal from "@/components/LoginModal";
import * as RankEngine from "@/lib/rankEngine";

type Step = 1 | 2 | 3 | 4 | 5;

export default function BookingPage() {
  const params    = useParams<{ venueId: string }>();
  const venueId   = params?.venueId ?? "";
  const { user, loading: authLoading } = useAuth();
  const router    = useRouter();

  const [venue,     setVenue]     = useState<Venue | null>(null);
  const [step,      setStep]      = useState<Step>(1);
  const [bookingId, setBookingId] = useState("");
  const [loading,   setLoading]   = useState(true); // Start loading true to fetch
  const [error,     setError]     = useState("");
  const [showLogin, setShowLogin] = useState(false);
  const [copied,    setCopied]    = useState(false);
  
  const [form, setForm] = useState({
    eventDate: "", timeSlot: "Full Day", guestCount: 50,
    eventType: "Wedding", specialRequests: "", guestPhone: "", utr: "",
  });

  // 🌟 BULLETPROOF FETCHING: Handles missing venues gracefully
  useEffect(() => {
    if (!venueId) return;
    getDoc(doc(db, "venues", venueId)).then(d => {
      if (d.exists()) {
        const v = { id: d.id, ...d.data() } as Venue;
        setVenue(v);
        // Safely set minimum guests based on global schema
        setForm(f => ({ ...f, guestCount: v.minGuestCapacity || 50 }));
      } else {
        setError("This venue is no longer available.");
      }
      setLoading(false);
    }).catch(() => {
      setError("Failed to connect to the database.");
      setLoading(false);
    });
  }, [venueId]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) setShowLogin(true);
  }, [user, authLoading]);

  // 🌟 CENTRALIZED MATH: Guarantees 20% rule matches the server exactly
  const amounts = venue ? calcBookingAmounts(venue.price || 0) : null;

  // 🌟 P2P ENGINE: Constructs the direct-to-host UPI URI string
  const upiUri = venue && amounts ? 
    `upi://pay?pa=${venue.ownerUpiId}&pn=${encodeURIComponent(venue.ownerName || "Verified Host")}&am=${amounts.advanceAmount}&cu=INR&tn=Advance_Booking` 
    : "";
    const copyUPI = async () => {
    if (!venue?.ownerUpiId) return;
    try {
      await navigator.clipboard.writeText(venue.ownerUpiId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const el = document.createElement("input");
      el.value = venue.ownerUpiId;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleBooking = async () => {
    if (!user || !venue) return;
    setLoading(true); setError("");

    const fd = new FormData();
    fd.append("venueId",         venue.id);
    fd.append("guestUid",        user.uid);
    fd.append("guestName",       user.displayName ?? "Guest");
    fd.append("guestEmail",      user.email ?? "");
    fd.append("guestPhone",      form.guestPhone);
    fd.append("eventDate",       form.eventDate);
    fd.append("timeSlot",        form.timeSlot);
    fd.append("guestCount",      String(form.guestCount));
    fd.append("eventType",       form.eventType);
    fd.append("specialRequests", form.specialRequests);

    const res = await createBooking(fd);
    if (res.success && res.data) {
      setBookingId(res.data.bookingId);
      setStep(3); // Jump to Payment Screen
    } else {
      setError(res.error ?? "Booking failed. Please try again.");
    }
    setLoading(false);
  };

  const handleUTR = async () => {
    if (!user) return;
    setLoading(true); setError("");

    if (!/^\d{12}$/.test(form.utr)) {
      setError("UTR must be exactly 12 digits.");
      setLoading(false); return;
    }

    const fd = new FormData();
    fd.append("bookingId", bookingId);
    fd.append("utr",       form.utr);
    fd.append("guestUid",  user.uid);
    
    const res = await submitUTR(fd);
    if (res.success) setStep(5); // Jump to Confirmation
    else setError(res.error ?? "UTR submission failed.");
    setLoading(false);
  };

  const STEPS = ["Details", "Review", "Pay", "Submit UTR", "Confirmed"];

  if (loading && !venue && !error) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <div className="w-10 h-10 border-4 border-blue/20 border-t-blue rounded-full animate-spin" aria-label="Loading checkout..." />
    </div>
  );

  if (error && !venue) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-5">
      <div className="bg-white p-8 rounded-2xl border border-red-200 shadow-sm text-center max-w-md w-full">
        <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-4">
          <Shield className="w-8 h-8 text-red-500" />
        </div>
        <h2 className="text-xl font-black text-slate-900 mb-2">Checkout Unavailable</h2>
        <p className="text-slate-500 text-sm mb-6">{error}</p>
        <button onClick={() => router.push("/venues")} className="w-full py-3 bg-blue text-white font-bold rounded-xl active:scale-95 transition-all">
          Browse Other Venues
        </button>
      </div>
    </div>
  );

  return (
    <>
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />

      <div className="min-h-screen bg-slate-50 py-8">
        <div className="container max-w-2xl mx-auto px-4">

          {/* Stepper UI */}
          <nav className="flex items-center justify-between mb-8" aria-label="Booking steps">
            {STEPS.map((label, i) => (
              <div key={label} className="flex items-center gap-1 flex-1">
                <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black transition-all ${
                  step > i + 1  ? "bg-green-500 text-white shadow-sm" :
                  step === i + 1 ? "bg-blue text-white shadow-md shadow-blue/20" :
                  "bg-slate-200 text-slate-500"
                }`} aria-current={step === i + 1 ? "step" : undefined}>
                  {step > i + 1 ? "✓" : i + 1}
                </div>
                <span className={`text-xs font-bold hidden sm:block ${step === i + 1 ? "text-blue" : "text-slate-400"}`}>
                  {label}
                </span>
                {i < STEPS.length - 1 && (
                  <div className={`flex-1 h-0.5 mx-1 ${step > i + 1 ? "bg-green-400" : "bg-slate-200"}`} />
                )}
              </div>
            ))}
          </nav>

          {/* Persistent Venue Summary */}
          {venue && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-6 flex gap-4 shadow-sm">
              {venue.coverImage && (
                <div className="relative w-20 h-20 rounded-xl overflow-hidden flex-shrink-0 bg-slate-100">
                  <Image src={venue.coverImage} alt={venue.propertyName} fill className="object-cover" sizes="80px" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <h2 className="font-bold text-slate-900 truncate text-lg">{venue.propertyName}</h2>
                <p className="text-sm text-slate-500 mt-0.5 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500"></span> {venue.city}
                </p>
                {amounts && (
                  <div className="flex flex-wrap gap-3 mt-2 bg-slate-50 px-3 py-1.5 rounded-lg w-fit">
                    <span className="text-[11px] font-black text-slate-500 uppercase tracking-widest">
                      {/* 🌟 VERCEL BUILD FIX: Total Amount safely reads from venue.price */}
                      Total: <span className="text-slate-900">₹{(venue.price || 0).toLocaleString("en-IN")}</span>
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {error && venue && (
            <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl text-sm font-semibold text-red-700 flex items-start gap-2 animate-pulse" role="alert">
              <Shield className="w-4 h-4 flex-shrink-0 mt-0.5" />
              {error}
            </div>
          )}
                        {/* STEP 1: EVENT LOGISTICS */}
          {step === 1 && venue && (
            <div className="bg-white rounded-[2rem] border border-slate-200 p-6 sm:p-8 space-y-6 shadow-sm animate-fade-in">
              <h3 className="font-black text-2xl text-slate-900">Event Details</h3>
              <div className="grid grid-cols-2 gap-5">
                <div className="col-span-2">
                  <label htmlFor="event-date" className="text-[11px] font-black text-slate-400 uppercase tracking-widest block mb-2">
                    Event Date <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="event-date"
                    type="date"
                    value={form.eventDate}
                    min={new Date().toISOString().split("T")[0]}
                    onChange={e => setForm(f => ({ ...f, eventDate: e.target.value }))}
                    className="w-full border-2 border-slate-100 rounded-xl px-4 py-3.5 text-[15px] font-bold text-slate-900 outline-none focus:border-blue bg-slate-50 focus:bg-white transition-all cursor-pointer"
                  />
                </div>
                <div>
                  <label htmlFor="time-slot" className="text-[11px] font-black text-slate-400 uppercase tracking-widest block mb-2">Time Slot</label>
                  <select
                    id="time-slot"
                    value={form.timeSlot}
                    onChange={e => setForm(f => ({ ...f, timeSlot: e.target.value }))}
                    className="w-full border-2 border-slate-100 rounded-xl px-4 py-3.5 text-[14px] font-bold text-slate-900 outline-none focus:border-blue bg-slate-50 focus:bg-white transition-all cursor-pointer"
                  >
                    {["Full Day", "Morning (6am–2pm)", "Evening (2pm–10pm)", "Night (8pm–6am)"].map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="guest-count" className="text-[11px] font-black text-slate-400 uppercase tracking-widest block mb-2">Guests</label>
                  <input
                    id="guest-count"
                    type="number"
                    value={form.guestCount}
                    min={venue.minGuestCapacity || 1}
                    max={venue.maxGuestCapacity || venue.capacity || 1000} 
                    onChange={e => setForm(f => ({ ...f, guestCount: Number(e.target.value) }))}
                    className="w-full border-2 border-slate-100 rounded-xl px-4 py-3.5 text-[15px] font-bold text-slate-900 outline-none focus:border-blue bg-slate-50 focus:bg-white transition-all"
                  />
                </div>
                <div>
                  <label htmlFor="event-type" className="text-[11px] font-black text-slate-400 uppercase tracking-widest block mb-2">Event Type</label>
                  <select
                    id="event-type"
                    value={form.eventType}
                    onChange={e => setForm(f => ({ ...f, eventType: e.target.value }))}
                    className="w-full border-2 border-slate-100 rounded-xl px-4 py-3.5 text-[14px] font-bold text-slate-900 outline-none focus:border-blue bg-slate-50 focus:bg-white transition-all cursor-pointer"
                  >
                    {EVENT_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="guest-phone" className="text-[11px] font-black text-slate-400 uppercase tracking-widest block mb-2">
                    Your Phone <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="guest-phone"
                    type="tel"
                    value={form.guestPhone}
                    placeholder="10-digit mobile"
                    onChange={e => setForm(f => ({ ...f, guestPhone: e.target.value.replace(/\D/g, "").slice(0, 10) }))}
                    className="w-full border-2 border-slate-100 rounded-xl px-4 py-3.5 text-[15px] font-bold text-slate-900 outline-none focus:border-blue bg-slate-50 focus:bg-white transition-all"
                  />
                </div>
                <div className="col-span-2">
                  <label htmlFor="special-requests" className="text-[11px] font-black text-slate-400 uppercase tracking-widest block mb-2">Special Requests</label>
                  <textarea
                    id="special-requests"
                    value={form.specialRequests}
                    rows={2}
                    onChange={e => setForm(f => ({ ...f, specialRequests: e.target.value }))}
                    className="w-full border-2 border-slate-100 rounded-xl px-4 py-3.5 text-[14px] font-medium text-slate-900 outline-none focus:border-blue bg-slate-50 focus:bg-white transition-all resize-none"
                    placeholder="Any specific requirements for the host..."
                  />
                </div>
              </div>
              <button
                onClick={() => {
                  if (!form.eventDate || form.guestPhone.length < 10) {
                    setError("Please provide a valid event date and 10-digit phone number.");
                    return;
                  }
                  if (!venue.ownerUpiId) {
                    setError("This host has not configured their payment gateway. Booking unavailable.");
                    return;
                  }
                  setError(""); setStep(2);
                }}
                className="w-full py-4 bg-blue text-white font-black rounded-xl shadow-blue hover:-translate-y-1 active:scale-95 transition-all flex items-center justify-center gap-2 text-[15px]"
                {...RankEngine.generateVoiceProps("Continue to Review", "Checkout Process")} // 🌟 VERCEL BUILD FIX: Dual arguments
              >
                Continue <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* STEP 2: REVIEW & LOCK */}
          {step === 2 && amounts && venue && (
            <div className="bg-white rounded-[2rem] border border-slate-200 p-6 sm:p-8 space-y-6 shadow-sm animate-fade-in">
              <h3 className="font-black text-2xl text-slate-900">Review Booking</h3>
              
              <div className="bg-slate-50 rounded-2xl p-5 border border-slate-100">
                <dl className="space-y-3.5 text-[14px]">
                  {[
                    ["Venue",       venue.propertyName],
                    ["Date",        form.eventDate],
                    ["Time Slot",   form.timeSlot],
                    ["Guests",      String(form.guestCount)],
                    ["Event Type",  form.eventType],
                    ["Your Name",   user?.displayName ?? "—"],
                    ["Phone",       form.guestPhone],
                  ].map(([label, value]) => (
                    <div key={label} className="flex justify-between items-center pb-3.5 border-b border-slate-200 last:border-0 last:pb-0">
                      <dt className="text-slate-500 font-bold">{label}</dt>
                      <dd className="font-black text-slate-900 text-right max-w-[60%] truncate">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="bg-blue/5 rounded-2xl p-5 border border-blue/10 space-y-3 text-[14px]">
                <div className="flex justify-between items-center">
                  <span className="text-slate-600 font-bold">Total Amount</span>
                  {/* 🌟 VERCEL BUILD FIX: Total Amount safely reads from venue.price */}
                  <span className="font-black text-slate-900 text-base">₹{(venue.price || 0).toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between items-center bg-white p-3 rounded-xl shadow-sm border border-blue/10">
                  <span className="text-slate-900 font-black">Pay Now (20% Advance)</span>
                  <span className="font-black text-blue text-lg">₹{amounts.advanceAmount.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-600 font-bold">Pay at Venue (80%)</span>
                  <span className="font-black text-slate-900">₹{amounts.balanceAmount.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between items-center border-t border-slate-200 pt-3">
                  <span className="text-slate-500 font-bold text-xs">Citiviser Platform Fee</span>
                  <span className="text-xs font-black text-green-600 bg-green-50 px-2 py-1 rounded-md">₹0 — Zero Commission</span>
                </div>
              </div>

              <div className="flex gap-3">
                <button onClick={() => setStep(1)} className="flex-1 py-4 border-2 border-slate-100 rounded-xl font-black text-slate-500 hover:border-slate-300 hover:text-slate-700 transition-all active:scale-95">
                  ← Edit
                </button>
                <button
                  onClick={handleBooking}
                  disabled={loading}
                  className="flex-[2] py-4 bg-blue text-white font-black rounded-xl shadow-blue hover:-translate-y-1 active:scale-95 transition-all disabled:opacity-50 disabled:hover:translate-y-0 text-[15px]"
                  {...RankEngine.generateVoiceProps("Lock Slot", "Checkout Process")} // 🌟 VERCEL BUILD FIX: Dual arguments
                >
                  {loading ? "Locking Slot..." : "Lock Slot & Pay →"}
                </button>
              </div>
            </div>
          )}
                            {/* STEP 3: THE DIRECT P2P PAYMENT ENGINE */}
          {step === 3 && amounts && venue && (
            <div className="bg-white rounded-[2rem] border border-slate-200 p-6 sm:p-8 space-y-6 shadow-sm animate-fade-in text-center">
              <h3 className="font-black text-2xl text-slate-900">Pay 20% Advance</h3>
              
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-left">
                <div className="text-xl">⏰</div>
                <p className="text-[13px] font-bold text-amber-900 leading-relaxed">
                  Your slot for <span className="font-black">{form.eventDate}</span> is locked for exactly 30 minutes. Complete the UPI transfer to confirm your booking.
                </p>
              </div>

              {/* Dynamic P2P QR Code (Desktop & Tablet) */}
              <div className="hidden sm:block mx-auto w-fit p-4 bg-white border-2 border-dashed border-slate-200 rounded-3xl mt-6">
                <img 
                  src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(upiUri)}&margin=10`} 
                  alt="Scan to pay via UPI" 
                  className="w-48 h-48 rounded-xl object-contain mx-auto" 
                />
                <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-4">Scan with any UPI App</p>
              </div>

              <div className="bg-slate-50 rounded-2xl p-5 border border-slate-100">
                <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-1">Direct Transfer Amount</p>
                <p className="text-4xl font-black text-blue tracking-tight">₹{amounts.advanceAmount.toLocaleString("en-IN")}</p>
              </div>

              <div className="space-y-2 text-left">
                <p className="text-[11px] font-black text-slate-400 uppercase tracking-widest ml-1">Verified Host UPI ID</p>
                <div className="bg-slate-900 rounded-xl p-4 flex items-center justify-between">
                  <div className="min-w-0 pr-4">
                    <p className="text-white font-black text-sm md:text-base truncate">{venue.ownerUpiId}</p>
                    <p className="text-green-400 font-bold text-[10px] uppercase tracking-widest mt-1 flex items-center gap-1">
                      <Shield className="w-3 h-3" /> P2P Secure Route
                    </p>
                  </div>
                  <button
                    onClick={copyUPI}
                    className="flex items-center gap-1.5 bg-white/10 text-white text-[11px] font-black uppercase tracking-widest px-4 py-2.5 rounded-lg hover:bg-white/20 transition-colors flex-shrink-0"
                    aria-label="Copy UPI ID"
                  >
                    {copied ? <CheckCircle className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>

              {/* Dynamic Deep Link (Mobile Only) */}
              <div className="sm:hidden pt-2">
                <a 
                  href={upiUri}
                  className="w-full py-4 bg-green-500 text-white font-black rounded-xl shadow-[0_8px_20px_rgba(34,197,94,0.3)] active:scale-95 transition-all flex items-center justify-center gap-2 text-[15px]"
                >
                  <Smartphone className="w-5 h-5" /> Open UPI App to Pay
                </a>
              </div>

              <button
                onClick={() => setStep(4)}
                className="w-full py-4 bg-slate-100 text-slate-700 font-black rounded-xl hover:bg-slate-200 active:scale-95 transition-all flex items-center justify-center gap-2 text-[15px] mt-2"
                {...RankEngine.generateVoiceProps("Enter UTR", "Checkout Process")} // 🌟 VERCEL BUILD FIX
              >
                I have completed the payment <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* STEP 4: UTR VERIFICATION */}
          {step === 4 && (
            <div className="bg-white rounded-[2rem] border border-slate-200 p-6 sm:p-8 space-y-6 shadow-sm animate-fade-in text-center">
              <div className="w-16 h-16 bg-blue/10 rounded-full flex items-center justify-center mx-auto mb-2">
                <QrCode className="w-8 h-8 text-blue" />
              </div>
              <h3 className="font-black text-2xl text-slate-900">Enter UTR Number</h3>
              
              <div className="bg-slate-50 rounded-2xl p-5 text-sm font-medium text-slate-600 text-left border border-slate-100">
                <p className="font-black text-slate-900 mb-2">Where is my 12-digit UTR?</p>
                <ul className="space-y-2">
                  <li className="flex gap-2 items-start"><span className="text-blue font-black mt-0.5">•</span> <strong>GPay:</strong> Open transaction history → Tap payment → Copy UPI Transaction ID</li>
                  <li className="flex gap-2 items-start"><span className="text-blue font-black mt-0.5">•</span> <strong>PhonePe:</strong> Open history → Tap payment → Copy UTR</li>
                  <li className="flex gap-2 items-start"><span className="text-blue font-black mt-0.5">•</span> <strong>Paytm:</strong> Passbook → Tap payment → Copy UPI Ref No</li>
                </ul>
              </div>

              <div className="text-left">
                <input
                  id="utr-input"
                  type="text"
                  value={form.utr}
                  maxLength={12}
                  placeholder="e.g. 3124XXXXXXXX"
                  onChange={e => setForm(f => ({ ...f, utr: e.target.value.replace(/\D/g, "") }))}
                  className="w-full border-2 border-slate-200 rounded-2xl px-4 py-5 text-2xl font-mono font-black text-center tracking-[0.25em] outline-none focus:border-blue bg-slate-50 focus:bg-white transition-all shadow-inner"
                  aria-describedby="utr-counter"
                />
                <p id="utr-counter" className={`text-xs font-black text-center mt-3 uppercase tracking-widest ${form.utr.length === 12 ? 'text-green-500' : 'text-slate-400'}`}>
                  {form.utr.length}/12 Digits Entered
                </p>
              </div>

              <div className="flex gap-3 pt-2">
                <button onClick={() => setStep(3)} className="flex-1 py-4 border-2 border-slate-100 rounded-xl font-black text-slate-500 hover:bg-slate-50 transition-all active:scale-95">
                  ← Back
                </button>
                <button
                  onClick={handleUTR}
                  disabled={loading || form.utr.length !== 12}
                  className="flex-[2] py-4 bg-blue text-white font-black rounded-xl shadow-blue hover:-translate-y-1 active:scale-95 transition-all disabled:opacity-50 disabled:hover:translate-y-0 text-[15px]"
                  {...RankEngine.generateVoiceProps("Submit UTR", "Checkout Process")} // 🌟 VERCEL BUILD FIX
                >
                  {loading ? "Verifying…" : "Verify & Confirm →"}
                </button>
              </div>
            </div>
          )}

          {/* STEP 5: SUCCESS / CONFIRMED */}
          {step === 5 && venue && (
            <div className="bg-white rounded-[2rem] border-2 border-green-400 p-8 sm:p-10 text-center space-y-6 shadow-xl shadow-green-500/10 animate-fade-in relative overflow-hidden">
              <div className="absolute top-0 left-0 w-full h-2 bg-gradient-to-r from-green-400 to-green-600" />
              <div className="w-20 h-20 bg-green-50 rounded-full flex items-center justify-center mx-auto shadow-inner">
                <CheckCircle className="w-10 h-10 text-green-500" aria-hidden="true" />
              </div>
              
              <div>
                <h3 className="font-black text-3xl text-slate-900 mb-2">Booking Confirmed!</h3>
                <p className="text-slate-600 text-[15px] font-medium max-w-sm mx-auto leading-relaxed">
                  Your advance payment is verified and your slot is permanently secured.
                </p>
              </div>

              <div className="bg-slate-50 rounded-2xl p-5 text-left border border-slate-100">
                <dl className="space-y-3.5 text-[14px]">
                  <div className="flex justify-between items-center pb-3.5 border-b border-slate-200">
                    <dt className="text-slate-500 font-bold">Booking ID</dt>
                    <dd className="font-mono font-black text-slate-900 bg-white px-2 py-1 rounded border border-slate-200">{bookingId.slice(0, 10).toUpperCase()}</dd>
                  </div>
                  <div className="flex justify-between items-center pb-3.5 border-b border-slate-200">
                    <dt className="text-slate-500 font-bold">UTR Verified</dt>
                    <dd className="font-black text-green-600 flex items-center gap-1">
                      <Shield className="w-3.5 h-3.5" /> {form.utr}
                    </dd>
                  </div>
                  <div className="flex justify-between items-center pb-3.5 border-b border-slate-200">
                    <dt className="text-slate-500 font-bold">Venue</dt>
                    <dd className="font-black text-slate-900 text-right max-w-[60%] truncate">{venue.propertyName}</dd>
                  </div>
                  <div className="flex justify-between items-center">
                    <dt className="text-slate-500 font-bold">Event Date</dt>
                    <dd className="font-black text-slate-900">{form.eventDate}</dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-4">
                <button
                  onClick={() => router.push("/guest")}
                  className="flex-1 py-4 bg-slate-900 text-white font-black rounded-xl hover:-translate-y-1 active:scale-95 transition-all text-[15px]"
                >
                  View Ticket
                </button>
                <button
                  onClick={() => router.push("/venues")}
                  className="flex-1 py-4 border-2 border-slate-200 text-slate-700 font-black rounded-xl hover:bg-slate-50 active:scale-95 transition-all text-[15px]"
                >
                  Back to Home
                </button>
              </div>
            </div>
          )}

        </div>
      </div>
    </>
  );
              }
            
