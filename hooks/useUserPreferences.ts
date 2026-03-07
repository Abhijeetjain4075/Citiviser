"use client";
// hooks/useUserPreferences.ts — Real-time user preference read/write
// Preferences are stored inside the user's Firestore users/{uid} document
// (merged in — does not overwrite auth fields like email/displayName).
// The hook listens with onSnapshot so the UI updates the instant prefs change.

import { useEffect, useState, useCallback } from "react";
import { doc, onSnapshot, setDoc }          from "firebase/firestore";
import { db }                               from "@/lib/firebase";
import { useAuth }                          from "@/components/AuthProvider";
import type { UserPreferences }             from "@/types";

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
  const { user }              = useAuth();
  const [prefs,   setPrefs]   = useState<UserPreferences>(DEFAULT_PREFS);
  const [loading, setLoading] = useState(true);
  const [saving,  setSaving]  = useState(false);
  const [saved,   setSaved]   = useState(false);

  useEffect(() => {
    if (!user) { setLoading(false); return; }

    const ref   = doc(db, "users", user.uid);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setPrefs({
            preferredCity:        d.preferredCity        ?? DEFAULT_PREFS.preferredCity,
            preferredCategories:  d.preferredCategories  ?? DEFAULT_PREFS.preferredCategories,
            minPrice:             d.minPrice             ?? DEFAULT_PREFS.minPrice,
            maxPrice:             d.maxPrice             ?? DEFAULT_PREFS.maxPrice,
            emailNotifs:          d.emailNotifs          ?? DEFAULT_PREFS.emailNotifs,
            smsNotifs:            d.smsNotifs            ?? DEFAULT_PREFS.smsNotifs,
            phone:                d.phone                ?? DEFAULT_PREFS.phone,
            updatedAt:            d.updatedAt            ?? DEFAULT_PREFS.updatedAt,
          });
        }
        setLoading(false);
      },
      () => setLoading(false),
    );

    return () => unsub();
  }, [user]);

  // Save partial preference updates (merges into existing user doc)
  const savePrefs = useCallback(async (updates: Partial<UserPreferences>): Promise<void> => {
    if (!user) return;
    setSaving(true);
    setSaved(false);
    try {
      await setDoc(
        doc(db, "users", user.uid),
        { ...updates, updatedAt: new Date().toISOString() },
        { merge: true },
      );
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch { /* silent — UI shows no "saved" toast, that's OK */ }
    finally { setSaving(false); }
  }, [user]);

  return { prefs, loading, saving, saved, savePrefs };
}
