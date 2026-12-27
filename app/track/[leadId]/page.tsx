// app/track/[leadId]/page.tsx — Guest inquiry tracker.
//
// REWIRE: was a client component listening to Firestore onSnapshot behind a
// mandatory login (both dead post-migration). Now a server component that
// reads the lead directly from Postgres. The 120-bit random lead ID acts as
// a capability token, so guests can track their inquiry without an account.

import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ShieldCheck, Clock, CheckCircle2, ArrowRight, AlertTriangle, XCircle, Search } from "lucide-react";
import { getLead } from "@/db/repo/bookings";
import { formatStayRange } from "@/lib/stayBooking";
import { formatINR } from "@/lib/utils";
import TrackRefreshButton from "@/components/TrackRefreshButton";
import type { Lead } from "@/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Track Your Request | Citiviser",
  robots: { index: false, follow: false },
};

function getProgressLevel(status: string): number {
  switch (status) {
    case "new":         return 1;
    case "pinged":      return 2;
    case "quoted":      return 3;
    case "pending_utr": return 4;
    case "accepted":
    case "paid":
    case "confirmed":   return 5;
    case "rejected":
    case "expired":     return -1;
    default:            return 0;
  }
}

export default async function GuestTrackingPortal({
  params,
}: {
  params: Promise<{ leadId: string }>;
}) {
  const { leadId } = await params;
  if (!leadId || leadId.length > 80) notFound();

  const lead = (await getLead(leadId)) as unknown as Lead | null;
  if (!lead) notFound();

  const level = getProgressLevel(lead.status);
  const shortId = lead.id.split("_")[2]?.toUpperCase() ?? lead.id.slice(-8).toUpperCase();
  const quoteAmount = Number(lead.hostQuoteAmount ?? 0);

  return (
    <main className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6 font-sans">
      <div className="max-w-2xl mx-auto space-y-6">

        <div className="text-center mb-8">
          <ShieldCheck className="w-12 h-12 text-[#0A4D92] mx-auto mb-3" strokeWidth={1.5} aria-hidden="true" />
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">Request Tracker</h1>
          <p className="text-xs font-bold text-slate-500 mt-2 uppercase tracking-widest">
            Reference: {shortId}
          </p>
          {level >= 0 && (
            <div className="mt-4 flex flex-col items-center gap-2">
              <TrackRefreshButton />
              {lead.expiresAt && (lead.status === "quoted" || lead.status === "pending_utr") && (
                <p className="text-micro font-bold text-amber-700">
                  Quote expires {new Date(lead.expiresAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} — complete payment before expiry.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Request context */}
        <section aria-labelledby="ctx-heading" className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
          <h2 id="ctx-heading" className="text-xs font-black text-slate-500 mb-4 uppercase tracking-widest border-b border-slate-100 pb-3">Your Request</h2>
          <dl className="grid grid-cols-2 gap-5 text-sm">
            <div>
              <dt className="text-micro font-black text-slate-500 uppercase tracking-widest mb-1">Venue</dt>
              <dd className="font-bold text-slate-900 truncate">{lead.venueName || "Selected venue"}</dd>
            </div>
            <div>
              <dt className="text-micro font-black text-slate-500 uppercase tracking-widest mb-1">
                {lead.dateMode === "stay" ? "Stay Dates" : "Event Date"}
              </dt>
              <dd className="font-bold text-slate-900">
                {lead.dateMode === "stay" && lead.stayCheckOut
                  ? formatStayRange({ checkIn: lead.stayCheckIn ?? lead.eventDate, checkOut: lead.stayCheckOut, nights: lead.stayNights })
                  : lead.eventDate}
              </dd>
            </div>
            <div>
              <dt className="text-micro font-black text-slate-500 uppercase tracking-widest mb-1">Guests</dt>
              <dd className="font-bold text-slate-900">{lead.guestCount}</dd>
            </div>
            <div>
              <dt className="text-micro font-black text-slate-500 uppercase tracking-widest mb-1">Status</dt>
              <dd className={`font-black uppercase tracking-wider text-micro ${level === -1 ? "text-red-600" : "text-[#0A4D92]"}`}>
                {String(lead.status).replace("_", " ")}
              </dd>
            </div>
          </dl>
        </section>

        {/* Timeline */}
        <section aria-labelledby="tl-heading" className="bg-white rounded-[1.75rem] border border-slate-200 p-6 sm:p-10 shadow-[0_16px_48px_rgba(15,23,42,0.06)]">
          <h2 id="tl-heading" className="sr-only">Booking progress timeline</h2>

          {level === -1 ? (
            <div className="text-center py-6">
              <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-4">
                <XCircle className="w-8 h-8 text-red-500" aria-hidden="true" />
              </div>
              <h3 className="font-black text-xl text-slate-900 mb-2">Venue Unavailable</h3>
              <p className="text-sm font-medium text-slate-600 leading-relaxed mb-6 max-w-md mx-auto">
                The host is fully booked for your requested date, or this request has expired. Browse other venues and send a new request in seconds.
              </p>
              <Link
                href="/venues"
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 py-4 px-8 bg-gradient-to-r from-[#0A4D92] to-[#083d75] text-white text-sm font-black rounded-2xl shadow-lg shadow-[#0A4D92]/25 transition-all hover:-translate-y-0.5"
              >
                <Search className="w-4 h-4" /> Browse Alternative Venues
              </Link>
            </div>
          ) : (
            <ol className="space-y-10">
              {/* Step 1 — logged */}
              <li className="flex gap-5">
                <div className="flex flex-col items-center">
                  <span className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${level >= 1 ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-500"}`}>
                    <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <span className={`w-0.5 h-full my-2 ${level >= 2 ? "bg-emerald-500" : "bg-slate-100"}`} aria-hidden="true" />
                </div>
                <div className="pb-4">
                  <h3 className={`font-black text-lg ${level >= 1 ? "text-slate-900" : "text-slate-500"}`}>Request Logged</h3>
                  <p className="text-sm font-medium text-slate-500 mt-1 leading-relaxed">Your request is saved. The host may review it and send a quote; response times vary.</p>
                </div>
              </li>

              {/* Step 2 — routing */}
              <li className="flex gap-5">
                <div className="flex flex-col items-center">
                  <span className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${level >= 2 ? "bg-emerald-500 text-white" : "bg-[#0A4D92]/10 text-[#0A4D92]"}`}>
                    {level >= 2 ? <CheckCircle2 className="w-5 h-5" aria-hidden="true" /> : <Clock className="w-5 h-5 animate-pulse" aria-hidden="true" />}
                  </span>
                  <span className={`w-0.5 h-full my-2 ${level >= 3 ? "bg-emerald-500" : "bg-slate-100"}`} aria-hidden="true" />
                </div>
                <div className="pb-4">
                  <h3 className={`font-black text-lg ${level >= 2 ? "text-slate-900" : "text-[#0A4D92]"}`}>Host Notified</h3>
                  <p className="text-sm font-medium text-slate-500 mt-1 leading-relaxed">The host has been notified in the platform and may respond with a quote.</p>
                </div>
              </li>

              {/* Step 3 — quote */}
              <li className="flex gap-5">
                <div className="flex flex-col items-center">
                  <span className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${level >= 3 ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-300"}`}>
                    {level === 3 ? <AlertTriangle className="w-5 h-5" aria-hidden="true" /> : <CheckCircle2 className="w-5 h-5" aria-hidden="true" />}
                  </span>
                  <span className={`w-0.5 h-full my-2 ${level >= 4 ? "bg-emerald-500" : "bg-slate-100"}`} aria-hidden="true" />
                </div>
                <div className="pb-4 w-full">
                  <h3 className={`font-black text-lg ${level >= 3 ? "text-slate-900" : "text-slate-500"}`}>Quote Ready</h3>
                  {level === 3 && quoteAmount > 0 ? (
                    <div className="mt-4 bg-[#0A4D92]/[0.04] border border-[#0A4D92]/20 p-5 rounded-2xl w-full">
                      <p className="text-sm font-bold text-[#0A4D92] mb-2">The host sent a verified quote for your dates.</p>
                      <p className="text-3xl font-black text-gray-900 tracking-tight mb-1">
                        ₹{quoteAmount.toLocaleString("en-IN")}
                        <span className="text-sm text-slate-500 font-bold"> total · pay 20% advance to confirm</span>
                      </p>
                      {lead.dateMode === "stay" && lead.quoteNightlyRate ? (
                        <p className="text-micro font-bold text-slate-600 mb-4">
                          {formatINR(Number(lead.quoteNightlyRate))} × {lead.quoteNights ?? lead.stayNights} night{lead.quoteNights === 1 ? "" : "s"}
                          {Number(lead.quoteFees ?? 0) > 0 ? ` + ${formatINR(Number(lead.quoteFees))} mandatory fees` : ""}
                          {lead.quoteTaxesIncluded ? " · taxes included" : " · taxes not included or unknown"}
                        </p>
                      ) : null}
                      <Link
                        href={`/booking/${lead.venueId}?leadId=${lead.id}`}
                        className="inline-flex w-full items-center justify-center gap-2 py-4 bg-gradient-to-r from-[#0A4D92] to-[#083d75] text-white text-base font-black rounded-xl shadow-lg shadow-[#0A4D92]/25 transition-all hover:-translate-y-0.5"
                      >
                        Review &amp; Secure Booking <ArrowRight className="w-5 h-5" aria-hidden="true" />
                      </Link>
                    </div>
                  ) : (
                    <p className="text-sm font-medium text-slate-500 mt-1 leading-relaxed">Awaiting final pricing from the host — usually within a few hours.</p>
                  )}
                </div>
              </li>

              {/* Step 4 — payment */}
              <li className="flex gap-5">
                <div className="flex flex-col items-center">
                  <span className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${level >= 4 ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-300"}`}>
                    {level === 4 ? <Clock className="w-5 h-5 animate-pulse" aria-hidden="true" /> : <CheckCircle2 className="w-5 h-5" aria-hidden="true" />}
                  </span>
                </div>
                <div>
                  <h3 className={`font-black text-lg ${level >= 4 ? "text-slate-900" : "text-slate-500"}`}>Payment &amp; Confirmation</h3>
                  {level === 4 && (
                    <p className="text-sm font-medium text-amber-600 mt-1 leading-relaxed">
                      UTR submitted — the host is checking their own bank statement. A submitted UTR is not proof of payment. The host has not confirmed yet.
                    </p>
                  )}
                  {level >= 5 && (
                    <p className="text-sm font-bold text-emerald-700 mt-1">Payment confirmed by host. If the exact event time is not shown, agree it directly with the host.</p>
                  )}
                  {level < 4 && (
                    <p className="text-sm font-medium text-slate-500 mt-1 leading-relaxed">Pay the 20% advance via UPI once you accept the quote.</p>
                  )}
                </div>
              </li>
            </ol>
          )}
        </section>
      </div>
    </main>
  );
}
