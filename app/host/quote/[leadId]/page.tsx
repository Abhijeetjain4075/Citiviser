"use client";
// app/host/quote/[leadId]/page.tsx — Host Quote Gateway (Postgres-backed)
//
// SECURITY MODEL (v2 — Supabase-only):
//   • Lead + venue load from /api/host/quote-context (IDOR-protected: only
//     the venue owner may read a lead).
//   • Identity is ALWAYS the verified Supabase session.
//   • Venue claims are submitted only through the dedicated, rate-limited
//     host claim workflow and remain pending until admin moderation approves.
//   • This quote form contains no ownership or payout-account mutation fields.

// NEW SECURITY ARCHITECTURE (v1 context, preserved for history):
//   → Host receives secure link with leadId → hosted page loads lead+venue
//   → Requires Supabase login and an approved venue owner match
//   → Server action validates ownership, quote amount and lead state.

import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { submitQuote } from "@/app/actions/booking";
import { useAuth, type AppUser } from "@/components/AuthProvider";
import LoginModal from "@/components/LoginModal";
import type { Lead, Venue } from "@/types";
import {
  Loader2, CheckCircle, ShieldAlert, IndianRupee,
  MapPin, Users, Calendar, Clock, PartyPopper, Shield,
} from "lucide-react";

