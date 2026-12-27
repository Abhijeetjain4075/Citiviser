"use client";

// app/guest/page.tsx
// ARCHITECTURE: Digital Ticket Vault, Strict Schema Sync, Zero Layout Shift

import { Suspense, useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { useRealtimeBookings } from "@/hooks/useRealtime";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { cancelBooking, completeBooking } from "@/app/actions/booking";
import { formatDate, formatINR, todayIST } from "@/lib/utils";
import { formatStayRange } from "@/lib/stayBooking";
import {
  bookingStatusLabel,
  deriveRefundState,
  guestCancellationOpen,
  paymentStateNow,
  refundLineApplies,
  PAYMENT_STATE_LABELS,
} from "@/lib/paymentState";
import type { Booking } from "@/types";
import LoginModal from "@/components/LoginModal";
import Image from "next/image";
import { Calendar, MapPin, Clock, ShieldCheck, Ticket, AlertCircle } from "lucide-react";

// 🌟 STRICT TYPING: Mapped to the God-Level BookingStatus enum
const STATUS_STYLES: Record<string, string> = {
  slot_locked:    "bg-slate-100 text-slate-600 border-slate-200",
  pending_utr:    "bg-amber-50 text-amber-700 border-amber-200",
  utr_submitted:  "bg-blue/10 text-blue border-blue/20",
  confirmed:      "bg-green-50 text-green-700 border-green-200",
  completed:      "bg-emerald-50 text-emerald-800 border-emerald-200",
  cancelled:      "bg-red-50 text-red-600 border-red-200",
  refunded:       "bg-purple-50 text-purple-700 border-purple-200",
};

// What the guest sees about money is derived from stored evidence only.
// "Refund due" is a policy calculation; "Refund reported by host" is the
// host's own statement. Neither is proof that a bank transfer happened.
function refundLine(b: Booking): string | null {
  // A live or completed booking has no refund question.
  if (!refundLineApplies(b.status)) return null;
  const refund = deriveRefundState(b);
  if (refund.state === "legacy_admin_record") {
    const amount = refund.legacyAmount != null
      ? `₹${refund.legacyAmount.toLocaleString("en-IN")}`
      : "a refund";
    const dated = refund.legacyRecordedAt ? ` on ${formatDate(refund.legacyRecordedAt)}` : "";
    return `Past admin note: ${amount} was recorded as a refund${dated}. Citiviser could not verify this refund, and the host has not reported sending it.`;
  }
  if (refund.state === "refund_reported_by_host") {
    return refund.partial
      ? `Host reports sending ₹${refund.reportedAmount?.toLocaleString("en-IN")} of ₹${refund.dueAmount.toLocaleString("en-IN")} due. Citiviser has not verified it.`
      : `Host reports sending ₹${refund.reportedAmount?.toLocaleString("en-IN")}. Citiviser has not verified it.`;
  }
  if (refund.state === "refund_due") {
    return `Refund due from host: ₹${refund.dueAmount.toLocaleString("en-IN")}. The host has not reported sending it.`;
  }
  if (refund.state === "no_refund_due") return "No refund due under the policy.";
  return null;
}

export default function GuestPage() {
  const { user, loading: authLoading } = useAuth();
  
  // Custom Hook fetches live data where guestUid == user.uid
  const { bookings, loading } = useRealtimeBookings(user?.uid ?? null, "guest");
  
  const [showLogin, setShowLogin]           = useState(false);
  const [cancelling, setCancelling]         = useState<string | null>(null);
  const [filter, setFilter]                 = useState("all");
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  useEscapeKey(!!confirmCancelId && !cancelling, () => setConfirmCancelId(null));
  const [cancelError, setCancelError]       = useState("");
  const [cancelInfo, setCancelInfo]         = useState("");
  const [actionError, setActionError]       = useState("");
  const [completing, setCompleting]         = useState<string | null>(null);
  // One retry key per cancellation attempt: a network retry returns the
  // original result instead of failing with "already cancelled".
  const cancelKeyRef = useRef<string | null>(null);
  const today = todayIST();

  const needsLogin = !authLoading && !user;

  const handleCancel = (bookingId: string) => {
    setCancelError("");
    setCancelInfo("");
    cancelKeyRef.current = crypto.randomUUID();
    setConfirmCancelId(bookingId);
  };

  const doComplete = async (bookingId: string) => {
    setCompleting(bookingId);
    setActionError("");
    const fd = new FormData();
    fd.append("bookingId", bookingId);
    const res = await completeBooking(fd);
    if (res.success) {
      setCancelInfo("Booking marked complete. Thank you.");
      setConfirmCancelId(null);
    } else {
      setActionError(res.error ?? "Could not complete this booking.");
    }
    setCompleting(null);
  };

  const doCancel = async () => {
    if (!user || !confirmCancelId) return;
    setCancelling(confirmCancelId);
    setCancelError("");

    const fd = new FormData();
    fd.append("bookingId", confirmCancelId);
    fd.append("idempotencyKey", cancelKeyRef.current ?? crypto.randomUUID());
    
    const res = await cancelBooking(fd);
    if (res.success) {
      const info = res.data;
      if (!info?.paymentVerified) {
        setCancelInfo("Cancelled. No payment is verified on this booking. If you transferred money to the host, contact them and your UPI provider about any refund.");
      } else if (info?.refundDueAmount > 0) {
        setCancelInfo(`Cancelled. Under the policy, the host owes ₹${Number(info.refundDueAmount).toLocaleString("en-IN")} off-platform. The host has not reported sending it, and Citiviser has not sent this refund${info.payee ? `; contact the host at ${info.payee}` : "; contact the host"}.`);
      } else {
        setCancelInfo("Cancelled. Under the current policy, no refund amount is due for this cancellation. Citiviser does not hold or return funds.");
      }
      setConfirmCancelId(null); // The realtime listener will instantly update the UI
      cancelKeyRef.current = null;
    } else {
      // Keep the key: a retry of the same attempt must remain idempotent.
      setCancelError(res.error ?? "Cancellation failed. Please try again.");
    }
    setCancelling(null);
  };

  const filtered = filter === "all" ? bookings : bookings.filter(b => b.status === filter);

  useEffect(() => {
    if (!cancelInfo) return;
    const t = setTimeout(() => setCancelInfo(""), 8000);
    return () => clearTimeout(t);
  }, [cancelInfo]);

  // 🔒 AUTH GUARD
  const cancelToast = cancelInfo ? (
    <div className="fixed bottom-6 left-1/2 z-toast -translate-x-1/2 rounded-2xl bg-slate-900 px-5 py-3 text-sm font-bold text-white shadow-2xl" role="status">
      {cancelInfo}
    </div>
  ) : null;

  if (needsLogin) return (
    <>
      <Suspense fallback={null}><LoginModal open={showLogin} onClose={() => setShowLogin(false)} /></Suspense>
      {cancelToast}
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center bg-white p-10 rounded-panel border border-slate-200 shadow-sm max-w-md w-full mx-4">
          <div className="w-20 h-20 bg-blue/10 rounded-full flex items-center justify-center mx-auto mb-6">
            <Ticket className="w-10 h-10 text-blue" />
          </div>
          <h2 className="font-black text-2xl text-slate-900 mb-2">Access Your Tickets</h2>
          <p className="text-slate-500 text-sm mb-8">Sign in to view your upcoming events, verify payments, and manage bookings.</p>
          <button onClick={() => setShowLogin(true)} className="w-full py-4 bg-blue text-white font-black rounded-xl shadow-blue hover:-translate-y-1 active:scale-95 transition-all">
            Secure Sign In
          </button>
        </div>
      </div>
    </>
  );
              return (
    <>
      <Suspense fallback={null}><LoginModal open={showLogin} onClose={() => setShowLogin(false)} /></Suspense>

      {/* 🛑 SECURE CANCELLATION MODAL */}
      {confirmCancelId && (
        <div 
          className="fixed inset-0 z-modal bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget && !cancelling) setConfirmCancelId(null); }}
        >
          <div className="bg-white rounded-panel w-full max-w-md p-8 shadow-2xl animate-fade-in">
            <div className="text-center mb-6">
              <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-4">
                <AlertCircle className="w-8 h-8 text-red-500" />
              </div>
              <h3 className="font-black text-2xl text-slate-900 mb-2">Cancel Booking?</h3>
              <p className="text-sm font-medium text-slate-500">This action is permanent and cannot be reversed.</p>
            </div>
            
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 text-xs font-semibold text-amber-900 space-y-2">
              <p className="font-black text-sm uppercase tracking-widest text-amber-700 mb-3">Standard Refund Policy</p>
              <p className="flex justify-between border-b border-amber-200/50 pb-1"><span>72+ hours before event:</span> <span>50% Advance</span></p>
              <p className="flex justify-between border-b border-amber-200/50 pb-1"><span>24–72 hours before event:</span> <span>25% Advance</span></p>
              <p className="flex justify-between"><span>Less than 24 hours:</span> <span className="text-red-600 font-black">No Refund</span></p>
              <p className="pt-2 text-micro font-medium text-amber-800">Date-only bookings count as same-day 23:59 IST. Refunds are settled off-platform directly by the host via UPI.</p>
            </div>

            {cancelError && (
              <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl text-sm font-bold text-red-600 text-center animate-pulse">
                ⚠️ {cancelError}
              </div>
            )}

            <div className="flex gap-3">
              <button 
                onClick={() => setConfirmCancelId(null)}
                className="flex-1 py-4 border-2 border-slate-200 rounded-xl font-black text-slate-600 hover:border-slate-300 transition-all"
              >
                Keep It
              </button>
              <button 
                onClick={doCancel} 
                disabled={!!cancelling}
                className="flex-[1.5] py-4 bg-red-500 text-white font-black rounded-xl hover:-translate-y-1 transition-all disabled:opacity-50 disabled:hover:translate-y-0 shadow-[0_8px_20px_rgba(239,68,68,0.3)]"
              >
                {cancelling ? "Processing…" : "Yes, Cancel"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="min-h-screen bg-slate-50 pb-20">
        {/* PREMIUM HEADER */}
        <div className="bg-gradient-to-b from-blue to-[#083d75] pt-12 pb-16 rounded-b-[2.5rem] shadow-lg">
          <div className="container max-w-5xl mx-auto px-5">
            <h1 className="font-black text-3xl md:text-5xl text-white tracking-tight">My Tickets</h1>
            <p className="text-white/80 font-medium mt-2 text-sm md:text-base">Manage your booking requests, host responses, and status.</p>
          </div>
        </div>

        <div className="container max-w-5xl mx-auto px-5 -mt-8">
          
          {/* FILTER TABS */}
          <div role="tablist" aria-label="Filter bookings" className="flex overflow-x-auto hide-scrollbar gap-2 mb-8 bg-white p-2 rounded-2xl shadow-sm border border-slate-100">
            {[["all","All Tickets"], ["utr_submitted","Pending Host"], ["confirmed","Confirmed"], ["completed","Past Events"], ["cancelled","Cancelled"]].map(([val, label])=>(
              <button
                key={val}
                role="tab"
                aria-selected={filter === val}
                onClick={() => setFilter(val)}
                className={`px-5 py-2.5 rounded-xl text-sm font-black whitespace-nowrap transition-all ${
                  filter === val ? "bg-slate-900 text-white shadow-md" : "text-slate-500 hover:bg-slate-100"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
                    {/* LOADING SKELETON (Zero Layout Shift) */}
          {loading ? (
            <div className="space-y-6">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="bg-white rounded-3xl border border-slate-100 p-6 flex flex-col md:flex-row gap-6 shadow-sm">
                  <div className="w-full md:w-48 h-32 bg-slate-100 rounded-2xl animate-pulse flex-shrink-0" />
                  <div className="flex-1 space-y-4">
                    <div className="h-6 bg-slate-100 rounded-md w-1/2 animate-pulse" />
                    <div className="h-4 bg-slate-100 rounded-md w-1/3 animate-pulse" />
                    <div className="h-10 bg-slate-50 rounded-xl w-full animate-pulse mt-4" />
                  </div>
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            
            /* EMPTY STATE */
            <div className="bg-white rounded-panel border border-slate-100 text-center py-24 shadow-sm">
              <Ticket className="w-16 h-16 text-slate-200 mx-auto mb-4" />
              <h3 className="font-black text-2xl text-slate-900 mb-2">No tickets found</h3>
              <p className="text-slate-500 text-sm mb-8 font-medium">You don&apos;t have any bookings in this category.</p>
              <Link href="/venues" className="px-8 py-4 bg-blue text-white font-black rounded-xl shadow-blue hover:-translate-y-1 active:scale-95 transition-all">
                Explore Venues
              </Link>
            </div>
            
          ) : (
            
            /* 🌟 THE DIGITAL TICKET VAULT */
            <div className="space-y-6">
              {filtered.map(b => {
                // One refund line per card, gated by status.
                const line = refundLine(b);
                return (
                <div key={b.id} className="bg-white rounded-panel border border-slate-200 overflow-hidden shadow-[0_10px_40px_rgba(0,0,0,0.04)] flex flex-col md:flex-row hover:border-blue/30 transition-colors">
                  
                  {/* TICKET LEFT: Image & Core Details */}
                  <div className="flex-1 p-6 sm:p-8 flex flex-col sm:flex-row gap-6">
                    {b.venueImage && (
                      <div className="relative w-full sm:w-32 h-48 sm:h-32 rounded-2xl overflow-hidden flex-shrink-0 shadow-inner">
                        <Image src={b.venueImage} alt={b.venueName} fill className="object-cover" sizes="(max-width: 640px) 100vw, 128px" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0 flex flex-col justify-center">
                      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
                        <h3 className="font-black text-xl text-slate-900 truncate">{b.venueName}</h3>
                        <span className={`text-micro font-black uppercase tracking-widest px-3 py-1.5 rounded-lg border ${STATUS_STYLES[b.status] || "bg-slate-50 text-slate-500"}`}>
                          {bookingStatusLabel(b)}
                        </span>
                      </div>
                      
                      <div className="grid grid-cols-2 gap-4 text-sm font-semibold text-slate-600 mb-4">
                        <div className="flex items-center gap-2">
                          <Calendar className="w-4 h-4 text-blue" />
                          {b.checkoutDate
                            ? formatStayRange({ checkIn: b.eventDate, checkOut: b.checkoutDate, nights: b.nights })
                            : b.eventDate}
                        </div>
                        <div className="flex items-center gap-2"><Clock className="w-4 h-4 text-blue" /> {b.timeSlot || "Confirm time with host"}</div>
                        <div className="flex items-center gap-2 col-span-2"><MapPin className="w-4 h-4 text-blue" /> {b.venueCity}</div>
                      </div>
                      
                      {b.utr && (
                        <p className="text-micro font-bold text-slate-500 uppercase tracking-widest flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-green-500" /> {PAYMENT_STATE_LABELS[paymentStateNow(b)]}: <span className="font-mono text-slate-700 bg-slate-100 px-2 py-0.5 rounded">{b.utr}</span>
                        </p>
                      )}
                      {line && (
                        <p className="text-micro font-bold text-purple-700 mt-1">{line}</p>
                      )}
                    </div>
                  </div>

                  {/* TICKET RIGHT (THE STUB): Financials & Actions */}
                  <div className="w-full md:w-72 bg-slate-50 p-6 sm:p-8 border-t md:border-t-0 md:border-l border-dashed border-slate-300 flex flex-col justify-center relative">
                    {/* Decorative cutouts for ticket effect */}
                    <div className="hidden md:block absolute -left-3 top-[-12px] w-6 h-6 bg-slate-50 rounded-full border-b border-r border-slate-300 rotate-45" />
                    <div className="hidden md:block absolute -left-3 bottom-[-12px] w-6 h-6 bg-slate-50 rounded-full border-t border-r border-slate-300 -rotate-45" />
                    
                    <div className="space-y-3 mb-6">
                      <div className="flex justify-between items-center text-sm font-bold text-slate-500">
                        <span>Quote total</span>
                        <span className="text-slate-900">{formatINR(b.totalAmount)}</span>
                      </div>
                      <div className="flex justify-between items-center text-sm font-bold text-slate-500">
                        <span>{b.utrVerified ? "Advance confirmed by host" : b.utr ? "Advance claimed by guest (not confirmed)" : "Quoted advance"}</span>
                        <span className={`${b.utrVerified ? "text-green-700 bg-green-50" : "text-amber-700 bg-amber-50"} px-2 py-0.5 rounded`}>{formatINR(b.advanceAmount)}</span>
                      </div>
                      <div className="flex justify-between items-center pt-3 border-t border-slate-200">
                        <span className="text-xs font-black uppercase tracking-widest text-slate-500">Remaining under quote</span>
                        {/* 🌟 CRITICAL BUSINESS FIX: Strictly displays Balance Amount */}
                        <span className="text-lg font-black text-ember">{formatINR(b.balanceAmount || (b.totalAmount - b.advanceAmount))}</span>
                      </div>
                    </div>

                    {guestCancellationOpen(b) && (
                      <button 
                        onClick={() => handleCancel(b.id)} 
                        disabled={cancelling === b.id}
                        className="w-full py-3.5 border-2 border-slate-200 bg-white rounded-xl text-xs font-black uppercase tracking-widest text-slate-600 hover:border-red-200 hover:text-red-600 hover:bg-red-50 transition-all disabled:opacity-50"
                      >
                        {cancelling === b.id ? "Processing…" : "Cancel Ticket"}
                      </button>
                    )}
                    {b.status === "confirmed" && (b.checkoutDate ?? b.eventDate) < today && (
                      <button
                        onClick={() => doComplete(b.id)}
                        disabled={completing === b.id}
                        className="w-full py-3.5 mt-2 border-2 border-emerald-200 bg-white rounded-xl text-xs font-black uppercase tracking-widest text-emerald-700 hover:bg-emerald-50 transition-all disabled:opacity-50"
                      >
                        {completing === b.id ? "Processing…" : "Event happened — mark complete"}
                      </button>
                    )}
                    {actionError && (
                      <p role="alert" className="mt-2 text-micro font-bold text-red-600 text-center">{actionError}</p>
                    )}
                  </div>

                </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
