"use client";
// hooks/useRealtime.ts — Live data hooks (Supabase Realtime / Postgres)
// ─────────────────────────────────────────────────────────────────────────────
// CITIVISER REALTIME ARCHITECTURE (v2 — Postgres-native):
//   Replaces the legacy Firestore onSnapshot listeners. When Supabase
//   Realtime is configured (NEXT_PUBLIC_SUPABASE_REALTIME_ENABLED=true and
//   a `notifications` publication on the server), a websocket subscription
//   delivers changes instantly. When it is not configured (the default —
//   realtime needs a one-line server enablement), the hook transparently
//   falls back to authenticated polling via the existing REST endpoints.
//   No component code changes either way; there is exactly one data path.
//
// Hooks:
// - useRealtimeBookings      — live bookings for guest or host (poll /api/host/listings is venue-only; bookings come from the shared poller)
// - useRealtimeNotifications — live notifications + unread count
// - useRealtimeVenues        — published venues (city/category filtered)
// - useConnectionState       — online / offline / reconnecting
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { createBrowserClient } from "@supabase/ssr";
import type { Notification, Venue, ConnectionState } from "@/types";
import type { GuestBookingFeedItem, HostBookingFeedItem } from "@/lib/bookingFeed";

const POLL_INTERVAL_MS   = 30_000; // 30s — cheap, authenticated, fresh
const POLL_INTERVAL_BG_MS = 120_000; // hidden tabs poll 4× slower (mobile battery + data)

function getPollInterval(): number {
  if (typeof document === "undefined") return POLL_INTERVAL_MS;
  return document.hidden ? POLL_INTERVAL_BG_MS : POLL_INTERVAL_MS;
}

function useSupabaseRealtime() {
  const enabled =
    process.env.NEXT_PUBLIC_SUPABASE_REALTIME_ENABLED === "true" &&
    !!process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return enabled;
}

async function authedFetch(url: string): Promise<Response | null> {
  try {
    const res = await fetch(url, { credentials: "include", cache: "no-store" });
    if (!res.ok) return null;
    return res;
  } catch {
    return null;
  }
}

// ── Live bookings (guest or host) ─────────────────────────────────────────────
type BookingFeedItem = GuestBookingFeedItem | HostBookingFeedItem;

interface BookingFeedState {
  identityKey: string;
  bookings: BookingFeedItem[];
  loading: boolean;
}

export function useRealtimeBookings(
  uid: string | null,
  role: "guest",
): { bookings: GuestBookingFeedItem[]; loading: boolean };
export function useRealtimeBookings(
  uid: string | null,
  role: "host",
): { bookings: HostBookingFeedItem[]; loading: boolean };
export function useRealtimeBookings(
  uid: string | null,
  role: "guest" | "host",
): { bookings: BookingFeedItem[]; loading: boolean } {
  const identityKey = (uid ?? "anonymous") + ":" + role;
  const [feed, setFeed] = useState<BookingFeedState>({
    identityKey: "",
    bookings: [],
    loading: true,
  });

  useEffect(() => {
    let cancelled = false;
    setFeed({ identityKey, bookings: [], loading: true });

    if (!uid) {
      setFeed({ identityKey, bookings: [], loading: false });
      return () => { cancelled = true; };
    }

    const load = async () => {
      const res = await authedFetch("/api/bookings?role=" + role);
      if (cancelled) return;
      if (!res) {
        setFeed({ identityKey, bookings: [], loading: false });
        return;
      }

      try {
        const data = await res.json();
        const rows = Array.isArray(data?.bookings) ? data.bookings as BookingFeedItem[] : [];
        if (!cancelled) {
          setFeed({ identityKey, bookings: rows, loading: false });
        }
      } catch {
        if (!cancelled) {
          setFeed({ identityKey, bookings: [], loading: false });
        }
      }
    };

    void load();

    // Visibility-aware adaptive polling: hidden tabs poll less frequently.
    let t: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => { void load(); arm(); }, getPollInterval());
    };
    const onVisible = () => {
      if (!document.hidden) {
        if (t) clearTimeout(t);
        void load();
        arm();
      }
    };
    arm();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (t) clearTimeout(t);
    };
  }, [uid, role, identityKey]);

  // Effects run after render. Key the state by UID+role so an account switch
  // cannot render the previous account's feed for even one intermediate frame.
  const currentFeed = feed.identityKey === identityKey ? feed : {
    identityKey,
    bookings: [],
    loading: true,
  };

  if (role === "host") {
    return { bookings: currentFeed.bookings as HostBookingFeedItem[], loading: currentFeed.loading };
  }
  return { bookings: currentFeed.bookings as GuestBookingFeedItem[], loading: currentFeed.loading };
}

// ── Live notifications ────────────────────────────────────────────────────────
// Returns the 30 most recent notifications for the current user. Uses
// Supabase Realtime when enabled (instant badge updates), else polling.
export function useRealtimeNotifications(
  uid: string | null,
): { notifications: Notification[]; unread: number; loading: boolean } {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading,       setLoading]       = useState(true);
  const realtimeEnabled = useSupabaseRealtime();

  const load = useCallback(async () => {
    if (!uid) { setLoading(false); return; }
    const res = await authedFetch("/api/notifications");
    if (!res) return;
    try {
      const data = await res.json();
      if (Array.isArray(data.notifications)) setNotifications(data.notifications);
    } catch { /* keep last state */ }
  }, [uid]);

  useEffect(() => {
    if (!uid) { setLoading(false); return; }
    let cancelled = false;

    const initial = async () => { await load(); if (!cancelled) setLoading(false); };
    initial();

    if (realtimeEnabled) {
      const supabase = createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
      );
      const channel = supabase
        .channel(`notifications:${uid}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "notifications", filter: `uid=eq.${uid}` },
          () => { load(); }
        )
        .subscribe();
      return () => { cancelled = true; supabase.removeChannel(channel); };
    }

    // Adaptive visibility-aware polling (matches bookings/venues — skips hidden tabs to save battery).
    let t: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => { if (!document.hidden) load(); arm(); }, getPollInterval());
    };
    arm();
    const onVisible = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { cancelled = true; if (t) clearTimeout(t); document.removeEventListener("visibilitychange", onVisible); };
  }, [uid, realtimeEnabled, load]);


  const unread = useMemo(
    () => notifications.filter(n => !n.read).length,
    [notifications],
  );

  return { notifications, unread, loading };
}

// ── Live venues (city + category filters) ─────────────────────────────────────
// Uses the public /api/venues endpoint (Postgres-backed). This replaces the
// Firestore onSnapshot venue feed; data is public and cacheable.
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

  const city       = filters.city       ?? "";
  const category   = filters.category   ?? "";
  const maxResults = filters.maxResults ?? 12;

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const qs = new URLSearchParams();
      if (city) qs.set("city", city);
      if (category) qs.set("category", category);
      qs.set("limit", String(maxResults));
      const res = await authedFetch(`/api/venues?${qs.toString()}`);
      if (!res || cancelled) { if (!cancelled) setLoading(false); return; }
      try {
        const data = await res.json();
        if (!cancelled) { setVenues(data.venues ?? []); setLoading(false); }
      } catch {
        if (!cancelled) setLoading(false);
      }
    };
    load();

    let t: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => { load(); arm(); }, getPollInterval());
    };
    const onVisible = () => { if (!document.hidden) load(); };
    arm();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (t) clearTimeout(t);
    };
  }, [city, category, maxResults, tick]);

  return { venues, loading, refresh };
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
