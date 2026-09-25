"use client";
// hooks/useUserPreferences.ts — Postgres-backed preferences hook
//
// Migrated from the legacy Firestore users/{uid} onSnapshot/setDoc pair.
// Preferences live in public.users.preferences (JSONB) and are read/written
// through server actions that derive identity from the verified session —
// the client never supplies a UID.

import { useEffect, useState, useCallback } from "react";
import { getMyPreferences, saveMyPreferences } from "@/app/actions/preferences";
import { reportError } from "@/lib/errorMonitor";
import type { UserPreferences } from "@/types";

export const DEFAULT_PREFS: UserPreferences = {
  preferredCity:        "",
  preferredCategories:  [],
  minPrice:             0,
  maxPrice:             500000,
  emailNotifs:          true,
  smsNotifs:            false,
  phone:                "",
  updatedAt:            "",
};

export function useUserPreferences() {
  const [prefs,   setPrefs]   = useState<UserPreferences>(DEFAULT_PREFS);
  const [loading, setLoading] = useState(true);
  const [saving,  setSaving]  = useState(false);
  const [saved,   setSaved]   = useState(false);

  // ── 1. Load preferences on mount ───────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await getMyPreferences();
        if (!cancelled) {
          if (res.success && res.data) setPrefs(res.data);
        }
      } catch (error: unknown) {
        reportError({
          message: `Failed to load user preferences: ${error instanceof Error ? error.message : "unknown"}`,
          category: "preferences",
        });
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, []);

  // ── 2. Save Preferences (partial merge) ────────────────────────────────────
  const savePrefs = useCallback(async (updates: Partial<UserPreferences>): Promise<void> => {
    setSaving(true);
    setSaved(false);

    try {
      const result = await saveMyPreferences(updates);
      if (!result.success) throw new Error(result.error || "Save failed");
      setPrefs(prev => ({ ...prev, ...updates, updatedAt: new Date().toISOString() }));
      setSaved(true);
      setTimeout(() => setSaved(false), 3000); // Reset success state after 3s
    } catch (error) {
      reportError({
        message: `Failed to save preferences: ${error instanceof Error ? error.message : "Unknown error"}`,
        category: "preferences",
      });
    } finally {
      setSaving(false);
    }
  }, []);

  return {
    prefs,
    loading,
    saving,
    saved,
    savePrefs
  };
}
