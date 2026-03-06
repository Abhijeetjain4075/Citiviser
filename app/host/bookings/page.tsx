"use client";
import { useState, useEffect, useCallback } from "react";
import { collection, query, where, getDocs, orderBy } from "firebase/firestore";
import { db }                      from "@/lib/firebase";
import { useAuth }                 from "@/components/AuthProvider";
import type { Booking }            from "@/types";
import { formatINR, formatDate }   from "@/lib/utils";
import LoginModal                  from "@/components/LoginModal";
import { Calendar, Phone, Mail, TrendingUp } from "lucide-react";

const STATUS_STYLES: Record<string, string> = {
  slot_locked:   "bg-slate-100 text-slate-600",
  pending_utr:   "bg-amber-50 text-amber-700",
  utr_submitted: "bg-blue-soft text-blue",
  confirmed:     "bg-green-50 text-green-700",
  completed:     "bg-green-100 text-green-800",
  cancelled:     "bg-red-50 text-red-600",
  refunded:      "bg-purple-50 text-purple-700",
};

const STATUS_LABELS: Record<string, string> = {
  slot_locked:   "⏳ Slot Locked",
  pending_utr:   "⏳ Awaiting Payment",
  utr_submitted: "🔄 UTR Submitted — Verify",
  confirmed:     "✅ Confirmed",
  completed:     "🎉 Completed",
  cancelled:     "❌ Cancelled",
  refunded:      "💰 Refunded",
};

