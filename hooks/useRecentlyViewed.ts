"use client";
// hooks/useRecentlyViewed.ts
// ─────────────────────────────────────────────────────────────────────────────
// Advanced LocalStorage Hook for tracking recently viewed venues.
// Features:
// 1. SSR Safe: Prevents Next.js hydration mismatch errors.
// 2. Cross-Tab Sync: Updates instantly if a user views a venue in another tab.
// 3. Auto-Deduplication: Moves a re-viewed venue to the front of the line.
// 4. Safe Storage: Wraps storage calls in try/catch for strict privacy browsers.
// 5. LRU Cache: Automatically trims the list to keep only the 10 most recent.
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useEffect, useCallback } from "react";
import type { RecentVenue } from "@/types";

const STORAGE_KEY = "citiviser_recent_venues";
const MAX_ITEMS   = 10; // Keeps memory light while giving users plenty of history

export function useRecentlyViewed() {
  const [recent, setRecent] = useState<RecentVenue[]>([]);

  // ── 1. Load Initial Data (SSR Safe) ─────────────────────────────────────────
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setRecent(parsed.filter((v: any) => v && typeof v.id === "string" && typeof v.slug === "string"));
        }
      }
    } catch (error) {
      console.warn("Citiviser: LocalStorage is disabled or unavailable.", error);
    }
  }, []);

  // ── 2. Cross-Tab Synchronization ────────────────────────────────────────────
  // If the user views a venue in Tab B, Tab A's homepage feed updates instantly!
  useEffect(() => {
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        try {
          if (event.newValue) {
            const parsed: unknown = JSON.parse(event.newValue);
            setRecent(Array.isArray(parsed) ? parsed.filter((v: any) => v && typeof v.id === "string") : []);
          } else {
            setRecent([]); // If cleared in another tab
          }
        } catch {
          // Silent catch for corrupted JSON
        }
      }
    };

    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  // ── 3. Add Venue (LRU Cache Logic) ──────────────────────────────────────────
  // Pushes to the front. If it already exists, removes the old one and moves it up.
  const add = useCallback((venue: RecentVenue) => {
    setRecent((prev) => {
      // Remove duplicate if it exists, then add to the very front
      const filtered = prev.filter((v) => v.id !== venue.id);
      
      // We add a lightweight timestamp so you can do analytics or auto-expiring later
      const updated = [
        { ...venue, viewedAt: Date.now() }, 
        ...filtered
      ].slice(0, MAX_ITEMS);

      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch (error) {
        console.warn("Citiviser: Failed to save recent venue.", error);
      }

      return updated;
    });
  }, []);

  // ── 4. Remove Specific Venue ────────────────────────────────────────────────
  const remove = useCallback((id: string) => {
    setRecent((prev) => {
      const updated = prev.filter((v) => v.id !== id);
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {
        /* Silent fail */
      }
      return updated;
    });
  }, []);

  // ── 5. Clear All History ────────────────────────────────────────────────────
  const clear = useCallback(() => {
    setRecent([]);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* Silent fail */
    }
  }, []);

  return { 
    recent, 
    add, 
    remove, 
    clear 
  };
}


