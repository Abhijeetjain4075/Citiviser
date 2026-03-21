"use client";
// hooks/useUserPreferences.ts
// ─────────────────────────────────────────────────────────────────────────────
// Real-time user preference read/write hook.
// Stores preferences inside the user's Firestore users/{uid} document.
// Uses { merge: true } so it never accidentally overwrites auth data (email/name).
// Listens with onSnapshot so the UI (like the For You feed) updates instantly.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useState, useCallback } from "react";
import { doc, onSnapshot, setDoc }          from "firebase/firestore";
import { db }                               from "@/lib/firebase";
import { useAuth }                          from "@/components/AuthProvider";
import { reportError }                      from "@/lib/errorMonitor";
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

  // ── 1. Listen to Preferences in Real-Time ───────────────────────────────────
  useEffect(() => {
    // If no user is logged in, immediately stop loading and return defaults
    if (!user) { 
      setPrefs(DEFAULT_PREFS);
      setLoading(false); 
      return; 
    }

    const ref = doc(db, "users", user.uid);
    
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setPrefs({
            preferredCity:        typeof d.preferredCity === "string" ? d.preferredCity : DEFAULT_PREFS.preferredCity,
            preferredCategories:  Array.isArray(d.preferredCategories) ? d.preferredCategories : DEFAULT_PREFS.preferredCategories,
            minPrice:             typeof d.minPrice === "number" ? d.minPrice : DEFAULT_PREFS.minPrice,
            maxPrice:             typeof d.maxPrice === "number" ? d.maxPrice : DEFAULT_PREFS.maxPrice,
            emailNotifs:          typeof d.emailNotifs === "boolean" ? d.emailNotifs : DEFAULT_PREFS.emailNotifs,
            smsNotifs:            typeof d.smsNotifs === "boolean" ? d.smsNotifs : DEFAULT_PREFS.smsNotifs,
            phone:                typeof d.phone === "string" ? d.phone : DEFAULT_PREFS.phone,
            updatedAt:            typeof d.updatedAt === "string" ? d.updatedAt : DEFAULT_PREFS.updatedAt,
          });
        }
        setLoading(false);
      },
      (error) => {
        reportError({
          message: `Failed to listen to user preferences: ${error.message}`,
          category: "firestore",
          uid: user.uid
        });
        setLoading(false);
      }
    );

    return () => unsub();
  }, [user]);

  // ── 2. Save Preferences (Partial Merge) ─────────────────────────────────────
  const savePrefs = useCallback(async (updates: Partial<UserPreferences>): Promise<void> => {
    if (!user) return;
    
    setSaving(true);
    setSaved(false);
    
    try {
      await setDoc(
        doc(db, "users", user.uid),
        { 
          ...updates, 
          updatedAt: new Date().toISOString() 
        },
        { merge: true }, // Crucial: prevents wiping out other user data
      );
      
      setSaved(true);
      setTimeout(() => setSaved(false), 3000); // Reset success state after 3s
      
    } catch (error) {
      reportError({
        message: `Failed to save preferences: ${error instanceof Error ? error.message : "Unknown error"}`,
        category: "firestore",
        uid: user.uid
      });
    } finally { 
      setSaving(false); 
    }
  }, [user]);

  return { 
    prefs, 
    loading, 
    saving, 
    saved, 
    savePrefs 
  };
}


