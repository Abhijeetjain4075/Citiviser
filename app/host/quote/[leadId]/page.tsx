"use client";
// app/host/quote/[leadId]/page.tsx — Host Quote Gateway (Postgres-backed)
//
// SECURITY MODEL (v2 — Supabase-only):
//   • Lead + venue load from /api/host/quote-context (IDOR-protected: only
//     the venue owner may read a lead).
//   • Identity is ALWAYS the verified Supabase session — the legacy Firebase
//     phone-OTP anonymous flow (which let a browser assert venue ownership)
//     is retired. Quote submission never transfers venue ownership. Legacy
//     ownerless listings must pass the separate administrator evidence-review
//     claim workflow before they can accept quotes or bookings.
//   • Optional cover photos go to Cloudinary; this form does not collect or
//     verify identity/ownership documents.

// Historical v1 note (retired): quote links once included a direct
// claim-if-unclaimed path. That path has been removed. Quote access now
// requires the authenticated owner of a published listing; legacy claims
// are submitted separately and approved only through admin evidence review.

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { submitQuote } from "@/app/actions/booking";
import { useAuth } from "@/components/AuthProvider";
import { Suspense } from "react";
import LoginModal from "@/components/LoginModal";
import type { Lead, Venue } from "@/types";
import {
  Loader2, CheckCircle, ShieldAlert, IndianRupee,
  MapPin, Users, Calendar, Clock, PartyPopper, Shield, MoonStar,
} from "lucide-react";
import { formatINR } from "@/lib/utils";
import { formatStayRange } from "@/lib/stayBooking";

