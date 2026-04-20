"use client";
/**
 * app/booking/[venueId]/page.tsx
 * CRITICAL FIX: Folder renamed from 'venueId' → '[venueId]' so the route is dynamic.
 * FIX: UPI ID moved to environment variable — no longer hardcoded in client bundle.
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
import { CheckCircle, ArrowRight, Copy, Shield } from "lucide-react";
import LoginModal from "@/components/LoginModal";

type Step = 1 | 2 | 3 | 4 | 5;

export default function BookingPage() {
  const params    = useParams<{ venueId: string }>();
  const venueId   = params?.venueId ?? "";
  const { user, loading: authLoading } = useAuth();
  const router    = useRouter();

  const [venue,     setVenue]     = useState<Venue | null>(null);
  const [step,      setStep]      = useState<Step>(1);
  const [bookingId, setBookingId] = useState("");
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState("");
  const [showLogin, setShowLogin] = useState(false);
  const [copied,    setCopied]    = useState(false);

  const [form, setForm] = useState({
    eventDate: "", timeSlot: "Full Day", guestCount: 50,
    eventType: "Wedding", specialRequests: "", guestPhone: "", utr: "",
  });

  useEffect(() => {
    if (!venueId) return;
    getDoc(doc(db, "venues", venueId)).then(d => {
      if (d.exists()) setVenue({ id: d.id, ...d.data() } as Venue);
    });
  }, [venueId]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) setShowLogin(true);
  }, [user, authLoading]);

  const amounts = venue ? calcBookingAmounts(venue.price) : null;

  // FIX: UPI ID from environment variable — not hardcoded
  const UPI_ID = process.env.NEXT_PUBLIC_UPI_ID || "";

  const copyUPI = async () => {
    try {
      await navigator.clipboard.writeText(UPI_ID);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for older browsers
      const el = document.createElement("input");
      el.value = UPI_ID;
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
      setStep(3);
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
      setLoading(false);
      return;
    }
    const fd = new FormData();
    fd.append("bookingId", bookingId);
    fd.append("utr",       form.utr);
    fd.append("guestUid",  user.uid);
    const res = await submitUTR(fd);
    if (res.success) setStep(5);
    else setError(res.error ?? "UTR submission failed.");
    setLoading(false);
  };

  const STEPS = ["Details", "Review", "Pay", "Submit UTR", "Confirmed"];

  if (!venue) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-10 h-10 border-4 border-blue/20 border-t-blue rounded-full animate-spin" aria-label="Loading venue..." />
    </div>
  );

  return (
    <>
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />

      <div className="min-h-screen bg-slate-50 py-8">
        <div className="container max-w-2xl px-4">

          {/* Stepper */}
          <nav className="flex items-center justify-between mb-8" aria-label="Booking steps">
            {STEPS.map((label, i) => (
              <div key={label} className="flex items-center gap-1 flex-1">
                <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black transition-all ${
                  step > i + 1  ? "bg-green-500 text-white" :
                  step === i + 1 ? "bg-blue text-white" :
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

          {/* Venue summary */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-6 flex gap-4">
            {venue.coverImage && (
              <div className="relative w-20 h-20 rounded-xl overflow-hidden flex-shrink-0">
                <Image src={venue.coverImage} alt={venue.propertyName} fill className="object-cover" sizes="80px" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <h2 className="font-bold text-slate-900 truncate">{venue.propertyName}</h2>
              <p className="text-sm text-slate-500 mt-0.5">📍 {venue.city}</p>
              {amounts && (
                <div className="flex flex-wrap gap-3 mt-2">
                  <span className="text-xs font-bold text-slate-700">
                    Total: <span className="text-blue">{formatINR(venue.price)}</span>
                  </span>
                  <span className="text-xs font-bold text-green-600">
                    Pay now: {formatINR(amounts.advanceAmount)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3.5 bg-red-50 border border-red-200 rounded-xl text-sm font-semibold text-red-600" role="alert">
              ⚠️ {error}
            </div>
          )}

          {/* STEP 1 */}
          {step === 1 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 animate-fade-in">
              <h3 className="font-display font-bold text-lg">Event Details</h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label htmlFor="event-date" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">
                    Event Date <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="event-date"
                    type="date"
                    value={form.eventDate}
                    min={new Date().toISOString().split("T")[0]}
                    onChange={e => setForm(f => ({ ...f, eventDate: e.target.value }))}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue"
                  />
                </div>
                <div>
                  <label htmlFor="time-slot" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Time Slot</label>
                  <select
                    id="time-slot"
                    value={form.timeSlot}
                    onChange={e => setForm(f => ({ ...f, timeSlot: e.target.value }))}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue bg-white"
                  >
                    {["Full Day", "Morning (6am–2pm)", "Evening (2pm–10pm)", "Night (8pm–6am)"].map(s => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="guest-count" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Guests</label>
                  <input
                    id="guest-count"
                    type="number"
                    value={form.guestCount}
                    min={1}
                    max={venue.capacity}
                    onChange={e => setForm(f => ({ ...f, guestCount: Number(e.target.value) }))}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue"
                  />
                </div>
                <div>
                  <label htmlFor="event-type" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Event Type</label>
                  <select
                    id="event-type"
                    value={form.eventType}
                    onChange={e => setForm(f => ({ ...f, eventType: e.target.value }))}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue bg-white"
                  >
                    {EVENT_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="guest-phone" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">
                    Your Phone <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="guest-phone"
                    type="tel"
                    value={form.guestPhone}
                    placeholder="10-digit mobile"
                    onChange={e => setForm(f => ({ ...f, guestPhone: e.target.value }))}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue"
                  />
                </div>
                <div className="col-span-2">
                  <label htmlFor="special-requests" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Special Requests</label>
                  <textarea
                    id="special-requests"
                    value={form.specialRequests}
                    rows={2}
                    onChange={e => setForm(f => ({ ...f, specialRequests: e.target.value }))}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue resize-none"
                    placeholder="Any specific requirements..."
                  />
                </div>
              </div>
              <button
                onClick={() => {
                  if (!form.eventDate || !form.guestPhone) {
                    setError("Please fill in event date and phone number.");
                    return;
                  }
                  setError("");
                  setStep(2);
                }}
                className="w-full py-4 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2"
              >
                Continue <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* STEP 2 */}
          {step === 2 && amounts && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 animate-fade-in">
              <h3 className="font-display font-bold text-lg">Review Booking</h3>
              <dl className="space-y-2.5 text-sm">
                {[
                  ["Venue",       venue.propertyName],
                  ["Date",        form.eventDate],
                  ["Time Slot",   form.timeSlot],
                  ["Guests",      String(form.guestCount)],
                  ["Event Type",  form.eventType],
                  ["Your Name",   user?.displayName ?? "—"],
                  ["Phone",       form.guestPhone],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between py-2 border-b border-slate-100 last:border-0">
                    <dt className="text-slate-500 font-semibold">{label}</dt>
                    <dd className="font-bold text-slate-900">{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="bg-blue-soft rounded-xl p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">Total Amount</span>
                  <span className="font-black text-blue">{formatINR(venue.price)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Pay Now (20%)</span>
                  <span className="font-bold text-green-600">{formatINR(amounts.advanceAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Pay at Venue (80%)</span>
                  <span className="font-bold">{formatINR(amounts.balanceAmount)}</span>
                </div>
                <div className="flex justify-between border-t border-blue/20 pt-2">
                  <span className="text-slate-500 text-xs">Platform Fee</span>
                  <span className="text-xs font-bold text-green-600">₹0 — Zero Commission</span>
                </div>
              </div>
              <div className="flex gap-3">
                <button onClick={() => setStep(1)} className="flex-1 py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-600 hover:border-blue transition-all">
                  ← Back
                </button>
                <button
                  onClick={handleBooking}
                  disabled={loading}
                  className="flex-1 py-3 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all disabled:opacity-50"
                >
                  {loading ? "Locking slot…" : "Confirm & Continue →"}
                </button>
              </div>
            </div>
          )}

          {/* STEP 3 */}
          {step === 3 && amounts && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 animate-fade-in">
              <h3 className="font-display font-bold text-lg">Pay 20% Advance via UPI</h3>
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm font-semibold text-amber-800">
                ⏰ Your slot is locked for 30 minutes. Pay and submit UTR to confirm.
              </div>
              <div className="bg-slate-50 rounded-xl p-5 text-center border-2 border-dashed border-slate-300">
                <p className="text-3xl font-black text-blue mb-1">{formatINR(amounts.advanceAmount)}</p>
                <p className="text-sm text-slate-500 font-semibold">Amount to pay now</p>
              </div>
              <div className="space-y-3">
                <p className="text-sm font-bold text-slate-700">Send UPI payment to:</p>
                <div className="bg-navy rounded-xl p-4 flex items-center justify-between">
                  <div>
                    {/* FIX: UPI ID from env var */}
                    <p className="text-white font-black text-base">{UPI_ID}</p>
                    <p className="text-slate-400 text-xs mt-0.5">Citiviser Platform Account</p>
                  </div>
                  <button
                    onClick={copyUPI}
                    className="flex items-center gap-1.5 bg-white/10 text-white text-xs font-bold px-3 py-1.5 rounded-lg hover:bg-white/20 transition-all"
                    aria-label="Copy UPI ID"
                  >
                    <Copy className="w-3 h-3" />
                    {copied ? "Copied!" : "Copy"}
                  </button>
                </div>
              </div>
              <div className="flex items-start gap-2 p-3 bg-blue-soft rounded-xl text-xs text-blue font-semibold">
                <Shield className="w-4 h-4 flex-shrink-0 mt-0.5" />
                After payment, copy the 12-digit UTR from GPay / PhonePe / Paytm and enter it on the next step.
              </div>
              <button
                onClick={() => setStep(4)}
                className="w-full py-4 bg-gradient-to-r from-ember to-ember-light text-white font-bold rounded-xl shadow-ember hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2"
              >
                I&apos;ve Paid — Enter UTR <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* STEP 4 */}
          {step === 4 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 animate-fade-in">
              <h3 className="font-display font-bold text-lg">Enter Your UTR Number</h3>
              <div className="bg-blue-soft rounded-xl p-4 text-sm font-semibold text-blue">
                <p className="font-black mb-1">Where to find your UTR:</p>
                <ul className="space-y-0.5 text-xs font-semibold text-slate-600">
                  <li>📱 GPay → Transactions → tap payment → copy UTR</li>
                  <li>📱 PhonePe → History → tap payment → Transaction ID</li>
                  <li>📱 Paytm → Passbook → tap payment → UTR / Reference number</li>
                </ul>
              </div>
              <div>
                <label htmlFor="utr-input" className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">
                  12-Digit UTR Number <span className="text-red-500">*</span>
                </label>
                <input
                  id="utr-input"
                  type="text"
                  value={form.utr}
                  maxLength={12}
                  placeholder="e.g. 123456789012"
                  onChange={e => setForm(f => ({ ...f, utr: e.target.value.replace(/\D/g, "") }))}
                  className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-lg font-mono font-black text-center tracking-widest outline-none focus:border-blue"
                  aria-describedby="utr-counter"
                />
                <p id="utr-counter" className="text-xs text-slate-400 text-center mt-1">
                  {form.utr.length}/12 digits
                </p>
              </div>
              <div className="flex gap-3">
                <button onClick={() => setStep(3)} className="flex-1 py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-600 hover:border-blue transition-all">
                  ← Back
                </button>
                <button
                  onClick={handleUTR}
                  disabled={loading || form.utr.length !== 12}
                  className="flex-1 py-3 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all disabled:opacity-50"
                >
                  {loading ? "Verifying…" : "Submit UTR →"}
                </button>
              </div>
            </div>
          )}

          {/* STEP 5 */}
          {step === 5 && (
            <div className="bg-white rounded-2xl border border-green-200 p-8 text-center space-y-4 animate-fade-in">
              <div className="w-16 h-16 bg-green-50 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle className="w-9 h-9 text-green-500" aria-hidden="true" />
              </div>
              <h3 className="font-display font-black text-2xl text-slate-900">Booking Submitted!</h3>
              <p className="text-slate-500 text-sm max-w-sm mx-auto leading-relaxed">
                UTR submitted. The host will confirm within 2 hours and you&apos;ll receive an email confirmation.
              </p>
              <dl className="bg-slate-50 rounded-xl p-4 text-left space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Booking ID</dt>
                  <dd className="font-mono font-bold text-xs">{bookingId.slice(0, 12)}…</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">UTR Submitted</dt>
                  <dd className="font-bold text-green-600">{form.utr}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Venue</dt>
                  <dd className="font-bold">{venue.propertyName}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Date</dt>
                  <dd className="font-bold">{form.eventDate}</dd>
                </div>
              </dl>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => router.push("/guest")}
                  className="flex-1 py-3 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all"
                >
                  My Bookings
                </button>
                <button
                  onClick={() => router.push("/venues")}
                  className="flex-1 py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-600 hover:border-blue transition-all"
                >
                  Browse More
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
