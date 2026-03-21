"use client";
// components/ErrorMonitorInit.tsx
// ─────────────────────────────────────────────────────────────────────────────
// Thin "use client" wrapper that boots the global error monitor exactly once.
// Must be rendered inside AuthProvider so we can pass the uid for error reports.
//
// Mounts window.onerror + unhandledrejection + online/offline listeners.
// On unmount (navigation / hot-reload) it removes all listeners cleanly.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect } from "react";
import { useAuth }   from "@/components/AuthProvider";
import { initMonitor } from "@/lib/errorMonitor";

export default function ErrorMonitorInit() {
  const { user } = useAuth();

  useEffect(() => {
    // Pass uid so error reports include who was affected.
    // initMonitor is idempotent — safe to call multiple times.
    const cleanup = initMonitor(user?.uid);
    return cleanup;
  }, [user?.uid]);

  return null; // renders nothing — side-effect only
}


