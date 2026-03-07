"use client";
// hooks/useRealtime.ts — Firebase real-time listeners
// Replaces one-time getDocs() calls with live onSnapshot() subscriptions.
// Components using these hooks update automatically the instant Firestore changes.

import { useEffect, useState } from "react";
import {
  collection, query, where, orderBy, onSnapshot, limit,
} from "firebase/firestore";
import { db }                  from "@/lib/firebase";
import type { Booking, Notification } from "@/types";

// ── Real-time bookings ─────────────────────────────────────────────────────────
// role "guest"  → listens on guestUid field
// role "host"   → listens on ownerUid field
// Returns live-updating booking array and a loading flag.
export function useRealtimeBookings(
  uid:  string | null,
  role: "guest" | "host",
): { bookings: Booking[]; loading: boolean } {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading,  setLoading]  = useState(true);

  useEffect(() => {
    if (!uid) { setLoading(false); return; }

    const field = role === "guest" ? "guestUid" : "ownerUid";
    const q = query(
      collection(db, "bookings"),
      where(field, "==", uid),
      orderBy("createdAt", "desc"),
      limit(100),
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        setBookings(snap.docs.map(d => ({ id: d.id, ...d.data() } as Booking)));
        setLoading(false);
      },
      () => setLoading(false), // silent error handler
    );

    return () => unsub();
  }, [uid, role]);

  return { bookings, loading };
}

// ── Real-time notifications ────────────────────────────────────────────────────
// Returns the 20 most recent notifications for the current user.
// Components use this to drive the bell badge and notification list.
export function useRealtimeNotifications(
  uid: string | null,
): { notifications: Notification[]; unread: number; loading: boolean } {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading,       setLoading]       = useState(true);

  useEffect(() => {
    if (!uid) { setLoading(false); return; }

    const q = query(
      collection(db, "notifications"),
      where("uid", "==", uid),
      orderBy("createdAt", "desc"),
      limit(30),
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        setNotifications(snap.docs.map(d => ({ id: d.id, ...d.data() } as Notification)));
        setLoading(false);
      },
      () => setLoading(false),
    );

    return () => unsub();
  }, [uid]);

  const unread = notifications.filter(n => !n.read).length;
  return { notifications, unread, loading };
}
