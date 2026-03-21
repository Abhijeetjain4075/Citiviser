"use client";
import React from "react";

// This is the wrapper that goes in your layout.tsx
export function RealtimeToastProvider({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      {/* Toast notifications will mount here in the future */}
      <div id="toast-root" className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none" />
    </>
  );
}