export default function HostQuoteGateway() {
  const params  = useParams<{ leadId: string }>();
  const leadId  = params?.leadId ?? "";
  const router  = useRouter();
  const { user: sessionUser, loading: authLoading } = useAuth();

  const [lead,    setLead]    = useState<Lead | null>(null);
  const [venue,   setVenue]   = useState<Venue | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState("");
  const [showLogin, setShowLogin] = useState(false);
  const [gatewayStatus, setGatewayStatus] = useState<"open" | "expired" | "already_quoted" | "closed" | "success">("open");
  const [claimUrl, setClaimUrl] = useState<string | null>(null);

  // ── Quote form state ────────────────────────────────────────────────────────
  const [quoteAmount,   setQuoteAmount]   = useState("");
  const [isSubmitting,  setIsSubmitting]  = useState(false);

  const verifiedUser: AppUser | null = sessionUser;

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
        const responseBody = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(
            typeof responseBody?.error === "string"
              ? responseBody.error
              : (res.status === 403 ? "This inquiry is not for an approved listing you own." : "This inquiry could not be loaded."),
          );
          if (
            typeof responseBody?.claimUrl === "string" &&
            responseBody.claimUrl.startsWith("/host?claimId=")
          ) setClaimUrl(responseBody.claimUrl);
          setLoading(false);
          return;
        }
        const { lead: fetchedLead, venue: fetchedVenue } = responseBody;

        const now = Date.now();
        const expiresAtMs = fetchedLead.expiresAt
          ? new Date(fetchedLead.expiresAt).getTime()
          : now + 86400000;

        if (now > expiresAtMs || fetchedLead.status === "expired" || fetchedLead.status === "rejected") {
          setGatewayStatus("expired"); setLoading(false); return;
        }
        if (fetchedLead.status === "quoted" || fetchedLead.status === "pending_utr" || fetchedLead.status === "utr_submitted" || fetchedLead.status === "confirmed") {
          setGatewayStatus("already_quoted"); setLoading(false); return;
        }
        if (fetchedLead.status !== "new" && fetchedLead.status !== "pinged") {
          setGatewayStatus("closed"); setLoading(false); return;
        }

        setLead(fetchedLead as Lead);
        setVenue(fetchedVenue as Venue);
        setLoading(false);
      } catch (err: any) {
        setError("Failed to load the inquiry. Please try again.");
        setLoading(false);
      }
    };

    fetchData();
  }, [leadId, sessionUser, authLoading]);

  // ── 2. Submit quote (server-validated and atomic) ─────────────────────────
  const handleSubmitQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lead || !venue || !verifiedUser) return;

    const numericQuote = Number(quoteAmount);
    if (!Number.isFinite(numericQuote) || numericQuote < 500 || numericQuote > 10000000) {
      setError("Enter a valid quote between ₹500 and ₹1,00,00,000.");
      return;
    }

    setIsSubmitting(true);
    setError("");

    try {
      const fd = new FormData();
      fd.append("leadId", lead.id);
      fd.append("hostQuoteAmount", String(numericQuote));
      fd.append("timeSlot", lead.timeSlot || "TBD");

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
        <p className="text-slate-400 text-sm mb-6">{error}</p>
        {claimUrl && (
          <button
            onClick={() => router.push(claimUrl)}
            className="mb-3 w-full rounded-xl bg-blue-600 py-4 font-black text-white"
          >
            Open the host claim form
          </button>
        )}
        <button onClick={() => router.push(verifiedUser ? "/host/bookings" : "/")} className="w-full py-4 bg-slate-700 text-white font-bold rounded-xl">{verifiedUser ? "Back to Bookings" : "Go to Homepage"}</button>
      </div>
    </div>
  );

  // ── Render: Expired ───────────────────────────────────────────────────────
  if (gatewayStatus === "expired") return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5 text-center">
      <Clock className="w-16 h-16 text-amber-500 mx-auto mb-6" />
      <h2 className="text-3xl font-black text-white mb-3">Lead Expired</h2>
      <p className="text-slate-400 text-sm max-w-md mx-auto mb-8">The timeframe to submit a quote for this guest has elapsed.</p>
      <button onClick={() => router.push("/host/bookings")} className="px-8 py-3 bg-slate-800 text-white font-bold rounded-xl border border-slate-700">Back to Bookings</button>
    </div>
  );

  // ── Render: Already quoted ─────────────────────────────────────────────────
  if (gatewayStatus === "closed") return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5 text-center">
      <ShieldAlert className="w-16 h-16 text-amber-500 mx-auto mb-6" />
      <h2 className="text-3xl font-black text-white mb-3">Inquiry no longer available</h2>
      <p className="text-slate-400 text-sm max-w-md mx-auto mb-8">This inquiry is no longer open for a new quote. Check your host dashboard for its current status.</p>
      <button onClick={() => router.push("/host/bookings")} className="px-8 py-3 bg-slate-800 text-white font-bold rounded-xl border border-slate-700">Back to Bookings</button>
    </div>
  );

  if (gatewayStatus === "already_quoted" || gatewayStatus === "success") return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5 text-center">
      <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-6" />
      <h2 className="text-3xl font-black text-white mb-3">{gatewayStatus === "success" ? "Quote Submitted" : "Quote Already Submitted"}</h2>
      <p className="text-slate-400 text-sm max-w-md mx-auto mb-8">{gatewayStatus === "success" ? "Your quote has been sent to the guest. Verify any payment reference against your bank statement before confirming the booking." : "A quote has already been submitted for this inquiry. Check the host dashboard for its current status."}</p>
      <button onClick={() => router.push("/host/bookings")} className="px-8 py-3 bg-slate-800 text-white font-bold rounded-xl border border-slate-700">Back to Bookings</button>
    </div>
  );

  // ── Render: Login required ─────────────────────────────────────────────────
  if (!verifiedUser) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-900 p-5">
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} forceType="host" />
      <div className="bg-slate-800 p-8 rounded-3xl border border-blue-500/30 text-center max-w-md w-full shadow-2xl">
        <Shield className="w-12 h-12 text-blue-500 mx-auto mb-4" />
        <h2 className="text-xl font-black text-white mb-2">Host Login Required</h2>
        <p className="text-slate-400 text-sm mb-6">
          Sign in with your verified host account to submit a quote for an approved listing.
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
            <span className="text-[10px] font-black text-green-400 uppercase tracking-widest bg-green-500/10 px-3 py-1 rounded-full border border-green-500/20">
              ✓ Signed in
            </span>
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest bg-slate-800 px-3 py-1 rounded-full border border-slate-700">
              0% Commission
            </span>
          </div>
        </div>

        {lead && (
          <div className="bg-slate-800 rounded-3xl border border-slate-700 p-6 sm:p-8 shadow-2xl">
            <h2 className="text-xs font-black text-slate-400 mb-5 uppercase tracking-widest">Guest Requirements</h2>
            <div className="grid grid-cols-2 gap-6 bg-slate-900 p-6 rounded-2xl border border-slate-700/50">
              <div className="col-span-2 pb-4 border-b border-slate-800">
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-2"><PartyPopper className="w-3.5 h-3.5" /> Event Type</p>
                <p className="font-black text-blue-400 text-xl">{lead.eventType}</p>
              </div>
              <div>
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-2"><Calendar className="w-3.5 h-3.5" /> {lead.checkoutDate ? "Stay Dates" : "Event Date"}</p>
                <p className="font-black text-white text-lg">{lead.checkoutDate ? lead.eventDate + " – " + lead.checkoutDate : lead.eventDate}</p>
              </div>
              <div>
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-2"><Users className="w-3.5 h-3.5" /> Guests</p>
                <p className="font-black text-white text-lg">{lead.guestCount}</p>
              </div>
              <div className="col-span-2 pt-4 border-t border-slate-800">
                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest flex items-center gap-1.5 mb-3"><MapPin className="w-3.5 h-3.5" /> Event Rules</p>
                <div className="flex flex-wrap gap-2">
                  {(lead as any).message?.includes("DJ")      && <span className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-300 uppercase tracking-wider">DJ Required</span>}
                  {(lead as any).message?.includes("Alcohol")   && <span className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-300 uppercase tracking-wider">Alcohol Served</span>}
                  {(lead as any).message?.includes("Outside catering") && <span className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-300 uppercase tracking-wider">Outside Catering</span>}
                  {!(lead as any).message?.includes("DJ") && !(lead as any).message?.includes("Alcohol") && !(lead as any).message?.includes("Outside catering") && <span className="text-slate-500 text-[11px] font-bold uppercase tracking-wider">Standard Parameters</span>}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="bg-slate-800 rounded-[2rem] border border-slate-700 p-6 sm:p-10 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-600 via-blue-400 to-transparent" />
          <form onSubmit={handleSubmitQuote} className="space-y-8">
            <div className="space-y-3">
              <label className="text-xs font-black text-white uppercase tracking-widest flex items-center gap-2">
                <IndianRupee className="w-4 h-4 text-blue-500" /> Your Total Quote (₹)
              </label>
              <div className="relative">
                <span className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400 font-black text-2xl">₹</span>
                <input
                  type="number" required min={500} inputMode="numeric"
                  value={quoteAmount}
                  onChange={e => setQuoteAmount(e.target.value)}
                  className="w-full bg-slate-900 border-2 border-slate-700 rounded-2xl pl-12 pr-4 py-5 text-2xl font-black text-white outline-none focus:border-blue-500"
                  placeholder="e.g. 150000"
                />
              </div>
            </div>
            {error && (
              <div className="bg-red-500/10 border border-red-500/20 text-red-400 px-4 py-4 rounded-xl text-xs font-bold text-center">{error}</div>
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
