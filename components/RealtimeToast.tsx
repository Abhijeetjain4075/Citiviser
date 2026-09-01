"use client";
// components/RealtimeToast.tsx — layout wrapper hosting the toast system.
// The real toast implementation lives in components/Toast.tsx (toast API +
// ToastViewport). This wrapper keeps the layout import surface stable.

import React from "react";
import { ToastViewport } from "@/components/Toast";

export function RealtimeToastProvider({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <ToastViewport />
    </>
  );
}
