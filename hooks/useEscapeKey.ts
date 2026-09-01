"use client";
// hooks/useEscapeKey.ts — closes a modal on Escape (standard dialog a11y).
// No-op while disabled so closed modals never intercept keys.

import { useEffect } from "react";

export function useEscapeKey(enabled: boolean, onClose: () => void) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [enabled, onClose]);
}
