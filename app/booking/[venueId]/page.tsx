"use client";
import { useState, useEffect }    from "react";
import { useParams, useRouter }   from "next/navigation";
import { doc, getDoc }            from "firebase/firestore";
import { db }                     from "@/lib/firebase";
import { useAuth }                from "@/components/AuthProvider";
import { createBooking, submitUTR } from "@/app/actions/booking";
import type { Venue }             from "@/types";
import { formatINR, calcBookingAmounts, EVENT_TYPES } from "@/lib/utils";
import Image from "next/image";
import { CheckCircle, ArrowRight, Copy, Shield } from "lucide-react";
import LoginModal from "@/components/LoginModal";

type Step = 1 | 2 | 3 | 4 | 5;

export default function BookingPage() {
  const { venueId }         = useParams<{ venueId: string }>();
  const { user, loading: authLoading } = useAuth();
  const router              = useRouter();
  const [venue,   setVenue] = useState<Venue | null>(null);
  const [step,    setStep]  = useState<Step>(1);
  const [bookingId, setBookingId] = useState("");
  const [loading, setLoading]     = useState(false);
  const [error,   setError]       = useState("");
  const [showLogin, setShowLogin] = useState(false);

  // Form state
  const [form, setForm] = useState({
    eventDate: "", timeSlot: "Full Day", guestCount: 50,
    eventType: "Wedding", specialRequests: "",
    guestPhone: "", utr: "",
  });

  useEffect(() => {
    if (!venueId) return;
    async function fetchVenue() {
      const d = await getDoc(doc(db, "venues", venueId));
      if (d.exists()) setVenue({ id: d.id, ...d.data() } as Venue);
    }
    fetchVenue();
  }, [venueId]);

  useEffect(() => {
    if (authLoading) return;        // wait until Firebase resolves auth state
    if (!user) setShowLogin(true);
  }, [user, authLoading]);

  const amounts = venue ? calcBookingAmounts(venue.price) : null;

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
    } else setError(res.error ?? "Booking failed.");
    setLoading(false);
  };

  const handleUTR = async () => {
    if (!user) return;
    setLoading(true); setError("");
    if (!/^\d{12}$/.test(form.utr)) { setError("UTR must be exactly 12 digits."); setLoading(false); return; }
    const fd = new FormData();
    fd.append("bookingId", bookingId);
    fd.append("utr",       form.utr);
    fd.append("guestUid",  user.uid);
    const res = await submitUTR(fd);
    if (res.success) setStep(5);
    else setError(res.error ?? "UTR submission failed.");
    setLoading(false);
  };

  const STEPS = ["Details", "Review", "Pay Advance", "Submit UTR", "Confirmed"];

  if (!venue) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-10 h-10 border-4 border-blue/20 border-t-blue rounded-full animate-spin" />
    </div>
  );

  return (
    <>
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />
      <div className="min-h-screen bg-slate-50 py-8">
        <div className="container max-w-2xl">

          {/* Stepper */}
          <div className="flex items-center justify-between mb-8">
            {STEPS.map((label, i) => (
              <div key={label} className="flex items-center gap-1 flex-1">
                <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black transition-all ${
                  step > i + 1 ? "bg-green-500 text-white" :
                  step === i + 1 ? "bg-blue text-white" :
                  "bg-slate-200 text-slate-500"
                }`}>
                  {step > i + 1 ? "✓" : i + 1}
                </div>
                <span className={`text-xs font-bold hidden sm:block ${step === i + 1 ? "text-blue" : "text-slate-400"}`}>{label}</span>
                {i < STEPS.length - 1 && <div className={`flex-1 h-0.5 mx-1 ${step > i + 1 ? "bg-green-400" : "bg-slate-200"}`} />}
              </div>
            ))}
          </div>

          {/* Venue summary card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 mb-6 flex gap-4">
            {venue.coverImage && <div className="relative w-20 h-20 rounded-xl overflow-hidden flex-shrink-0"><Image src={venue.coverImage} alt={venue.propertyName} fill className="object-cover" sizes="80px" /></div>}
            <div className="flex-1 min-w-0">
              <h2 className="font-bold text-slate-900">{venue.propertyName}</h2>
              <p className="text-sm text-slate-500 mt-0.5">📍 {venue.city}</p>
              {amounts && (
                <div className="flex gap-3 mt-2">
                  <span className="text-xs font-bold text-slate-700">Total: <span className="text-blue">{formatINR(venue.price)}</span></span>
                  <span className="text-xs font-bold text-green-600">Pay now: {formatINR(amounts.advanceAmount)}</span>
                </div>
              )}
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3.5 bg-red-50 border border-red-200 rounded-xl text-sm font-semibold text-red-600">⚠️ {error}</div>
          )}

          {/* ── STEP 1: Event Details ── */}
          {step === 1 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 animate-fade-in">
              <h3 className="font-display font-bold text-lg">Event Details</h3>
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Event Date *</label>
                  <input type="date" value={form.eventDate} min={new Date().toISOString().split("T")[0]}
                    onChange={e => setForm(f => ({ ...f, eventDate: e.target.value }))}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue" />
                </div>
                <div>
                  <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Time Slot</label>
                  <select value={form.timeSlot} onChange={e => setForm(f => ({ ...f, timeSlot: e.target.value }))}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue bg-white">
                    {["Full Day", "Morning (6am–2pm)", "Evening (2pm–10pm)", "Night (8pm–6am)"].map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Guests</label>
                  <input type="number" value={form.guestCount} min={1} max={venue.capacity}
                    onChange={e => setForm(f => ({ ...f, guestCount: Number(e.target.value) }))}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue" />
                </div>
                <div>
                  <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Event Type</label>
                  <select value={form.eventType} onChange={e => setForm(f => ({ ...f, eventType: e.target.value }))}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue bg-white">
                    {EVENT_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Your Phone *</label>
                  <input type="tel" value={form.guestPhone} placeholder="10-digit mobile"
                    onChange={e => setForm(f => ({ ...f, guestPhone: e.target.value }))}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue" />
                </div>
                <div className="col-span-2">
                  <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Special Requests</label>
                  <textarea value={form.specialRequests} rows={2}
                    onChange={e => setForm(f => ({ ...f, specialRequests: e.target.value }))}
                    className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue resize-none"
                    placeholder="Any specific requirements..." />
                </div>
              </div>
              <button onClick={() => { if (!form.eventDate || !form.guestPhone) { setError("Please fill event date and phone."); return; } setError(""); setStep(2); }}
                className="w-full py-4 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2">
                Continue <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* ── STEP 2: Review & Confirm ── */}
          {step === 2 && amounts && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 animate-fade-in">
              <h3 className="font-display font-bold text-lg">Review Booking</h3>
              <div className="space-y-2.5 text-sm">
                {[
                  ["Venue",       venue.propertyName],
                  ["Date",        form.eventDate],
                  ["Time Slot",   form.timeSlot],
                  ["Guests",      `${form.guestCount}`],
                  ["Event Type",  form.eventType],
                  ["Your Name",   user?.displayName ?? "—"],
                  ["Phone",       form.guestPhone],
                ].map(([l, v]) => (
                  <div key={l} className="flex justify-between py-2 border-b border-slate-100 last:border-0">
                    <span className="text-slate-500 font-semibold">{l}</span>
                    <span className="font-bold text-slate-900">{v}</span>
                  </div>
                ))}
              </div>
              <div className="bg-blue-soft rounded-xl p-4 space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-slate-600">Total Amount</span><span className="font-black text-blue">{formatINR(venue.price)}</span></div>
                <div className="flex justify-between"><span className="text-slate-600">Pay Now (20%)</span><span className="font-bold text-green-600">{formatINR(amounts.advanceAmount)}</span></div>
                <div className="flex justify-between"><span className="text-slate-600">Pay on Event Day (80%)</span><span className="font-bold">{formatINR(amounts.balanceAmount)}</span></div>
                <div className="flex justify-between border-t border-blue/20 pt-2"><span className="text-slate-500 text-xs">Platform fee (10%)</span><span className="text-xs font-semibold">{formatINR(amounts.platformFee)}</span></div>
              </div>
              <div className="flex gap-3">
                <button onClick={() => setStep(1)} className="flex-1 py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-600 hover:border-blue transition-all">← Back</button>
                <button onClick={handleBooking} disabled={loading}
                  className="flex-1 py-3 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all disabled:opacity-50">
                  {loading ? "Locking slot…" : "Confirm & Continue →"}
                </button>
              </div>
            </div>
          )}

          {/* ── STEP 3: Pay Advance ── */}
          {step === 3 && amounts && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 animate-fade-in">
              <h3 className="font-display font-bold text-lg">Pay 20% Advance via UPI</h3>
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm font-semibold text-amber-800">
                ⏰ Your slot is locked for 30 minutes. Complete UPI payment and submit UTR to confirm.
              </div>
              <div className="bg-slate-50 rounded-xl p-5 text-center border-2 border-dashed border-slate-300">
                <p className="text-3xl font-black text-blue mb-1">{formatINR(amounts.advanceAmount)}</p>
                <p className="text-sm text-slate-500 font-semibold">Amount to pay now</p>
              </div>
              <div className="space-y-3">
                <p className="text-sm font-bold text-slate-700">Send UPI payment to:</p>
                <div className="bg-navy rounded-xl p-4 flex items-center justify-between">
                  <div>
                    <p className="text-white font-black text-base">7df1580691744002bdad@okaxis</p>
                    <p className="text-slate-400 text-xs mt-0.5">Citiviser Platform Account</p>
                  </div>
                  <button onClick={() => navigator.clipboard.writeText("7df1580691744002bdad@okaxis")}
                    className="flex items-center gap-1.5 bg-white/10 text-white text-xs font-bold px-3 py-1.5 rounded-lg hover:bg-white/20 transition-all">
                    <Copy className="w-3 h-3" /> Copy
                  </button>
                </div>
              </div>
              <div className="flex items-start gap-2 p-3 bg-blue-soft rounded-xl text-xs text-blue font-semibold">
                <Shield className="w-4 h-4 flex-shrink-0 mt-0.5" />
                After payment, copy the 12-digit UTR from your UPI app (GPay/PhonePe/Paytm) and enter it on the next step.
              </div>
              <button onClick={() => setStep(4)}
                className="w-full py-4 bg-gradient-to-r from-ember to-ember-light text-white font-bold rounded-xl shadow-ember hover:-translate-y-0.5 transition-all flex items-center justify-center gap-2">
                I've Paid — Enter UTR <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* ── STEP 4: Submit UTR ── */}
          {step === 4 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 animate-fade-in">
              <h3 className="font-display font-bold text-lg">Enter Your UTR</h3>
              <div className="bg-blue-soft rounded-xl p-4 text-sm font-semibold text-blue">
                <p className="font-black mb-1">Where to find UTR:</p>
                <ul className="space-y-0.5 text-xs font-semibold text-slate-600">
                  <li>📱 GPay → Transactions → tap payment → copy UTR</li>
                  <li>📱 PhonePe → History → tap payment → Transaction ID</li>
                  <li>📱 Paytm → Passbook → tap payment → UTR/Reference number</li>
                </ul>
              </div>
              <div>
                <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">12-Digit UTR Number *</label>
                <input type="text" value={form.utr} maxLength={12} placeholder="e.g. 123456789012"
                  onChange={e => setForm(f => ({ ...f, utr: e.target.value.replace(/\D/g, "") }))}
                  className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-lg font-mono font-black text-center tracking-widest outline-none focus:border-blue" />
                <p className="text-xs text-slate-400 text-center mt-1">{form.utr.length}/12 digits</p>
              </div>
              <div className="flex gap-3">
                <button onClick={() => setStep(3)} className="flex-1 py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-600 hover:border-blue transition-all">← Back</button>
                <button onClick={handleUTR} disabled={loading || form.utr.length !== 12}
                  className="flex-1 py-3 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all disabled:opacity-50">
                  {loading ? "Verifying…" : "Submit UTR →"}
                </button>
              </div>
            </div>
          )}

          {/* ── STEP 5: Confirmed ── */}
          {step === 5 && (
            <div className="bg-white rounded-2xl border border-green-200 p-8 text-center space-y-4 animate-fade-in">
              <div className="w-16 h-16 bg-green-50 rounded-full flex items-center justify-center mx-auto">
                <CheckCircle className="w-9 h-9 text-green-500" />
              </div>
              <h3 className="font-display font-black text-2xl text-slate-900">Booking Submitted!</h3>
              <p className="text-slate-500 text-sm max-w-sm mx-auto leading-relaxed">
                Your UTR has been submitted. The host will confirm within 2 hours. You&apos;ll receive a confirmation on your registered email.
              </p>
              <div className="bg-slate-50 rounded-xl p-4 text-left space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-slate-500">Booking ID</span><span className="font-mono font-bold text-xs">{bookingId.slice(0, 12)}…</span></div>
                <div className="flex justify-between"><span className="text-slate-500">UTR Submitted</span><span className="font-bold text-green-600">{form.utr}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Venue</span><span className="font-bold">{venue.propertyName}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Date</span><span className="font-bold">{form.eventDate}</span></div>
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={() => router.push("/guest")}
                  className="flex-1 py-3 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all">
                  My Bookings
                </button>
                <button onClick={() => router.push("/venues")}
                  className="flex-1 py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-600 hover:border-blue transition-all">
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
