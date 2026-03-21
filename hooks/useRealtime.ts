"use client";
// hooks/useRealtime.ts — Firebase real-time listeners
// ─────────────────────────────────────────────────────────────────────────────
// Replaces one-time getDocs() calls with live onSnapshot() subscriptions.
// Components using these hooks update automatically the instant Firestore changes.
//
// Hooks included:
// - useRealtimeBookings      — live bookings for guest or host
// - useRealtimeNotifications — live notifications + unread count
// - useRealtimeVenues        — live active venues (city / category filtered)
// - useRealtimeAdminStats    — live dashboard numbers for admin panel
// - useConnectionState       — online / offline / reconnecting
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import {
  collection, query, where, orderBy,
  onSnapshot, limit,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { Booking, Notification, Venue, ConnectionState } from "@/types";

// ── Real-time bookings ────────────────────────────────────────────────────────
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
      snap => {
        setBookings(snap.docs.map(d => ({ id: d.id, ...d.data() } as Booking)));
        setLoading(false);
      },
      () => setLoading(false), // silent error handler
    );

    return () => unsub();
  }, [uid, role]);

  return { bookings, loading };
}

// ── Real-time notifications ───────────────────────────────────────────────────
// Returns the 30 most recent notifications for the current user.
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
      snap => {
        setNotifications(snap.docs.map(d => ({ id: d.id, ...d.data() } as Notification)));
        setLoading(false);
      },
      () => setLoading(false), // silent error handler
    );

    return () => unsub();
  }, [uid]);

  // Memoize unread count so consumers don't rerender on every keystroke
  const unread = useMemo(
    () => notifications.filter(n => !n.read).length,
    [notifications],
  );

  return { notifications, unread, loading };
}

// ── Real-time venues (city + category filters) ────────────────────────────────
interface VenueFilters {
  city?:       string;
  category?:   string;
  maxResults?: number;
}

export function useRealtimeVenues(filters: VenueFilters = {}): {
  venues:  Venue[];
  loading: boolean;
  refresh: () => void;
} {
  const [venues,  setVenues]  = useState<Venue[]>([]);
  const [loading, setLoading] = useState(true);
  const [tick,    setTick]    = useState(0);

  const refresh = useCallback(() => setTick(t => t + 1), []);

  // Stable serialisation of filters to use as dep
  const city       = filters.city       ?? "";
  const category   = filters.category   ?? "";
  const maxResults = filters.maxResults ?? 12;

  useEffect(() => {
    setLoading(true);

    // Build constraints array — only add compound filters when value is set
    // to avoid requiring composite Firestore indexes when they aren't needed.
    const baseQuery = city
      ? query(
          collection(db, "venues"),
          where("status",   "==", "active"),
          where("city",     "==", city),
          orderBy("bookingCount", "desc"),
          limit(maxResults),
        )
      : category
        ? query(
            collection(db, "venues"),
            where("status",   "==", "active"),
            where("category", "==", category),
            orderBy("bookingCount", "desc"),
            limit(maxResults),
          )
        : query(
            collection(db, "venues"),
            where("status", "==", "active"),
            orderBy("bookingCount", "desc"),
            limit(maxResults),
          );

    const unsub = onSnapshot(
      baseQuery,
      snap => {
        let results = snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
        // Client-side filter for category when city is also set
        // (avoids a composite Firestore index on city+category+bookingCount)
        if (city && category) {
          results = results.filter(v => v.category === category);
        }
        setVenues(results);
        setLoading(false);
      },
      () => setLoading(false),
    );

    return () => unsub();
  }, [city, category, maxResults, tick]);

  return { venues, loading, refresh };
}

// ── Real-time admin stats ─────────────────────────────────────────────────────
// Powers live dashboard counters — refreshes whenever the underlying
// Firestore collections change.
interface AdminStats {
  pendingVenues:   number;
  pendingBookings: number;
  activeVenues:    number;
  totalBlogs:      number;
  loading:         boolean;
}

export function useRealtimeAdminStats(): AdminStats {
  const [pendingVenues,   setPendingVenues]   = useState(0);
  const [pendingBookings, setPendingBookings] = useState(0);
  const [activeVenues,    setActiveVenues]    = useState(0);
  const [totalBlogs,      setTotalBlogs]      = useState(0);
  const [loading,         setLoading]         = useState(true);

  useEffect(() => {
    // 4 separate listeners — Firestore can't aggregate across collections
    const unsubPendingV = onSnapshot(
      query(collection(db, "venues"),   where("status", "==", "pending")),
      s => { setPendingVenues(s.size);   setLoading(false); },
      () => setLoading(false),
    );

    const unsubPendingB = onSnapshot(
      query(collection(db, "bookings"), where("status", "==", "utr_submitted")),
      s => setPendingBookings(s.size),
      () => {},
    );

    const unsubActiveV = onSnapshot(
      query(collection(db, "venues"),   where("status", "==", "active")),
      s => setActiveVenues(s.size),
      () => {},
    );

    const unsubBlogs = onSnapshot(
      query(collection(db, "blogs"),    where("status", "==", "published")),
      s => setTotalBlogs(s.size),
      () => {},
    );

    return () => {
      unsubPendingV();
      unsubPendingB();
      unsubActiveV();
      unsubBlogs();
    };
  }, []);

  return { pendingVenues, pendingBookings, activeVenues, totalBlogs, loading };
}

// ── Online / offline / reconnecting state ─────────────────────────────────────
export function useConnectionState(): ConnectionState {
  const [state,        setState]        = useState<ConnectionState>("online");
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (!navigator.onLine) setState("offline");

    const onOffline = () => {
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      setState("offline");
    };

    const onOnline = () => {
      setState("reconnecting");
      reconnectTimer.current = setTimeout(() => setState("online"), 1200);
    };

    window.addEventListener("offline", onOffline);
    window.addEventListener("online",  onOnline);

    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online",  onOnline);
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    };
  }, []);

  return state;
}

