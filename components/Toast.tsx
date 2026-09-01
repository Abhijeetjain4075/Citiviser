"use client";
// components/Toast.tsx — Citiviser toast notification system
//
// Built on the existing #toast-root container (RealtimeToastProvider in
// app/layout.tsx). Replaces native window.alert() across the app:
//   • Non-blocking (no thread stall like alert())
//   • Brandable + mobile-friendly
//   • Stackable, auto-dismiss, ARIA live region for screen readers
//
// API:  toast.error("...")  toast.success("...")  toast.info("...")
// Usage: import { toast } from "@/components/Toast"; toast.error("msg")

import { useEffect, useState } from "react";

type ToastKind = "error" | "success" | "info";

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
  leaving: boolean;
}

const DURATION_MS = 5000;   // visible lifetime
const EXIT_ANIM_MS = 300;   // matches the CSS exit transition

let counter = 0;
type Listener = (items: ToastItem[]) => void;
const listeners = new Set<Listener>();
let items: ToastItem[] = [];

function emit() {
  for (const l of listeners) l([...items]);
}

function push(kind: ToastKind, message: string) {
  // Hard cap: an error loop must not fill the screen. Oldest toast is
  // evicted first (first-in-first-evicted mirrors user expectation).
  if (items.length >= 4) {
    items = items.slice(items.length - 3);
  }
  const id = ++counter;
  items = [...items, { id, kind, message, leaving: false }];
  emit();

  window.setTimeout(() => dismiss(id), DURATION_MS);
}

function dismiss(id: number) {
  items = items.map((t) => (t.id === id ? { ...t, leaving: true } : t));
  emit();
  window.setTimeout(() => {
    items = items.filter((t) => t.id !== id);
    emit();
  }, EXIT_ANIM_MS);
}

export const toast = {
  error:   (message: string) => push("error", message),
  success: (message: string) => push("success", message),
  info:    (message: string) => push("info", message),
};

const KIND_STYLES: Record<ToastKind, string> = {
  error:   "bg-red-50 border-red-200 text-red-800",
  success: "bg-green-50 border-green-200 text-green-800",
  info:    "bg-blue-50 border-blue-200 text-blue-800",
};

const KIND_ICON: Record<ToastKind, string> = {
  error:   "⚠️",
  success: "✅",
  info:    "ℹ️",
};

/** Mount ONCE (already wired via RealtimeToastProvider in layout.tsx). */
export function ToastViewport() {
  const [current, setCurrent] = useState<ToastItem[]>([]);

  useEffect(() => {
    const listener: Listener = (next) => setCurrent(next);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);

  return (
    <div
      id="toast-root"
      aria-live="polite"
      aria-atomic="false"
      className="fixed bottom-4 right-4 left-4 sm:left-auto z-[10000] flex flex-col gap-2 sm:w-96 pointer-events-none"
    >
      {current.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`pointer-events-auto flex items-start gap-3 border rounded-2xl shadow-lg px-4 py-3 text-sm font-bold backdrop-blur-sm transition-all duration-300 ${
            KIND_STYLES[t.kind]
          } ${t.leaving ? "opacity-0 translate-y-2" : "opacity-100"}`}
        >
          <span aria-hidden="true" className="text-base leading-none mt-0.5">{KIND_ICON[t.kind]}</span>
          <p className="flex-1 leading-relaxed break-words">{t.message}</p>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => dismiss(t.id)}
            className="text-current/60 hover:text-current font-black leading-none p-1 -m-1"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
