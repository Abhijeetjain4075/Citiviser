"use client";

import { useState, useEffect, Suspense } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { submitUTR } from "@/app/actions/booking";
import type { Venue, Lead } from "@/types";
import { calcBookingAmounts, formatINR } from "@/lib/utils";
import { formatStayRange } from "@/lib/stayBooking";
import { ArrowRight, QrCode, Smartphone, Loader2, AlertTriangle } from "lucide-react";
import LoginModal from "@/components/LoginModal";
import UpiQr from "@/components/UpiQr";

type Step = 1 | 2 | 3;

// 🌟 VERCEL BUILD FIREWALL: Wraps search parameters in Suspense
export default function BookingPageWrapper() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Loader2 className="w-10 h-10 animate-spin text-blue-600" /></div>}>
      <BookingPaymentGateway />
    </Suspense>
  );
}
function BookingPaymentGateway() {
  const params = useParams<{ venueId: string }>();
  const searchParams = useSearchParams();
  const venueId = params?.venueId ?? "";
  const leadId = searchParams.get("leadId") ?? "";
  
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [venue, setVenue] = useState<Venue | null>(null);
  const [lead, setLead] = useState<Lead | null>(null);
  const [step, setStep] = useState<Step>(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showLogin, setShowLogin] = useState(false);
  const [copied, setCopied] = useState(false);
  const [utr, setUtr] = useState("");

  // ── 1. SECURITY & DATA FETCHING LOOP ────────────────────────────────────
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setShowLogin(true);
      setLoading(false);
      return;
    }
    if (!venueId || !leadId) {
      setError("This quote link is incomplete. Please request a new quote.");
      setLoading(false);
      return;
    }

    const fetchAndVerifyData = async () => {
      try {
        // Postgres-backed context endpoint (IDOR-protected: only the lead
        // owner can read it). Replaces the legacy Firestore getDoc pair.
        const res = await fetch(`/api/booking-context?venueId=${encodeURIComponent(venueId)}&leadId=${encodeURIComponent(leadId)}`, {
          credentials: "include",
        });
        if (res.status === 401) {
          setShowLogin(true);
          return;
        }
        if (res.status === 403) {
          setError("Unauthorized. You do not have permission to view this quote.");
          return;
        }
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setError(data?.error || "This quote is no longer available. Please request a new quote.");
          return;
        }
        const { venue: fetchedVenue, lead: fetchedLead } = await res.json();

        // 🚨 FIREWALL 2: Double-Pay Trap Prevention
        if (["pending_utr", "accepted", "confirmed"].includes(fetchedLead.status)) {
          router.push(`/track/${fetchedLead.id}`);
          return;
        }

        // 🚨 FIREWALL 3: Premature Checkout Prevention
        if (!fetchedLead.hostQuoteAmount || fetchedLead.status === "new" || fetchedLead.status === "pinged") {
          setError("The host is currently formulating your quote. Please wait.");
          return;
        }

        setVenue(fetchedVenue as Venue);
        setLead(fetchedLead as Lead);
      } catch {
        setError("Could not load this quote. Check your connection and try again.");
      } finally {
        setLoading(false);
      }
    };

    fetchAndVerifyData();
  }, [venueId, leadId, user, authLoading, router]);

  // ── 2. DYNAMIC FINANCIAL MATH ──────────────────────────────────────────
  const amounts = lead?.hostQuoteAmount ? calcBookingAmounts(lead.hostQuoteAmount) : null;

  const upiUri = venue && amounts && venue.hostUpiId ?
    `upi://pay?pa=${venue.hostUpiId}&pn=${encodeURIComponent(venue.ownerName || "Host")}&am=${amounts.advanceAmount}&cu=INR&tn=Citiviser_${lead?.id?.slice(0,6)}`
    : "";

  const copyUPI = async () => {
    if (!venue?.hostUpiId) return;
    try {
      await navigator.clipboard.writeText(venue.hostUpiId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleUTR = async () => {
    if (!user || !lead) return;
    setLoading(true);
    setError("");

    // Accept alphanumeric UTRs (HDFC, ICICI, Axis use letters too)
    if (!/^[a-zA-Z0-9]{12}$/.test(utr)) {
      setError("UTR must be exactly 12 characters (digits or letters).");
      setLoading(false);
      return;
    }

    const fd = new FormData();
    fd.append("leadId", lead.id);
    fd.append("venueId", venueId);
    fd.append("utr", utr);
    // SECURITY: guestUid is no longer sent — the server derives identity
    // from the verified session.
    
    const res = await submitUTR(fd); 
    if (res.success) {
      router.push(`/track/${lead.id}`); 
    } else {
      setError(res.error ?? "Could not submit the payment reference. Please try again.");
      setLoading(false);
    }
  };

  const STEPS = ["Review Quote", "Pay Host Directly", "Submit UTR"];
                 // ── 3. UI RENDERING ────────────────────────────────────────────────────
  if (loading && !error) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <Loader2 className="w-10 h-10 text-blue-600 animate-spin" />
    </div>
  );

  if (error) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 p-5 font-sans">
      <div className="bg-white p-8 rounded-3xl border border-red-200 shadow-xl shadow-red-900/5 text-center max-w-md w-full">
        <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4" />
        <h2 className="text-xl font-black text-slate-900 mb-2">Checkout Unavailable</h2>
        <p className="text-slate-500 text-sm font-medium mb-8 leading-relaxed">{error}</p>
        <button onClick={() => router.push("/venues")} className="w-full py-4 bg-slate-900 text-white font-black rounded-xl active:scale-95 transition-all shadow-lg hover:shadow-xl hover:-translate-y-0.5">
          Browse Venues
        </button>
      </div>
    </div>
  );

  return (
    <>
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />

      <div className="min-h-screen bg-slate-50 py-8 font-sans">
        <div className="container max-w-2xl mx-auto px-4">

          <nav className="flex items-center justify-between mb-8" aria-label="Booking steps">
            {STEPS.map((label, i) => (
              <div key={label} className="flex items-center gap-1 flex-1">
                <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black transition-all ${
                  step > i + 1  ? "bg-green-500 text-white shadow-sm" :
                  step === i + 1 ? "bg-blue-600 text-white shadow-md" :
                  "bg-slate-200 text-slate-500"
                }`}>
                  {step > i + 1 ? "✓" : i + 1}
                </div>
                <span className={`text-xs font-bold hidden sm:block ${step === i + 1 ? "text-blue-600" : "text-slate-500"}`}>
                  {label}
                </span>
                {i < STEPS.length - 1 && (
                  <div className={`flex-1 h-0.5 mx-1 ${step > i + 1 ? "bg-green-400" : "bg-slate-200"}`} />
                )}
              </div>
            ))}
          </nav>

          {/* STEP 1: REVIEW QUOTE */}
          {step === 1 && amounts && venue && lead && (
            <div className="bg-white rounded-panel border border-slate-200 p-6 sm:p-8 space-y-6 shadow-xl shadow-slate-200/50 animate-fade-in">
              <h3 className="font-black text-2xl text-slate-900">Review Host Quote</h3>
              
              <div className="bg-slate-50 rounded-2xl p-5 border border-slate-100">
                <dl className="space-y-4 text-[14px]">
                  <div className="flex justify-between items-center pb-4 border-b border-slate-200">
                    <dt className="text-slate-500 font-bold uppercase tracking-wider text-xs">Venue</dt>
                    <dd className="font-black text-slate-900">{venue.propertyName}</dd>
                  </div>
                  <div className="flex justify-between items-center pb-4 border-b border-slate-200">
                    <dt className="text-slate-500 font-bold uppercase tracking-wider text-xs">
                      {lead.dateMode === "stay" ? "Stay Dates" : "Event Date"}
                    </dt>
                    <dd className="font-black text-slate-900 text-right">
                      {lead.dateMode === "stay" && lead.stayCheckOut
                        ? formatStayRange({ checkIn: lead.stayCheckIn ?? lead.eventDate, checkOut: lead.stayCheckOut, nights: lead.stayNights })
                        : lead.eventDate}
                      <span className="block text-xs font-medium text-slate-500">
                        {lead.dateMode === "stay" ? "Check-out day is not charged as a night" : (lead.timeSlot || "Exact time to be agreed with host")}
                      </span>
                    </dd>
                  </div>
                  <div className="flex justify-between items-center pb-4 border-b border-slate-200">
                    <dt className="text-slate-500 font-bold uppercase tracking-wider text-xs">Guests</dt>
                    <dd className="font-black text-slate-900">{lead.guestCount}</dd>
                  </div>
                  <div className="flex justify-between items-center">
                    <dt className="text-slate-500 font-bold uppercase tracking-wider text-xs">Parameters</dt>
                      <dd className="font-bold text-slate-700 flex gap-2">
                        {lead.message?.includes("DJ") && <span className="bg-slate-200 px-2.5 py-1 rounded-md text-micro uppercase tracking-wider">DJ</span>}
                        {lead.message?.includes("Alcohol") && <span className="bg-slate-200 px-2.5 py-1 rounded-md text-micro uppercase tracking-wider">Alcohol</span>}
                        {lead.message?.includes("Outside catering") && <span className="bg-slate-200 px-2.5 py-1 rounded-md text-micro uppercase tracking-wider">Food</span>}
                      </dd>
                  </div>
                </dl>
              </div>

              <div className="bg-blue-50/50 rounded-2xl p-5 border border-blue-100 space-y-4">
                {lead.dateMode === "stay" && lead.quoteNightlyRate ? (
                  <dl className="space-y-2 text-sm pb-3 border-b border-blue-200">
                    <div className="flex justify-between">
                      <dt className="text-slate-600 font-bold">Nightly rate</dt>
                      <dd className="font-black text-slate-900">{formatINR(Number(lead.quoteNightlyRate))}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600 font-bold">Included nights</dt>
                      <dd className="font-black text-slate-900">{lead.quoteNights ?? lead.stayNights}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600 font-bold">Mandatory fees</dt>
                      <dd className="font-black text-slate-900">{formatINR(Number(lead.quoteFees ?? 0))}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-600 font-bold">Taxes</dt>
                      <dd className="font-bold text-slate-700 text-right max-w-[60%]">
                        {lead.quoteTaxesIncluded ? "Included" : (lead.quoteTaxesNote || "Not included or unknown — confirm with host")}
                      </dd>
                    </div>
                  </dl>
                ) : null}
                <div className="flex justify-between items-center">
                  <span className="text-slate-600 font-bold text-sm">Approved Quote</span>
                  <span className="font-black text-slate-900 text-lg">₹{lead.hostQuoteAmount?.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between items-center bg-white p-4 rounded-xl shadow-sm border border-blue-200">
                  <span className="text-slate-900 font-black">Pay Now (20% Advance)</span>
                  <span className="font-black text-blue-600 text-xl">₹{amounts.advanceAmount.toLocaleString("en-IN")}</span>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                  <span className="text-slate-500 font-bold text-xs uppercase tracking-wider">Platform Fee</span>
                  <span className="text-micro font-black text-green-700 bg-green-100 px-2.5 py-1 rounded-md uppercase tracking-widest">₹0 — Zero Commission</span>
                </div>
              </div>

              <button
                onClick={() => setStep(2)}
                className="w-full py-5 bg-slate-900 text-white font-black rounded-xl hover:-translate-y-1 active:scale-95 transition-all text-base shadow-lg hover:shadow-xl"
              >
                Continue to Direct UPI Transfer <ArrowRight className="w-5 h-5 inline-block ml-2 -mt-0.5" />
              </button>
            </div>
          )}
          {/* STEP 2: DIRECT HOST TRANSFER */}
          {step === 2 && amounts && venue && (
            <div className="bg-white rounded-panel border border-slate-200 p-6 sm:p-8 space-y-6 shadow-xl shadow-slate-200/50 animate-fade-in text-center">
              <h3 className="font-black text-2xl text-slate-900">Pay 20% Advance</h3>
              
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 text-left">
                <p className="text-sm font-bold text-amber-900 leading-relaxed flex gap-3">
                  <span className="text-2xl mt-0.5">⏰</span>
                  Pay the host directly only after checking the recipient and amount in your UPI app. Citiviser does not hold the funds; your booking is not confirmed until the host checks your UTR.
                </p>
              </div>

              <div className="hidden sm:block mx-auto w-fit p-4 bg-white border-2 border-dashed border-slate-200 rounded-3xl mt-6">
                <UpiQr uri={upiUri} size={192} />
                <p className="text-micro font-black text-slate-500 uppercase tracking-widest mt-4">Scan with any UPI App</p>
                {venue?.hostUpiId ? (
                  <button onClick={copyUPI} className="mt-2 text-xs font-bold text-[#0A4D92] underline underline-offset-2" aria-live="polite">
                    {copied ? "Copied!" : `Copy UPI ID: ${venue.hostUpiId}`}
                  </button>
                ) : null}
              </div>

              <div className="bg-slate-50 rounded-2xl p-6 border border-slate-100">
                <p className="text-micro font-black text-slate-500 uppercase tracking-widest mb-2">Pay this amount directly to the host</p>
                <p className="text-5xl font-black text-blue-600 tracking-tight">₹{amounts.advanceAmount.toLocaleString("en-IN")}</p>
              </div>

              <div className="sm:hidden pt-2">
                <a
                  href={upiUri}
                  className="w-full py-5 bg-green-500 text-white font-black rounded-xl shadow-[0_8px_20px_rgba(34,197,94,0.3)] active:scale-95 transition-all flex items-center justify-center gap-2 text-[15px]"
                >
                  <Smartphone className="w-5 h-5" /> Open UPI App to Pay
                </a>
                {/* Paying from a second device? Reveal the QR on mobile too. */}
                <details className="mt-3">
                  <summary className="text-center text-xs font-black text-slate-500 uppercase tracking-widest cursor-pointer select-none py-2">
                    Paying from another phone? Show QR
                  </summary>
                  <div className="mx-auto w-fit p-4 bg-white border-2 border-dashed border-slate-200 rounded-3xl mt-2">
                    <UpiQr uri={upiUri} size={160} />
                    {venue?.hostUpiId ? (
                      <button onClick={copyUPI} className="mt-2 text-xs font-bold text-[#0A4D92] underline underline-offset-2" aria-live="polite">
                        {copied ? "Copied!" : `Copy UPI ID: ${venue.hostUpiId}`}
                      </button>
                    ) : null}
                  </div>
                </details>
              </div>

              <button onClick={() => setStep(3)} className="w-full py-5 bg-slate-100 text-slate-700 font-black rounded-xl hover:bg-slate-200 active:scale-95 transition-all flex items-center justify-center gap-2 text-[15px]">
                I have sent the transfer <ArrowRight className="w-5 h-5 ml-1 -mt-0.5" />
              </button>
            </div>
          )}

          {/* STEP 3: SUBMIT PAYMENT REFERENCE FOR HOST REVIEW */}
          {step === 3 && (
            <div className="bg-white rounded-panel border border-slate-200 p-6 sm:p-8 space-y-6 shadow-xl shadow-slate-200/50 animate-fade-in text-center">
              <div className="w-16 h-16 bg-blue-50 rounded-full flex items-center justify-center mx-auto mb-2">
                <QrCode className="w-8 h-8 text-blue-600" />
              </div>
              <h3 className="font-black text-2xl text-slate-900">Submit UTR for Host Review</h3>
              <p className="text-sm text-slate-600">The host checks the reference against their bank statement. Citiviser does not verify the transfer automatically. Your booking remains unconfirmed until the host confirms it.</p>
              
              <div className="text-left">
                <input
                  type="text"
                  value={utr}
                  maxLength={12}
                  inputMode="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="12-character reference"
                  onChange={e => setUtr(e.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase())}
                  className="w-full border-2 border-slate-200 rounded-2xl px-4 py-6 text-3xl font-mono font-black text-center tracking-[0.25em] outline-none focus:border-blue-600 bg-slate-50 focus:bg-white transition-all shadow-inner"
                />
                <p className={`text-xs font-black text-center mt-4 uppercase tracking-widest ${utr.length === 12 ? 'text-green-500' : 'text-slate-500'}`}>
                  {utr.length}/12 Characters Entered
                </p>
              </div>

              <button
                onClick={handleUTR}
                disabled={loading || utr.length !== 12}
                className="w-full py-5 bg-slate-900 text-white font-black rounded-xl shadow-lg hover:shadow-xl hover:-translate-y-1 active:scale-95 transition-all disabled:opacity-50 disabled:hover:translate-y-0 text-base"
              >
                {loading ? <Loader2 className="w-6 h-6 animate-spin mx-auto" /> : "Submit UTR for Host Review"}
              </button>
            </div>
          )}

        </div>
      </div>
    </>
  );
}
