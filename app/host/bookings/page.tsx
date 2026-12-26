"use client";

/**
 * CITIVISER | HOST BOOKING MANAGEMENT
 * Guest-to-host transfers are checked by the host; Citiviser does not process payments.
 */

import { Suspense, useState }               from "react";
import Link                                  from "next/link";
import { useAuth }                           from "@/components/AuthProvider";
import { useRealtimeBookings }               from "@/hooks/useRealtime";
import { confirmBooking, hostCancelBooking, hostRejectBooking, hostReportRefund } from "@/app/actions/booking";
import { bookingStatusLabel, canReportRefund, deriveRefundState } from "@/lib/paymentState";
import { formatINR, formatDate }             from "@/lib/utils";
import { formatStayRange }                    from "@/lib/stayBooking";
import LoginModal                            from "@/components/LoginModal";
import RejectUTRModal                        from "@/components/RejectUTRModal";
import { toast }                             from "@/components/Toast";
import { useEscapeKey }                      from "@/hooks/useEscapeKey";

import {
  Calendar, Phone, TrendingUp, ChevronRight, Search,
  FileText, CheckCircle2, Clock, XCircle, RefreshCw, ShieldCheck, ShieldAlert
} from "lucide-react";


const STATUS_STYLES: Record<string, string> = {
  slot_locked:   "bg-slate-100 text-slate-700 border-slate-200",
  pending_utr:   "bg-amber-50 text-amber-700 border-amber-200",
  utr_submitted: "bg-[#0A4D92]/10 text-[#0A4D92] border-[#0A4D92]/20",
  confirmed:     "bg-green-50 text-green-700 border-green-200",
  completed:     "bg-emerald-50 text-emerald-700 border-emerald-200",
  cancelled:     "bg-red-50 text-red-700 border-red-200",
  refunded:      "bg-purple-50 text-purple-700 border-purple-200",
};

const STATUS_ICONS: Record<string, React.ReactNode> = {
  slot_locked:   <Clock className="w-3.5 h-3.5" />,
  pending_utr:   <Clock className="w-3.5 h-3.5" />,
  utr_submitted: <RefreshCw className="w-3.5 h-3.5 animate-spin-slow" />,
  confirmed:     <CheckCircle2 className="w-3.5 h-3.5" />,
  completed:     <CheckCircle2 className="w-3.5 h-3.5" />,
  cancelled:     <XCircle className="w-3.5 h-3.5" />,
  refunded:      <RefreshCw className="w-3.5 h-3.5" />,
};

