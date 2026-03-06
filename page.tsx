"use client";
import { useState, useEffect, useCallback } from "react";
import { collection, query, where, getDocs, orderBy } from "firebase/firestore";
import { db }                      from "@/lib/firebase";
import { useAuth }                 from "@/components/AuthProvider";
import { cancelBooking }           from "@/app/actions/booking";
import type { Booking }            from "@/types";
import { formatINR, formatDate }   from "@/lib/utils";
import LoginModal                  from "@/components/LoginModal";
import Image from "next/image";
import { Calendar, MapPin, Clock } from "lucide-react";

const STATUS_STYLES: Record<string, string> = {
  slot_locked:    "bg-slate-100 text-slate-600",
  pending_utr:    "bg-amber-50 text-amber-700",
  utr_submitted:  "bg-blue-soft text-blue",
  confirmed:      "bg-green-50 text-green-700",
  completed:      "bg-green-100 text-green-800",
  cancelled:      "bg-red-50 text-red-600",
  refunded:       "bg-purple-50 text-purple-700",
};

const STATUS_LABELS: Record<string, string> = {
  slot_locked:    "⏳ Slot Locked",
  pending_utr:    "⏳ Awaiting Payment",
  utr_submitted:  "🔄 UTR Submitted",
  confirmed:      "✅ Confirmed",
  completed:      "🎉 Completed",
  cancelled:      "❌ Cancelled",
  refunded:       "💰 Refunded",
};

