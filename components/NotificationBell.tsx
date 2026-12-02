"use client";
// components/NotificationBell.tsx
// Real-time notification bell (Supabase Realtime when enabled, 30s polling fallback). Shows unread badge, dropdown, mark-as-read.

import { useState, useEffect, useRef }   from "react";
import Link                              from "next/link";
import { Bell }                          from "lucide-react";
import { useAuth }                       from "@/components/AuthProvider";
import { useRealtimeNotifications }      from "@/hooks/useRealtime";
import { markRead, markAllNotificationsRead } from "@/app/actions/notifications";
import type { Notification }             from "@/types";
import { formatDate }                    from "@/lib/utils";

// Icon map for notification types
const TYPE_ICON: Record<string, string> = {
  booking_confirmed:  "✅",
  booking_created:    "📅",
  booking_cancelled:  "❌",
  utr_submitted:      "🔄",
  venue_approved:     "🎉",
  venue_rejected:     "⚠️",
  general:            "📢",
};

function NotificationItem({
  notif,
  onRead,
}: {
  notif:  Notification;
  onRead: (id: string) => void;
}) {
  const handleClick = () => {
    if (!notif.read) onRead(notif.id);
  };

  const inner = (
    <div
      onClick={handleClick}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handleClick(); } }}
      role={notif.link ? undefined : "button"}
      tabIndex={notif.link ? undefined : 0}
      className={`flex items-start gap-3 px-4 py-3.5 cursor-pointer transition-all hover:bg-slate-50 ${
        notif.read ? "opacity-60" : "bg-blue-soft/40"
      }`}
    >
      <span className="text-xl flex-shrink-0 mt-0.5">
        {TYPE_ICON[notif.type] ?? "📢"}
      </span>
      <div className="flex-1 min-w-0">
        <p className={`text-sm leading-snug ${notif.read ? "font-semibold text-slate-700" : "font-bold text-slate-900"}`}>
          {notif.title}
        </p>
        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed line-clamp-2">
          {notif.message}
        </p>
        <p className="text-[0.65rem] text-slate-500 font-semibold mt-1">
          {formatDate(notif.createdAt)}
        </p>
      </div>
      {!notif.read && (
        <span className="w-2 h-2 rounded-full bg-blue flex-shrink-0 mt-1.5" />
      )}
    </div>
  );

  return notif.link ? (
    <Link href={notif.link} onClick={handleClick} className="block">
      {inner}
    </Link>
  ) : (
    <div>{inner}</div>
  );
}

// ── Top-level exported component ──────────────────────────────────────────────
export default function NotificationBell() {
  const { user }                         = useAuth();
  const { notifications, unread }        = useRealtimeNotifications(user?.uid ?? null);
  const [open,    setOpen]               = useState(false);
  const [marking, setMarking]            = useState(false);
  const containerRef                     = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    if (!open) return;
    function handler(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const handleMarkOne = async (id: string) => {
    await markRead(id);
  };

  const handleMarkAll = async () => {
    setMarking(true);
    await markAllNotificationsRead();
    setMarking(false);
  };

  if (!user) return null;

  return (
    <div className="relative" ref={containerRef}>
      {/* Bell button */}
      <button
        onClick={() => setOpen(v => !v)}
        className="relative w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center hover:bg-slate-200 transition-all"
        aria-label={`Notifications${unread > 0 ? ` (${unread} unread)` : ""}`}
      >
        <Bell className="w-4 h-4 text-slate-600" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] bg-red-500 text-white text-[0.6rem] font-black rounded-full flex items-center justify-center px-1 animate-pulse">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {/* Dropdown */}
      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 bg-white rounded-2xl border border-slate-200 shadow-card-hover z-50 overflow-hidden animate-fade-in">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <h3 className="font-bold text-sm text-slate-900">
              Notifications
              {unread > 0 && (
                <span className="ml-2 bg-blue text-white text-[0.6rem] font-black px-1.5 py-0.5 rounded-full">
                  {unread}
                </span>
              )}
            </h3>
            {unread > 0 && (
              <button
                onClick={handleMarkAll}
                disabled={marking}
                className="text-xs font-bold text-blue hover:underline disabled:opacity-50"
              >
                {marking ? "Marking…" : "Mark all read"}
              </button>
            )}
          </div>

          {/* List */}
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-50">
            {notifications.length === 0 ? (
              <div className="py-10 text-center">
                <Bell className="w-8 h-8 text-slate-200 mx-auto mb-3" />
                <p className="text-sm font-semibold text-slate-500">No notifications yet</p>
              </div>
            ) : (
              notifications.map(n => (
                <NotificationItem
                  key={n.id}
                  notif={n}
                  onRead={handleMarkOne}
                />
              ))
            )}
          </div>

          {/* Footer */}
          {notifications.length > 0 && (
            <div className="border-t border-slate-100 px-4 py-3">
              <Link
                href="/notification"
                onClick={() => setOpen(false)}
                className="text-xs font-bold text-blue hover:underline"
              >
                View all notifications →
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}