export default function HostBookingsPage() {
  const { user, loading: authLoading } = useAuth();
  const [bookings,  setBookings]  = useState<Booking[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [showLogin, setShowLogin] = useState(false);
  const [filter,    setFilter]    = useState("all");
  const [selected,  setSelected]  = useState<Booking | null>(null);

  const loadBookings = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const snap = await getDocs(query(
        collection(db, "bookings"),
        where("ownerUid", "==", user.uid),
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

  const filtered = filter === "all" ? bookings : bookings.filter(b => b.status === filter);

  const totalRevenue   = bookings.filter(b => ["confirmed","completed"].includes(b.status)).reduce((s, b) => s + b.totalAmount, 0);
  const confirmedCount = bookings.filter(b => b.status === "confirmed").length;
  const pendingCount   = bookings.filter(b => b.status === "utr_submitted").length;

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

      {/* Booking detail modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={e => { if (e.target === e.currentTarget) setSelected(null); }}>
          <div className="bg-white rounded-3xl w-full max-w-md p-6 shadow-[0_32px_80px_rgba(0,0,0,.3)] animate-fade-up">
            <div className="flex items-center justify-between mb-5">
              <h3 className="font-bold text-lg">Booking Details</h3>
              <button onClick={() => setSelected(null)} className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center font-bold text-slate-600">✕</button>
            </div>
            <div className="space-y-3 text-sm">
              {[
                ["Venue",         selected.venueName],
                ["Guest",         selected.guestName],
                ["Email",         selected.guestEmail],
                ["Phone",         selected.guestPhone],
                ["Event Date",    selected.eventDate],
                ["Time Slot",     selected.timeSlot],
                ["Guests",        String(selected.guestCount)],
                ["Event Type",    selected.eventType],
                ["Total Amount",  formatINR(selected.totalAmount)],
                ["Advance Paid",  formatINR(selected.advanceAmount)],
                ["Balance Due",   formatINR(selected.balanceAmount)],
                ["UTR",           selected.utr || "Not submitted"],
                ["Status",        STATUS_LABELS[selected.status] ?? selected.status],
                ["Booked On",     formatDate(selected.createdAt)],
              ].map(([l, v]) => (
                <div key={l} className="flex justify-between py-2 border-b border-slate-100 last:border-0">
                  <span className="text-slate-500 font-semibold">{l}</span>
                  <span className="font-bold text-slate-900 text-right max-w-[55%]">{v}</span>
                </div>
              ))}
              {selected.specialRequests && (
                <div className="mt-2 p-3 bg-slate-50 rounded-xl text-sm text-slate-600">
                  <span className="font-bold block mb-1">Special Requests:</span>
                  {selected.specialRequests}
                </div>
              )}
            </div>
            {selected.status === "utr_submitted" && (
              <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs font-semibold text-amber-800">
                ⚠️ Verify UTR <span className="font-mono font-black">{selected.utr}</span> in your UPI app before confirming. Contact admin to confirm.
              </div>
            )}
          </div>
        </div>
      )}

      <div className="min-h-screen">
        {/* Header */}
        <div className="bg-gradient-to-r from-navy to-blue py-10">
          <div className="container">
            <div className="flex items-center gap-3 mb-6">
              <a href="/host" className="text-white/60 hover:text-white text-sm font-semibold transition-colors">← Host Portal</a>
              <span className="text-white/30">/</span>
              <span className="text-white text-sm font-semibold">My Bookings</span>
            </div>
            <h1 className="font-display font-black text-3xl text-white mb-1">My Bookings</h1>
            <p className="text-slate-300 text-sm">Track all bookings for your properties</p>

            {/* Quick stats */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6">
              {[
                { label: "Total Bookings",  value: bookings.length,        icon: <Calendar className="w-4 h-4" /> },
                { label: "Confirmed",       value: confirmedCount,         icon: "✅" },
                { label: "Pending Verify",  value: pendingCount,           icon: "🔄" },
                { label: "Total Revenue",   value: formatINR(totalRevenue), icon: <TrendingUp className="w-4 h-4" />, small: true },
              ].map(s => (
                <div key={s.label} className="bg-white/10 border border-white/20 rounded-2xl p-4 text-white backdrop-blur-sm">
                  <div className="flex items-center gap-2 mb-1 text-white/70 text-xs font-bold">
                    {typeof s.icon === "string" ? s.icon : s.icon} {s.label}
                  </div>
                  <div className={`font-display font-black ${s.small ? "text-xl" : "text-3xl"}`}>{s.value}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="container py-8">
          {/* Filter tabs */}
          <div className="flex flex-wrap gap-2 mb-6">
            {[
              ["all",          "All"],
              ["utr_submitted","Pending Verify"],
              ["confirmed",    "Confirmed"],
              ["completed",    "Completed"],
              ["cancelled",    "Cancelled"],
            ].map(([v, l]) => (
              <button key={v} onClick={() => setFilter(v)}
                className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${filter === v ? "bg-blue text-white shadow-blue" : "bg-white border border-slate-200 text-slate-600 hover:border-blue"}`}>
                {l}
                {v === "utr_submitted" && pendingCount > 0 && (
                  <span className="ml-1.5 bg-red-500 text-white text-[0.6rem] font-black px-1.5 py-0.5 rounded-full">{pendingCount}</span>
                )}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="space-y-4">
              {[...Array(4)].map((_, i) => (
                <div key={i} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
                  <div className="skeleton h-4 w-1/3" />
                  <div className="skeleton h-3 w-1/2" />
                  <div className="skeleton h-3 w-1/4" />
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-20 bg-white rounded-2xl border border-slate-200">
              <Calendar className="w-12 h-12 text-slate-300 mx-auto mb-4" />
              <h3 className="font-bold text-slate-600 mb-2">No bookings yet</h3>
              <p className="text-slate-400 text-sm">Once guests book your venue, they&apos;ll appear here.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {filtered.map(b => (
                <div key={b.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 hover:shadow-card transition-all cursor-pointer"
                  onClick={() => setSelected(b)}>
                  <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                    <div>
                      <h3 className="font-bold text-slate-900">{b.guestName}</h3>
                      <p className="text-sm text-slate-500 mt-0.5">{b.venueName}</p>
                    </div>
                    <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${STATUS_STYLES[b.status] ?? "bg-slate-100 text-slate-600"}`}>
                      {STATUS_LABELS[b.status] ?? b.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm mb-3">
                    <div className="flex items-center gap-1.5 text-slate-500">
                      <Calendar className="w-3.5 h-3.5" />
                      <span className="font-semibold">{b.eventDate}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-500">
                      <Phone className="w-3.5 h-3.5" />
                      <span className="font-semibold">{b.guestPhone}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-500">
                      <Mail className="w-3.5 h-3.5" />
                      <span className="font-semibold truncate">{b.guestEmail}</span>
                    </div>
                    <div className="text-right">
                      <span className="font-black text-blue">{formatINR(b.totalAmount)}</span>
                      <span className="text-slate-400 text-xs block">total</span>
                    </div>
                  </div>

                  {b.utr && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-slate-500 font-semibold">UTR:</span>
                      <span className="font-mono font-black text-blue bg-blue-soft px-2 py-0.5 rounded-lg">{b.utr}</span>
                      {b.utrVerified
                        ? <span className="text-green-600 font-bold">✓ Verified</span>
                        : <span className="text-amber-600 font-bold">⏳ Pending Verification</span>
                      }
                    </div>
                  )}

                  <p className="text-right text-xs text-slate-400 mt-2">Click to view full details →</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