export default function GuestPage() {
  const { user, loading: authLoading } = useAuth();
  const [bookings, setBookings]        = useState<Booking[]>([]);
  const [loading,  setLoading]         = useState(true);
  const [showLogin, setShowLogin]      = useState(false);
  const [cancelling, setCancelling]    = useState<string | null>(null);
  const [filter, setFilter]            = useState("all");
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancelError,     setCancelError]     = useState("");

  const loadBookings = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const snap = await getDocs(query(
        collection(db, "bookings"),
        where("guestUid", "==", user.uid),
        orderBy("createdAt", "desc")
      ));
      setBookings(snap.docs.map(d => ({ id: d.id, ...d.data() } as Booking)));
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { setShowLogin(true); setLoading(false); return; }
    loadBookings();
  }, [user, authLoading, loadBookings]);

  const handleCancel = (bookingId: string) => {
    setCancelError("");
    setConfirmCancelId(bookingId);
  };

  const doCancel = async () => {
    if (!user || !confirmCancelId) return;
    setCancelling(confirmCancelId);
    setCancelError("");
    const fd = new FormData();
    fd.append("bookingId", confirmCancelId);
    fd.append("guestUid",  user.uid);
    const res = await cancelBooking(fd);
    if (res.success) {
      setConfirmCancelId(null);
      loadBookings();
    } else {
      setCancelError(res.error ?? "Cancellation failed. Please try again.");
    }
    setCancelling(null);
  };

  const filtered = filter === "all" ? bookings : bookings.filter(b => b.status === filter);

  if (!user && !authLoading) return (
    <>
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-5xl mb-4">🔒</p>
          <h2 className="font-bold text-xl mb-2">Sign in to view bookings</h2>
          <button onClick={() => setShowLogin(true)} className="mt-4 px-6 py-3 bg-blue text-white font-bold rounded-xl">Sign In</button>
        </div>
      </div>
    </>
  );

  return (
    <>
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />

      {/* Cancel confirmation modal */}
      {confirmCancelId && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget) setConfirmCancelId(null); }}>
          <div className="bg-white rounded-3xl w-full max-w-sm p-6 shadow-[0_32px_80px_rgba(0,0,0,.3)] animate-fade-up">
            <div className="text-center mb-5">
              <div className="w-14 h-14 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-3">
                <span className="text-2xl">⚠️</span>
              </div>
              <h3 className="font-display font-black text-lg text-slate-900 mb-1">Cancel this booking?</h3>
              <p className="text-sm text-slate-500">This action cannot be undone.</p>
            </div>
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-4 text-xs font-semibold text-amber-800 space-y-1">
              <p className="font-black">Refund Policy:</p>
              <p>• 72+ hours before event → 50% advance refunded</p>
              <p>• 24–72 hours before event → 25% advance refunded</p>
              <p>• Less than 24 hours → No refund</p>
            </div>
            {cancelError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-sm font-semibold text-red-600">
                ⚠️ {cancelError}
              </div>
            )}
            <div className="flex gap-3">
              <button onClick={() => setConfirmCancelId(null)}
                className="flex-1 py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-600 hover:border-blue transition-all">
                Keep Booking
              </button>
              <button onClick={doCancel} disabled={!!cancelling}
                className="flex-1 py-3 bg-red-500 text-white font-bold rounded-xl hover:-translate-y-0.5 transition-all disabled:opacity-50">
                {cancelling ? "Cancelling…" : "Yes, Cancel"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="min-h-screen">
        <div className="bg-gradient-to-r from-navy to-blue py-10">
          <div className="container">
            <h1 className="font-display font-black text-3xl text-white">My Bookings</h1>
            <p className="text-slate-300 text-sm mt-1">Track and manage your venue bookings</p>
          </div>
        </div>

        <div className="container py-8">
          {/* Filter tabs */}
          <div className="flex flex-wrap gap-2 mb-6">
            {[["all","All"],["confirmed","Confirmed"],["utr_submitted","Pending"],["completed","Completed"],["cancelled","Cancelled"]].map(([v,l])=>(
              <button key={v} onClick={() => setFilter(v)}
                className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${filter === v ? "bg-blue text-white shadow-blue" : "bg-white border border-slate-200 text-slate-600 hover:border-blue"}`}>
                {l}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="space-y-4">
              {[...Array(3)].map((_,i)=>(
                <div key={i} className="bg-white rounded-2xl border border-slate-200 p-5 flex gap-4">
                  <div className="skeleton w-20 h-20 rounded-xl flex-shrink-0" />
                  <div className="flex-1 space-y-2"><div className="skeleton h-4 w-1/2" /><div className="skeleton h-3 w-1/3" /><div className="skeleton h-8 w-24 mt-3" /></div>
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-20">
              <Calendar className="w-12 h-12 text-slate-300 mx-auto mb-4" />
              <h3 className="font-bold text-slate-600 mb-2">No bookings yet</h3>
              <p className="text-slate-400 text-sm mb-6">Find and book your perfect venue.</p>
              <a href="/venues" className="px-6 py-3 bg-blue text-white font-bold rounded-xl hover:-translate-y-0.5 transition-all">Browse Venues</a>
            </div>
          ) : (
            <div className="space-y-4">
              {filtered.map(b => (
                <div key={b.id} className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row gap-5 hover:shadow-card transition-all">
                  {b.venueImage && (
                    <div className="relative w-full sm:w-24 h-40 sm:h-24 rounded-xl overflow-hidden flex-shrink-0">
                      <Image src={b.venueImage} alt={b.venueName} fill className="object-cover" sizes="(max-width:640px) 100vw, 96px" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                      <h3 className="font-bold text-slate-900">{b.venueName}</h3>
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${STATUS_STYLES[b.status] ?? "bg-slate-100 text-slate-600"}`}>
                        {STATUS_LABELS[b.status] ?? b.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs text-slate-500 font-semibold mb-3">
                      <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{b.venueCity}</span>
                      <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{b.eventDate}</span>
                      <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{b.timeSlot}</span>
                    </div>
                    <div className="flex flex-wrap gap-3 text-sm mb-3">
                      <span className="font-bold text-blue">Total: {formatINR(b.totalAmount)}</span>
                      <span className="text-green-600 font-semibold">Advance: {formatINR(b.advanceAmount)}</span>
                      {b.utr && <span className="font-mono text-xs bg-slate-100 px-2 py-0.5 rounded-lg">UTR: {b.utr}</span>}
                    </div>
                    {["slot_locked","pending_utr","utr_submitted","confirmed"].includes(b.status) && (
                      <button onClick={() => handleCancel(b.id)} disabled={cancelling === b.id}
                        className="text-xs font-bold text-red-500 hover:text-red-700 transition-colors disabled:opacity-50">
                        {cancelling === b.id ? "Cancelling…" : "Cancel Booking"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