export default function HostQuoteGateway() {
  const params  = useParams<{ leadId: string }>();
  const leadId  = params?.leadId ?? "";
  const router  = useRouter();
  const { user: sessionUser, loading: authLoading } = useAuth();

  const [lead,    setLead]    = useState<Lead | null>(null);
  const [venue,   setVenue]   = useState<{ id: string; propertyName: string; city: string; status: string; listingType?: string | null; priceUnit?: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState("");
  const [showLogin, setShowLogin] = useState(false);
  const [gatewayStatus, setGatewayStatus] = useState<"open" | "expired" | "already_quoted" | "success">("open");

  // ── Quote form state ────────────────────────────────────────────────────────
  const [quoteAmount, setQuoteAmount] = useState("");
  // Stay terms: a per-night quote needs its unit, rate and mandatory fees.
  const [nightlyRate, setNightlyRate] = useState("");
  const [fees, setFees] = useState("");
  const [taxesIncluded, setTaxesIncluded] = useState(false);
  const [taxesNote, setTaxesNote] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const verifiedUser = sessionUser;
  const isStay = lead?.dateMode === "stay";
  const stayNights = lead?.stayNights ?? null;
  const computedTotal = isStay
    ? Math.round(((Number(nightlyRate) || 0) * (stayNights ?? 0) + (Number(fees) || 0)) * 100) / 100
    : Number(quoteAmount) || 0;

  // ── 1. Fetch lead + venue (server-verified: caller must own the venue) ─────
  useEffect(() => {
    if (!leadId) { setError("Invalid link."); setLoading(false); return; }
    if (authLoading) return;
    if (!sessionUser) { setLoading(false); return; }

    const fetchData = async () => {
      try {
        const res = await fetch(`/api/host/quote-context?leadId=${encodeURIComponent(leadId)}`, {
          credentials: "include",
        });
        if (res.status === 403) {
          setError("This inquiry is not for a venue you own.");
          setLoading(false);
          return;
        }
        if (!res.ok) {
          setError("This inquiry does not exist.");
          setLoading(false);
          return;
        }
        const { lead: fetchedLead, venue: fetchedVenue } = await res.json();

        const now = Date.now();
        const expiresAtMs = fetchedLead.expiresAt
          ? new Date(fetchedLead.expiresAt).getTime()
          : now + 86400000;

        if (now > expiresAtMs || fetchedLead.status === "expired" || fetchedLead.status === "rejected") {
          setGatewayStatus("expired"); setLoading(false); return;
        }
        if (fetchedLead.status !== "new" && fetchedLead.status !== "pinged") {
          setGatewayStatus("already_quoted"); setLoading(false); return;
        }

        setLead(fetchedLead as Lead);
        setVenue(fetchedVenue as Venue);
        setLoading(false);
      } catch {
        setError("Failed to load the inquiry. Please try again.");
        setLoading(false);
      }
    };

    fetchData();
  }, [leadId, sessionUser, authLoading]);

  // ── 2. Submit quote (Cloudinary upload + atomic server action) ─────────────
  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lead || !venue || !verifiedUser) return;

    if (isStay) {
      if (!stayNights || stayNights < 1) { setError("This stay has no valid night count. Ask the guest to submit a new request."); return; }
      if (!(Number(nightlyRate) > 0)) { setError("Enter a nightly rate above ₹0."); return; }
      if (computedTotal < 500) { setError("The quote total must be at least ₹500."); return; }
    } else if (isNaN(Number(quoteAmount)) || Number(quoteAmount) < 500) {
      setError("Minimum quote is ₹500.");
      return;
    }

    setIsSubmitting(true);
    setError("");

    try {
      const fd = new FormData();
      fd.append("leadId", lead.id);
      if (isStay) {
        fd.append("quoteUnit", "night");
        fd.append("nightlyRate", String(Number(nightlyRate)));
        fd.append("fees", String(Number(fees) || 0));
        fd.append("taxesIncluded", taxesIncluded ? "true" : "false");
        if (taxesNote.trim()) fd.append("taxesNote", taxesNote.trim());
      } else {
        fd.append("quoteUnit", "event");
        fd.append("hostQuoteAmount", String(Number(quoteAmount)));
      }

      const result = await submitQuote(fd);
      if (!result.success) throw new Error(result.error || "Failed to submit quote.");

      setGatewayStatus("success");
    } catch (err: unknown) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Failed to submit quote. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── Render: Loading ───────────────────────────────────────────────────────
  if (loading || authLoading) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-900">
      <Loader2 className="w-10 h-10 text-blue-500 animate-spin" />
    </div>
  );

  // ── Render: Error (authenticated wrong-venue 403 included — never render an empty form) ──
  if (error && (!lead || gatewayStatus === "open")) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5">
      <div className="bg-slate-800 p-8 rounded-3xl border border-red-500/30 text-center max-w-md w-full shadow-2xl">
        <ShieldAlert className="w-12 h-12 text-red-500 mx-auto mb-4" />
        <h2 className="text-xl font-black text-white mb-2">Access Denied</h2>
        <p className="text-slate-500 text-sm mb-6">{error}</p>
        <button onClick={() => router.push(verifiedUser ? "/host/bookings" : "/")} className="w-full py-4 bg-slate-700 text-white font-bold rounded-xl">{verifiedUser ? "Back to Bookings" : "Go to Homepage"}</button>
      </div>
    </div>
  );

  // ── Render: Expired ───────────────────────────────────────────────────────
  if (gatewayStatus === "expired") return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5 text-center">
      <Clock className="w-16 h-16 text-amber-500 mx-auto mb-6" />
      <h2 className="text-3xl font-black text-white mb-3">Lead Expired</h2>
      <p className="text-slate-500 text-sm max-w-md mx-auto mb-8">The timeframe to submit a quote for this guest has elapsed.</p>
      <button onClick={() => router.push("/host/bookings")} className="px-8 py-3 bg-slate-800 text-white font-bold rounded-xl border border-slate-700">Back to Bookings</button>
    </div>
  );

  // ── Render: Already quoted ─────────────────────────────────────────────────
  if (gatewayStatus === "already_quoted" || gatewayStatus === "success") return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5 text-center">
      <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-6" />
      <h2 className="text-3xl font-black text-white mb-3">Quote Submitted</h2>
      <p className="text-slate-500 text-sm max-w-md mx-auto mb-8">Your quote has been sent to the guest. If they submit a payment reference, check the transfer against your bank statement before confirming the booking.</p>
      <button onClick={() => router.push("/host/bookings")} className="px-8 py-3 bg-slate-800 text-white font-bold rounded-xl border border-slate-700">Back to Bookings</button>
    </div>
  );

  // ── Render: Login required ─────────────────────────────────────────────────
  if (!verifiedUser) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5">
      <Suspense fallback={null}><LoginModal open={showLogin} onClose={() => setShowLogin(false)} forceType="host" /></Suspense>
      <div className="bg-slate-800 p-8 rounded-3xl border border-blue-500/30 text-center max-w-md w-full shadow-2xl">
        <Shield className="w-12 h-12 text-blue-500 mx-auto mb-4" />
        <h2 className="text-xl font-black text-white mb-2">Host Login Required</h2>
        <p className="text-slate-500 text-sm mb-6">
          Sign in to access quotes for a published listing assigned to your account. To claim an existing property, use the Host Portal to submit a separate request for administrator review.
        </p>
        <button
          onClick={() => setShowLogin(true)}
          className="w-full py-4 bg-blue-600 text-white font-black rounded-xl shadow-lg"
        >
          Sign In
        </button>
      </div>
    </div>
  );

  // ── Render: Main quote form (auth verified) ───────────────────────────────
  return (
    <main className="min-h-screen bg-slate-900 py-10 px-4 sm:px-6 font-sans text-slate-100">
      <div className="max-w-2xl mx-auto space-y-8">
        <div className="text-center mb-10">
          <ShieldAlert className="w-10 h-10 text-blue-500 mx-auto mb-4" />
          <h1 className="text-3xl font-black text-white tracking-tight">Citiviser Host Portal</h1>
          <div className="flex items-center justify-center gap-2 mt-3">
            <span className="text-micro font-black text-green-400 uppercase tracking-widest bg-green-500/10 px-3 py-1 rounded-full border border-green-500/20">
              ✓ Signed in
            </span>
            <span className="text-micro font-black text-slate-500 uppercase tracking-widest bg-slate-800 px-3 py-1 rounded-full border border-slate-700">
              0% Commission
            </span>
          </div>

        </div>

        {lead && (
          <div className="bg-slate-800 rounded-3xl border border-slate-700 p-6 sm:p-8 shadow-2xl">
            <h2 className="text-xs font-black text-slate-500 mb-5 uppercase tracking-widest">Guest Requirements</h2>
            <div className="grid grid-cols-2 gap-6 bg-slate-900 p-6 rounded-2xl border border-slate-700/50">
              <div className="col-span-2 pb-4 border-b border-slate-800">
                <p className="text-micro font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-2"><PartyPopper className="w-3.5 h-3.5" /> Event Type</p>
                <p className="font-black text-blue-400 text-xl">{lead.eventType}</p>
              </div>
              <div>
                <p className="text-micro font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-2">
                  <Calendar className="w-3.5 h-3.5" /> {lead.dateMode === "stay" ? "Stay Dates" : "Event Date"}
                </p>
                <p className="font-black text-white text-lg">
                  {lead.dateMode === "stay" && lead.stayCheckOut
                    ? formatStayRange({ checkIn: lead.stayCheckIn ?? lead.eventDate, checkOut: lead.stayCheckOut, nights: lead.stayNights })
                    : lead.eventDate}
                </p>
                {lead.dateMode === "stay" && lead.stayNights ? (
                  <p className="text-micro font-bold text-slate-500 uppercase tracking-widest mt-1 flex items-center gap-1">
                    <MoonStar className="w-3 h-3" /> {lead.stayNights} night{lead.stayNights === 1 ? "" : "s"} · check-out day excluded
                  </p>
                ) : null}
              </div>
              <div>
                <p className="text-micro font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-2"><Users className="w-3.5 h-3.5" /> Guests</p>
                <p className="font-black text-white text-lg">{lead.guestCount}</p>
              </div>
              <div className="col-span-2 pt-4 border-t border-slate-800">
                <p className="text-micro font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-3"><MapPin className="w-3.5 h-3.5" /> Event Rules</p>
                <div className="flex flex-wrap gap-2">
                  {lead.message?.includes("DJ")      && <span className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-micro font-bold text-slate-300 uppercase tracking-wider">DJ Required</span>}
                  {lead.message?.includes("Alcohol")   && <span className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-micro font-bold text-slate-300 uppercase tracking-wider">Alcohol Served</span>}
                  {lead.message?.includes("Outside catering") && <span className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-micro font-bold text-slate-300 uppercase tracking-wider">Outside Catering</span>}
                  {!lead.message?.includes("DJ") && !lead.message?.includes("Alcohol") && !lead.message?.includes("Outside catering") && <span className="text-slate-500 text-micro font-bold uppercase tracking-wider">Standard Parameters</span>}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="bg-slate-800 rounded-panel border border-slate-700 p-6 sm:p-10 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-600 via-blue-400 to-transparent" />
          <form onSubmit={handleSubmitQuote} className="space-y-8">
            {isStay ? (
              <div className="space-y-5">
                <div className="space-y-3">
                  <label htmlFor="quote-nightly" className="text-xs font-black text-white uppercase tracking-widest flex items-center gap-2">
                    <IndianRupee className="w-4 h-4 text-blue-500" /> Nightly rate (₹ per night)
                  </label>
                  <div className="relative">
                    <span className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-500 font-black text-2xl">₹</span>
                    <input
                      id="quote-nightly" type="number" required min={1} step="0.01" inputMode="decimal"
                      value={nightlyRate}
                      onChange={e => setNightlyRate(e.target.value)}
                      className="w-full bg-slate-900 border-2 border-slate-700 rounded-2xl pl-12 pr-4 py-5 text-2xl font-black text-white outline-none focus:border-blue-500"
                      placeholder="e.g. 8500"
                    />
                  </div>
                </div>
                <div className="space-y-3">
                  <label htmlFor="quote-fees" className="text-xs font-black text-white uppercase tracking-widest flex items-center gap-2">
                    Mandatory fees for the whole stay (₹)
                  </label>
                  <input
                    id="quote-fees" type="number" min={0} step="0.01" inputMode="decimal"
                    value={fees}
                    onChange={e => setFees(e.target.value)}
                    className="w-full bg-slate-900 border-2 border-slate-700 rounded-2xl px-4 py-4 text-lg font-black text-white outline-none focus:border-blue-500"
                    placeholder="0 if none (cleaning, extra bed, permit)"
                  />
                  <p className="text-xs font-medium text-slate-400 leading-relaxed">Only mandatory fees. Anything optional is not part of this quote.</p>
                </div>
                <div className="space-y-2">
                  <label className="flex items-start gap-3 text-sm font-bold text-slate-200">
                    <input type="checkbox" checked={taxesIncluded} onChange={e => setTaxesIncluded(e.target.checked)} className="mt-0.5 w-4 h-4 accent-blue-500" />
                    Taxes are included in this total
                  </label>
                  <input
                    type="text" maxLength={300} value={taxesNote} onChange={e => setTaxesNote(e.target.value)}
                    aria-label="Tax note for the guest"
                    placeholder="If taxes are excluded or unknown, say so here (e.g. GST extra at 12%)"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-sm font-semibold text-white outline-none focus:border-blue-500"
                  />
                </div>
                <div className="bg-slate-900 rounded-2xl border border-slate-700 p-5 space-y-2" aria-live="polite">
                  <div className="flex justify-between text-xs font-bold text-slate-400">
                    <span>{formatINR(Number(nightlyRate) || 0)} × {stayNights ?? 0} night{stayNights === 1 ? "" : "s"}</span>
                    <span>{formatINR((Number(nightlyRate) || 0) * (stayNights ?? 0))}</span>
                  </div>
                  <div className="flex justify-between text-xs font-bold text-slate-400">
                    <span>Mandatory fees</span>
                    <span>{formatINR(Number(fees) || 0)}</span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-slate-700 text-base font-black text-white">
                    <span>Quote total</span>
                    <span>{formatINR(computedTotal)}</span>
                  </div>
                  <p className="text-micro font-bold text-slate-400">
                    {taxesIncluded ? "Taxes included." : "Taxes are excluded or unknown. Guest should assume they are extra."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <label className="text-xs font-black text-white uppercase tracking-widest flex items-center gap-2">
                  <IndianRupee className="w-4 h-4 text-blue-500" /> Your Total Quote (₹)
                </label>
                <div className="relative">
                  <span className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-500 font-black text-2xl">₹</span>
                  <input
                    type="number" required min={500} inputMode="numeric"
                    value={quoteAmount}
                    onChange={e => setQuoteAmount(e.target.value)}
                    className="w-full bg-slate-900 border-2 border-slate-700 rounded-2xl pl-12 pr-4 py-5 text-2xl font-black text-white outline-none focus:border-blue-500"
                    placeholder="e.g. 150000"
                  />
                </div>
                <p className="text-xs font-medium text-slate-400">This is the whole event price. The guest pays 20% as an advance directly to you.</p>
              </div>
            )}
            {error && (
              <div role="alert" className="bg-red-500/10 border border-red-500/20 text-red-400 px-4 py-4 rounded-xl text-xs font-bold text-center">{error}</div>
            )}
            <button
              type="submit" disabled={isSubmitting}
              className="w-full py-6 bg-blue-600 hover:bg-blue-500 text-white text-base font-black uppercase tracking-widest rounded-xl shadow-[0_8px_30px_rgba(37,99,235,0.3)] transition-all active:scale-95 flex items-center justify-center gap-3 disabled:opacity-50"
            >
              {isSubmitting ? <><Loader2 className="w-6 h-6 animate-spin" /> Submitting...</> : "Submit Quote"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