const STATUS_LABELS: Record<string, string> = {
  slot_locked:   "Awaiting Host Check",
  pending_utr:   "Awaiting Guest Payment",
  utr_submitted: "Check Transfer & Confirm",
  confirmed:     "Confirmed",
  completed:     "Completed",
  cancelled:     "Cancelled",
  refunded:      "Cancelled — legacy refund record",
};
export default function HostBookingsPage() {
  const { user, loading: authLoading } = useAuth();
  const { bookings, loading }          = useRealtimeBookings(user?.uid ?? null, "host");
  
  const [showLogin, setShowLogin]   = useState(false);
  const [filter, setFilter]         = useState("all");
  const [selectedId, setSelectedId] = useState<string | null>(null); // 🌟 FIX: Store ID, not object
  const [processing, setProcessing] = useState<string | null>(null); 
  // Host-side cancellation needs a written reason (obligation record).
  const [cancelReason, setCancelReason] = useState("");
  const [refundNote, setRefundNote] = useState("");
  // Host attestation: confirmation is a bank-statement decision, not a click.
  const [statementChecked, setStatementChecked] = useState(false);

  const needsLogin = !authLoading && !user;
  
  // 🌟 FIX: Dynamic resolution guarantees the modal data is never stale
  const activeBooking = selectedId ? bookings.find(b => b.id === selectedId) : null;
  useEscapeKey(!!activeBooking, () => setSelectedId(null));
  const filtered = filter === "all" ? bookings : bookings.filter(b => b.status === filter);

  // Booking quote totals, not received revenue or payment-settlement data.
  // Number() because numeric columns arrive as strings — plain + would
  // concatenate ("0100000200000").
  const confirmedQuoteTotal = bookings.filter(b => ["confirmed","completed"].includes(b.status)).reduce((s, b) => s + Number(b.totalAmount || 0), 0);
  const confirmedCount = bookings.filter(b => b.status === "confirmed").length;
  const pendingCount   = bookings.filter(b => b.status === "utr_submitted").length;

  // ── THE LEDGER ACTION ENGINE ──
  const handleConfirmUTR = async (id: string) => {
    if (!user) return;
    setProcessing(`confirm-${id}`);
    const fd = new FormData();
    fd.append("bookingId", id);
    fd.append("statementChecked", statementChecked ? "true" : "false");
    // SECURITY: hostUid is not sent — the server derives identity from the
    // verified session (requireAuth) and checks booking ownership there.

    const result = await confirmBooking(fd);
    if (!result.success) {
      toast.error(result.error || "Failed to confirm booking.");
    } else {
      toast.success("Booking confirmed! The guest has been notified.");
    }
    setProcessing(null);
  };

  // UTR rejection is a destructive, money-adjacent action — confirmed via
  // the custom RejectUTRModal (was: native confirm(), blocking + unstyled).
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const activeRejectBooking = rejectTargetId ? bookings.find(b => b.id === rejectTargetId) : null;
  useEscapeKey(!!activeRejectBooking, () => setRejectTargetId(null));

  const handleRejectUTRConfirmed = async (id: string, reason: string) => {
    if (!user) return;

    setProcessing(`reject-${id}`);
    const fd = new FormData();
    fd.append("bookingId", id);
    if (reason) fd.append("reason", reason);

    // FIX: previously this called cancelBooking(), which verifies the caller
    // is the *guest* (booking.guestUid === guestUid) — so the reject button
    // silently failed with "Unauthorised action." every time. hostRejectBooking
    // is the host-side counterpart: verifies booking.ownerUid === caller,
    // transitions to cancelled, burns the UTR ledger entry, and notifies
    // the guest.
    const result = await hostRejectBooking(fd);
    if (!result.success) {
      toast.error(result.error || "Failed to reject UTR.");
    } else {
      toast.success("UTR rejected. The slot is released and the guest has been notified.");
    }
    setProcessing(null);
    setRejectTargetId(null);
    setSelectedId(null);
  };

  const handleHostCancel = async (id: string) => {
    if (!user) return;
    setProcessing(`host-cancel-${id}`);
    const fd = new FormData();
    fd.append("bookingId", id);
    fd.append("reason", cancelReason);
    const result = await hostCancelBooking(fd);
    if (!result.success) {
      toast.error(result.error || "Cancellation failed.");
    } else {
      toast.success("Booking cancelled. The full advance is now recorded as a refund due from you.");
      setCancelReason("");
    }
    setProcessing(null);
  };

  const handleReportRefund = async (id: string, dueAmount: number) => {
    if (!user) return;
    setProcessing(`refund-${id}`);
    const fd = new FormData();
    fd.append("bookingId", id);
    fd.append("amount", String(dueAmount));
    fd.append("note", refundNote);
    const result = await hostReportRefund(fd);
    if (!result.success) {
      toast.error(result.error || "Refund report failed.");
    } else {
      toast.success("Refund report recorded. Citiviser relays your statement; it does not verify the transfer.");
      setRefundNote("");
    }
    setProcessing(null);
  };

  if (needsLogin) return (
    <>
      <Suspense fallback={null}><LoginModal open={showLogin} onClose={() => setShowLogin(false)} /></Suspense>
      <div className="min-h-[80vh] flex flex-col items-center justify-center bg-slate-50/50 px-4">
        <div className="text-center max-w-md mx-auto p-8 bg-white rounded-panel shadow-xl border border-slate-100">
          <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-6">
            <FileText className="w-10 h-10 text-slate-300" />
          </div>
          <h2 className="font-display font-black text-2xl text-slate-900 mb-2">Host Booking Access</h2>
          <p className="text-slate-500 font-medium mb-8">Sign in to review booking requests, respond to guests, and check any submitted UTR against your bank statement.</p>
          <button 
            onClick={() => setShowLogin(true)} 
            className="w-full py-4 bg-[#0A4D92] text-white font-black rounded-xl hover:-translate-y-1 shadow-lg hover:shadow-[#0A4D92]/20 transition-all"
          >
            Sign In
          </button>
        </div>
      </div>
    </>
  );
    return (
    <main className="min-h-screen bg-slate-50/50 pb-20">
      <Suspense fallback={null}><LoginModal open={showLogin} onClose={() => setShowLogin(false)} /></Suspense>

      {/* ── 1. BOOKING DETAIL MODAL (The Ledger Inspector) ── */}
      {activeBooking && (
        <div 
          className="fixed inset-0 z-modal bg-[#0b1120]/80 backdrop-blur-md flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget) setSelectedId(null); }}
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-panel w-full max-w-lg shadow-2xl animate-fade-in overflow-hidden border border-slate-200 flex flex-col max-h-[90vh]">
            
            <div className="p-5 md:p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50 shrink-0">
              <div>
                <h3 className="font-display font-black text-2xl text-slate-900 tracking-tight">Booking Details</h3>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mt-1">ID: {activeBooking.id.slice(0, 8).toUpperCase()}</p>
              </div>
              <button 
                onClick={() => setSelectedId(null)} 
                className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center font-bold text-slate-500 hover:text-slate-900 hover:border-slate-300 transition-all"
                aria-label="Close details"
              >
                ✕
              </button>
            </div>

            <div className="p-5 md:p-6 space-y-6 overflow-y-auto">
              {/* Status Banner */}
              <div className={`flex items-center justify-between p-4 rounded-xl border ${STATUS_STYLES[activeBooking.status]}`}>
                <div className="flex items-center gap-2">
                  {STATUS_ICONS[activeBooking.status]}
                  <span className="font-black text-sm uppercase tracking-widest">{bookingStatusLabel(activeBooking)}</span>
                </div>
                <span className="text-xs font-bold opacity-80">{formatDate(activeBooking.createdAt)}</span>
              </div>

              {/* ACTION REQUIRED MODULE (The Missing P2P Link) */}
              {activeBooking.status === "utr_submitted" && (
                <div className="p-5 bg-blue/5 border border-blue/20 rounded-2xl">
                  <div className="flex gap-3 items-start mb-4">
                    <ShieldCheck className="w-6 h-6 text-blue shrink-0 mt-0.5" />
                    <div>
                      <p className="text-base font-black text-slate-900 mb-1">Check the transfer in your bank</p>
                      <p className="text-sm font-medium text-slate-600 leading-relaxed">
                        The guest says they sent <span className="font-black text-slate-900">{formatINR(activeBooking.advanceAmount)}</span>. Check your bank statement for the transfer and compare UTR <span className="font-mono font-black bg-slate-200 px-1 rounded text-slate-800">{activeBooking.utr}</span>. A submitted UTR alone is not proof of payment; confirm the booking only after checking your account.
                      </p>
                    </div>
                  </div>
                  <label className="flex items-start gap-2 text-xs font-bold text-slate-700 mb-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={statementChecked}
                      onChange={(e) => setStatementChecked(e.target.checked)}
                      className="mt-0.5 h-4 w-4"
                    />
                    I checked my own bank statement and can see this transfer.
                  </label>
                  <div className="flex gap-3">
                    <button 
                      onClick={() => setRejectTargetId(activeBooking.id)}
                      disabled={!!processing}
                      className="flex-1 py-3 bg-white border-2 border-red-100 text-red-600 font-black rounded-xl hover:bg-red-50 transition-all active:scale-95 disabled:opacity-50"
                    >
                      {processing === `reject-${activeBooking.id}` ? "Processing…" : "Reject & Cancel"}
                    </button>
                    <button 
                      onClick={() => handleConfirmUTR(activeBooking.id)}
                      disabled={!!processing || !statementChecked}
                      className="flex-[2] py-3 bg-green-500 text-white font-black rounded-xl shadow-[0_8px_20px_rgba(34,197,94,0.3)] hover:-translate-y-0.5 active:scale-95 transition-all disabled:opacity-50"
                    >
                      {processing === `confirm-${activeBooking.id}` ? "Confirming…" : "✓ Confirm Booking"}
                    </button>
                  </div>
                </div>
              )}

              {/* Data Grid */}
              <div className="bg-slate-50 rounded-2xl p-5 border border-slate-100 space-y-4 text-sm">
                {[
                  ["Asset Name",    activeBooking.venueName],
                  ["Client Name",   activeBooking.guestName],
                  ["Contact",       `${activeBooking.guestPhone} | ${activeBooking.guestEmail}`],
                  [activeBooking.checkoutDate ? "Stay Dates" : "Event Date",
                    activeBooking.checkoutDate
                      ? formatStayRange({ checkIn: activeBooking.eventDate, checkOut: activeBooking.checkoutDate, nights: activeBooking.nights })
                      : `${activeBooking.eventDate} (${activeBooking.timeSlot})`],
                  ["Logistics",     `${activeBooking.guestCount} Guests | ${activeBooking.eventType}`],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between items-start gap-4 py-2 border-b border-slate-200/60 last:border-0 last:pb-0">
                    <span className="text-slate-500 font-bold text-xs uppercase tracking-widest shrink-0 mt-0.5">{label}</span>
                    <span className="font-semibold text-slate-900 text-right">{value}</span>
                  </div>
                ))}
              </div>

              {/* Financials */}
              <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-lg">
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-4 border-b border-slate-700 pb-2">Quote and payment details</h4>
                <div className="space-y-3 mb-4">
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-300">Host quote total</span>
                    <span className="font-bold">{formatINR(activeBooking.totalAmount)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-300">Calculated advance amount (20%)</span>
                    <span className="font-bold text-green-400">{formatINR(activeBooking.advanceAmount)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-300">Taxes in the quote</span>
                    <span className="font-bold">{activeBooking.taxesIncluded ? "Included" : "Not included — confirm with guest"}</span>
                  </div>
                  <div className="flex justify-between text-sm border-t border-slate-700 pt-3">
                    <span className="font-bold text-white">Remaining quoted amount</span>
                    <span className="font-black text-amber-400">{formatINR(activeBooking.balanceAmount || (activeBooking.totalAmount - activeBooking.advanceAmount))}</span>
                  </div>
                </div>
                <div className="bg-slate-800 rounded-xl p-3 flex justify-between items-center border border-slate-700">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-widest">Client UTR</span>
                  <span className="font-mono font-black text-white bg-slate-700 px-2 py-1 rounded">{activeBooking.utr || "PENDING"}</span>
                </div>
              </div>

              {/* Host cancellation obligation: recorded, never executed by Citiviser. */}
              {activeBooking.status === "confirmed" && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-900 space-y-2">
                  <p className="font-black text-xs uppercase tracking-widest text-amber-700">Cancel this booking?</p>
                  <p className="font-medium leading-relaxed">
                    If you cancel, the whole confirmed advance ({formatINR(activeBooking.advanceAmount)}) is due back to the guest.
                    Citiviser cannot send it and does not verify it. You must report the refund after you send it.
                  </p>
                  <input
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    maxLength={300}
                    placeholder="Reason for cancelling (required)"
                    aria-label="Reason for cancelling this booking"
                    className="w-full border border-amber-300 bg-white rounded-lg p-2 text-sm"
                  />
                  <button
                    onClick={() => handleHostCancel(activeBooking.id)}
                    disabled={!!processing || cancelReason.trim().length < 3}
                    className="w-full py-2.5 bg-amber-600 text-white font-black rounded-xl disabled:opacity-50"
                  >
                    {processing === `host-cancel-${activeBooking.id}` ? "Cancelling…" : "Cancel booking and record full refund due"}
                  </button>
                </div>
              )}

              {/* Refund evidence: due amount is a calculation; reported amount is the host's statement. */}
              {/* The old `refunded` row shows its record as an unverified past admin note. */}
              {(() => {
                const refund = deriveRefundState(activeBooking);
                if (refund.state === "legacy_admin_record") {
                  const dated = refund.legacyRecordedAt ? ` on ${formatDate(refund.legacyRecordedAt)}` : "";
                  return (
                    <div className="p-4 bg-slate-100 border border-slate-300 rounded-xl text-sm text-slate-800 space-y-2">
                      <p className="font-black text-xs uppercase tracking-widest text-slate-600">Past admin note — not verified</p>
                      <p className="font-medium leading-relaxed">
                        {refund.legacyAmount != null
                          ? `An administrator recorded ${formatINR(refund.legacyAmount)} as refunded${dated}.`
                          : `An administrator recorded a refund${dated}.`}
                        {" "}There is no host evidence and no bank proof, so Citiviser does not count this as a sent refund.
                        {" "}If you sent money back, this record cannot be changed here; contact support.
                      </p>
                    </div>
                  );
                }
                if (!((activeBooking.status === "cancelled" || activeBooking.status === "refunded") && activeBooking.utrVerified)) {
                  return null;
                }
                return (
                  <div className="p-4 bg-purple-50 border border-purple-200 rounded-xl text-sm text-purple-900 space-y-2">
                    <p className="font-black text-xs uppercase tracking-widest text-purple-700">Refund record</p>
                    {refund.state === "refund_reported_by_host" ? (
                      <p className="font-medium leading-relaxed">
                        You reported sending {formatINR(refund.reportedAmount ?? 0)} on {formatDate(activeBooking.refundReportedAt)}.
                        {refund.partial ? ` This is less than the ${formatINR(refund.dueAmount)} due under the policy.` : ""}
                        {" "}Citiviser relays your report and does not verify the transfer.
                      </p>
                    ) : refund.state === "no_refund_due" || !canReportRefund(refund) ? (
                      <p className="font-medium leading-relaxed">
                        No refund is due under the policy, so there is nothing to report.
                        {" "}Citiviser does not send or verify refunds.
                      </p>
                    ) : (
                      <>
                        <p className="font-medium leading-relaxed">
                          Policy refund due from you: <span className="font-black">{formatINR(refund.dueAmount)}</span>.
                          This is a calculation, not a payment you made. Send it in your own UPI app, then record it here.
                          Do not enter bank credentials or upload screenshots.
                        </p>
                        <input
                          value={refundNote}
                          onChange={(e) => setRefundNote(e.target.value)}
                          maxLength={200}
                          placeholder="Optional note, e.g. refund reference last 4 digits"
                          aria-label="Refund note"
                          className="w-full border border-purple-300 bg-white rounded-lg p-2 text-sm"
                        />
                        <button
                          onClick={() => handleReportRefund(activeBooking.id, refund.dueAmount)}
                          disabled={!!processing}
                          className="w-full py-2.5 bg-purple-700 text-white font-black rounded-xl disabled:opacity-50"
                        >
                          {processing === `refund-${activeBooking.id}` ? "Recording…" : "Report refund sent"}
                        </button>
                      </>
                    )}
                  </div>
                );
              })()}

              {activeBooking.specialRequests && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-sm text-amber-900">
                  <span className="font-black text-xs uppercase tracking-widest block mb-1 text-amber-700">Client Note:</span>
                  <p className="font-medium">{activeBooking.specialRequests}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── 1b. UTR REJECTION CONFIRM MODAL (custom, replaces native confirm) ── */}
      {activeRejectBooking && (
        <div
          className="fixed inset-0 z-modal bg-[#0b1120]/80 backdrop-blur-md flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget) setRejectTargetId(null); }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-utr-title"
        >
          <div className="bg-white rounded-panel w-full max-w-md shadow-2xl animate-fade-in overflow-hidden border border-red-100">
            <div className="p-6 space-y-5">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 bg-red-50 rounded-full flex items-center justify-center flex-shrink-0">
                  <ShieldAlert className="w-6 h-6 text-red-500" />
                </div>
                <div>
                  <h3 id="reject-utr-title" className="font-black text-xl text-slate-900">Reject this UTR?</h3>
                  <p className="text-sm text-slate-500 leading-relaxed mt-1">
                    This cancels <span className="font-bold text-slate-700">{activeRejectBooking.guestName}</span>&apos;s booking for{" "}
                    <span className="font-bold text-slate-700">{activeRejectBooking.venueName}</span> on{" "}
                    <span className="font-bold text-slate-700">{activeRejectBooking.eventDate}</span>. The slot is released and the
                    UTR <span className="font-mono text-xs">{activeRejectBooking.utr}</span> is permanently burned — it can never be reused.
                  </p>
                </div>
              </div>

              <RejectUTRModal
                onCancel={() => setRejectTargetId(null)}
                onConfirm={(reason: string) => handleRejectUTRConfirmed(activeRejectBooking.id, reason)}
                processing={processing === `reject-${activeRejectBooking.id}`}
              />
            </div>
          </div>
        </div>
      )}

                        {/* ── 2. SAAS DASHBOARD (The Hub) ── */}
      <div className="bg-[#0b1120] py-16 md:py-20 relative overflow-hidden border-b border-white/10">
                <div className="container px-5 mx-auto max-w-page relative z-10">
          <div className="flex items-center gap-2 mb-4">
            <Link href="/host" className="text-slate-500 hover:text-white text-xs font-bold uppercase tracking-widest transition-colors">Host Portal</Link>
            <ChevronRight className="w-3 h-3 text-slate-600" />
            <span className="text-white text-xs font-bold uppercase tracking-widest">Bookings</span>
          </div>
          <h1 className="font-display font-black text-4xl md:text-5xl text-white tracking-tight mb-4">Booking Dashboard</h1>
          <p className="text-slate-500 text-sm md:text-base max-w-2xl font-medium leading-relaxed mb-10">
            Manage guest booking requests and host-confirmed bookings. Guests pay you directly; check any submitted UTR against your bank statement before confirming.
          </p>

          {/* Quick Stats Grid (CRO) */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: "Booking Requests", value: bookings.length, icon: <FileText className="w-5 h-5 text-blue-400" /> },
              { label: "Host-confirmed", value: confirmedCount,  icon: <CheckCircle2 className="w-5 h-5 text-green-400" /> },
              { label: "Action Required",  value: pendingCount,    icon: <RefreshCw className="w-5 h-5 text-amber-400" /> },
              { label: "Confirmed quote total", value: formatINR(confirmedQuoteTotal), icon: <TrendingUp className="w-5 h-5 text-emerald-400" />, highlight: true },
            ].map((s, idx) => (
              <div key={idx} className={`bg-white/5 border border-white/10 rounded-card p-5 backdrop-blur-md hover:bg-white/10 transition-colors ${s.highlight ? 'bg-gradient-to-br from-[#0A4D92]/40 to-transparent border-[#0A4D92]/30' : ''}`}>
                <div className="flex flex-col gap-3">
                  <div className="bg-white/10 w-fit p-2.5 rounded-xl">{s.icon}</div>
                  <div>
                    <p className="text-white/60 text-micro font-black uppercase tracking-widest mb-1">{s.label}</p>
                    <div className={`font-display font-black tracking-tight ${s.highlight ? 'text-2xl md:text-3xl text-white' : 'text-xl md:text-2xl text-white/90'}`}>
                      {s.value}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="container px-5 mx-auto max-w-page py-10">
        
        {/* Filter Tabs (VSO) */}
        <div className="flex flex-wrap gap-2 mb-8 border-b border-slate-200 pb-6" aria-label="Filter bookings by status">
          {[
            ["all",          "All Requests"],
            ["utr_submitted","Host Check Needed"],
            ["confirmed",    "Confirmed"],
            ["completed",    "Completed"],
            ["cancelled",    "Cancelled"],
          ].map(([val, label]) => (
            <button 
              key={val} 
              onClick={() => setFilter(val)}
              aria-selected={filter === val}
              className={`px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${filter === val ? "bg-[#0A4D92] text-white shadow-lg shadow-[#0A4D92]/20" : "bg-white border border-slate-200 text-slate-500 hover:border-[#0A4D92] hover:text-[#0A4D92]"}`}
            >
              {label}
              {val === "utr_submitted" && pendingCount > 0 && (
                <span className="ml-2 bg-red-500 text-white text-micro px-2 py-0.5 rounded-md shadow-sm">{pendingCount}</span>
              )}
            </button>
          ))}
        </div>

        {/* Data List */}
        {loading ? (
          <div className="space-y-4">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="bg-white rounded-card border border-slate-100 p-6 shadow-sm">
                <div className="flex justify-between mb-4">
                  <div className="animate-pulse bg-slate-100 h-6 w-1/4 rounded-md" />
                  <div className="animate-pulse bg-slate-100 h-6 w-24 rounded-full" />
                </div>
                <div className="grid grid-cols-4 gap-4">
                  <div className="animate-pulse bg-slate-100 h-4 w-full rounded" />
                  <div className="animate-pulse bg-slate-100 h-4 w-full rounded" />
                  <div className="animate-pulse bg-slate-100 h-4 w-full rounded" />
                  <div className="animate-pulse bg-slate-100 h-4 w-full rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-24 bg-white rounded-[2.5rem] border-2 border-dashed border-slate-200 px-6">
            <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-6">
              <Search className="w-8 h-8 text-slate-300" />
            </div>
            <h3 className="font-display font-black text-2xl text-slate-900 mb-2 tracking-tight">No Results Found</h3>
            <p className="text-slate-500 font-medium max-w-sm mx-auto">
              {filter === "all" ? "You have no booking requests yet." : `No bookings match the '${STATUS_LABELS[filter] || filter}' filter criteria.`}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filtered.map(b => (
              <div
                key={b.id}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelectedId(b.id); } }}
                className="bg-white rounded-card border border-slate-100 p-6 hover:shadow-xl hover:border-blue/20 transition-all cursor-pointer group flex flex-col md:flex-row gap-6 md:items-center justify-between relative overflow-hidden"
                onClick={() => setSelectedId(b.id)} // 🌟 FIX: Storing just the ID
              >
                {/* Vertical Status Accent Line */}
                <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${STATUS_STYLES[b.status].split(' ')[0]}`} />

                {/* Left: Identity & Asset */}
                <div className="flex-1 pl-2">
                  <div className="flex items-center gap-3 mb-1">
                    <h3 className="font-black text-lg text-slate-900 tracking-tight group-hover:text-[#0A4D92] transition-colors">{b.guestName}</h3>
                    <span className={`flex items-center gap-1.5 text-micro font-black uppercase tracking-widest px-2.5 py-1 rounded-md border ${STATUS_STYLES[b.status]}`}>
                      {STATUS_ICONS[b.status]} {bookingStatusLabel(b)}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">{b.venueName}</p>
                </div>

                {/* Middle: Logistics Grid */}
                <div className="flex-1 grid grid-cols-2 gap-y-4 gap-x-6">
                  <div>
                    <p className="text-micro font-bold text-slate-500 uppercase tracking-widest mb-1">
                      {b.checkoutDate ? "Stay Dates" : "Event Date"}
                    </p>
                    <p className="text-sm font-semibold text-slate-700 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-500" />
                      {b.checkoutDate
                        ? formatStayRange({ checkIn: b.eventDate, checkOut: b.checkoutDate, nights: b.nights })
                        : b.eventDate}
                    </p>
                  </div>
                  <div>
                    <p className="text-micro font-bold text-slate-500 uppercase tracking-widest mb-1">Contact</p>
                    <p className="text-sm font-semibold text-slate-700 flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 text-slate-500" /> {b.guestPhone}</p>
                  </div>
                </div>

                {/* Right: Financials */}
                <div className="flex-1 flex flex-col md:items-end justify-center border-t md:border-t-0 border-slate-100 pt-4 md:pt-0">
                  <p className="text-micro font-bold text-slate-500 uppercase tracking-widest mb-1">Host quote total</p>
                  <span className="font-black text-xl text-slate-900 tracking-tight">{formatINR(b.totalAmount)}</span>
                  
                  {b.utr && (
                    <div className="mt-2 flex items-center gap-2">
                      <span className="text-micro font-bold text-slate-500 uppercase tracking-widest">UTR:</span>
                      <span className="font-mono font-black text-xs text-slate-700 bg-slate-100 px-2 py-0.5 rounded">{b.utr}</span>
                      {b.status === "utr_submitted" && (
                        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shadow-[0_0_8px_rgba(245,158,11,0.5)]" />
                      )}
                    </div>
                  )}
                </div>

                {/* Hover affordance */}
                <div className="hidden md:flex items-center justify-center w-10 h-10 rounded-full bg-slate-50 group-hover:bg-[#0A4D92]/5 transition-colors shrink-0">
                  <ChevronRight className="w-5 h-5 text-slate-500 group-hover:text-[#0A4D92]" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
        }

