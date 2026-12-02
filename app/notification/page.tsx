"use client";
// app/notification/page.tsx — Full notification history
// Real-time via useRealtimeNotifications (Supabase Realtime when enabled, polling fallback).
// Users can mark individual or all notifications as read.

import { Suspense, useState }            from "react";
import Link                             from "next/link";
import { Bell, ArrowLeft, CheckCheck }  from "lucide-react";
import { useAuth }                      from "@/components/AuthProvider";
import { useRealtimeNotifications }     from "@/hooks/useRealtime";
import { markRead, markAllNotificationsRead } from "@/app/actions/notifications";
import LoginModal                       from "@/components/LoginModal";
import { formatDate }                   from "@/lib/utils";
import type { Notification }            from "@/types";

const TYPE_ICON: Record<string, string> = {
  booking_confirmed: "✅",
  booking_created:   "📅",
  booking_cancelled: "❌",
  utr_submitted:     "🔄",
  venue_approved:    "🎉",
  venue_rejected:    "⚠️",
  general:           "📢",
};

const TYPE_LABEL: Record<string, string> = {
  booking_confirmed: "Booking Confirmed",
  booking_created:   "New Booking",
  booking_cancelled: "Booking Cancelled",
  utr_submitted:     "UTR Received",
  venue_approved:    "Venue Approved",
  venue_rejected:    "Venue Rejected",
  general:           "Update",
};

function NotifCard({ notif, onRead }: { notif: Notification; onRead: (id: string) => void }) {
  const handleActivate = () => { if (!notif.read) onRead(notif.id); };
  const card = (
    <div
      onClick={handleActivate}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handleActivate(); } }}
      role={notif.link ? undefined : "button"}
      tabIndex={notif.link ? undefined : 0}
      className={`flex items-start gap-4 p-5 rounded-2xl border transition-all cursor-pointer ${
        notif.read
          ? "bg-white border-slate-200 opacity-70 hover:opacity-100"
          : "bg-blue-soft/30 border-blue/20 hover:bg-blue-soft/50"
      }`}
    >
      <span className="text-2xl flex-shrink-0 mt-0.5">
        {TYPE_ICON[notif.type] ?? "📢"}
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="text-xs font-black text-blue uppercase tracking-widest">
            {TYPE_LABEL[notif.type] ?? "Update"}
          </span>
          <span className="text-xs text-slate-400 font-semibold flex-shrink-0">
            {formatDate(notif.createdAt)}
          </span>
        </div>
        <p className={`text-sm leading-snug mb-1 ${notif.read ? "font-semibold text-slate-700" : "font-bold text-slate-900"}`}>
          {notif.title}
        </p>
        <p className="text-sm text-slate-500 leading-relaxed">
          {notif.message}
        </p>
      </div>
      {!notif.read && (
        <span className="w-2.5 h-2.5 rounded-full bg-blue flex-shrink-0 mt-1.5 animate-pulse" />
      )}
    </div>
  );

  return notif.link ? (
    <Link href={notif.link} onClick={handleActivate} className="block">{card}</Link>
  ) : (
    card
  );
}

export default function NotificationsPage() {
  const { user, loading: authLoading }             = useAuth();
  const { notifications, unread, loading }         = useRealtimeNotifications(user?.uid ?? null);
  const [showLogin,  setShowLogin]                 = useState(false);
  const [marking,    setMarking]                   = useState(false);
  const [filter,     setFilter]                    = useState<"all" | "unread">("all");

  const handleMarkOne = async (id: string) => {
    await markRead(id);
  };

  const handleMarkAll = async () => {
    setMarking(true);
    await markAllNotificationsRead();
    setMarking(false);
  };

  if (!authLoading && !user) return (
    <>
      <Suspense fallback={null}><LoginModal open={true} onClose={() => setShowLogin(false)} /></Suspense>
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-5xl mb-4">🔒</p>
          <h2 className="font-bold text-xl mb-2">Sign in to view notifications</h2>
          <button onClick={() => setShowLogin(true)} className="mt-4 px-6 py-3 bg-blue text-white font-bold rounded-xl">
            Sign In
          </button>
        </div>
      </div>
    </>
  );

  const shown = filter === "unread"
    ? notifications.filter(n => !n.read)
    : notifications;

  return (
    <>
      <Suspense fallback={null}><LoginModal open={showLogin} onClose={() => setShowLogin(false)} /></Suspense>

      <div className="min-h-screen bg-slate-50">
        {/* Header */}
        <div className="bg-gradient-to-r from-navy to-blue py-10">
          <div className="container max-w-2xl">
            <Link href="/" className="flex items-center gap-1.5 text-white/70 hover:text-white text-sm font-semibold mb-4 transition-colors">
              <ArrowLeft className="w-4 h-4" /> Back
            </Link>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center">
                  <Bell className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h1 className="font-display font-black text-2xl text-white">
                    Notifications
                    {unread > 0 && (
                      <span className="ml-2 bg-red-500 text-white text-xs font-black px-2 py-0.5 rounded-full">
                        {unread} new
                      </span>
                    )}
                  </h1>
                  <p className="text-slate-300 text-sm">{notifications.length} total</p>
                </div>
              </div>
              {unread > 0 && (
                <button
                  onClick={handleMarkAll}
                  disabled={marking}
                  className="flex items-center gap-1.5 px-4 py-2 bg-white/10 border border-white/20 text-white text-sm font-bold rounded-xl hover:bg-white/20 transition-all disabled:opacity-50"
                >
                  <CheckCheck className="w-4 h-4" />
                  {marking ? "Marking…" : "Mark all read"}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="container max-w-2xl py-8">
          {/* Filter tabs */}
          <div className="flex gap-2 mb-6">
            {(["all", "unread"] as const).map(f => (
              <button key={f} onClick={() => setFilter(f)}
                className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${
                  filter === f ? "bg-blue text-white shadow-blue" : "bg-white border border-slate-200 text-slate-600 hover:border-blue"
                }`}>
                {f === "all" ? `All (${notifications.length})` : `Unread (${unread})`}
              </button>
            ))}
          </div>

          {/* List */}
          {loading ? (
            <div className="space-y-3">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="bg-white rounded-2xl border border-slate-200 p-5 flex gap-4">
                  <div className="skeleton w-8 h-8 rounded-xl flex-shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="skeleton h-3 w-1/4" />
                    <div className="skeleton h-4 w-3/4" />
                    <div className="skeleton h-3 w-2/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : shown.length === 0 ? (
            <div className="text-center py-20 bg-white rounded-2xl border border-slate-200">
              <Bell className="w-12 h-12 text-slate-200 mx-auto mb-4" />
              <h3 className="font-bold text-slate-600 mb-2">
                {filter === "unread" ? "All caught up!" : "No notifications yet"}
              </h3>
              <p className="text-slate-400 text-sm">
                {filter === "unread"
                  ? "You have no unread notifications."
                  : "Booking updates, venue approvals, and alerts will appear here."}
              </p>
              {filter === "unread" && (
                <button onClick={() => setFilter("all")} className="mt-4 text-blue font-bold text-sm hover:underline">
                  View all notifications
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {shown.map(n => (
                <NotifCard key={n.id} notif={n} onRead={handleMarkOne} />
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
