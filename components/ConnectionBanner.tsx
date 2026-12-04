"use client";
import { useConnectionState } from "@/hooks/useRealtime";
import { WifiOff } from "lucide-react";

export default function ConnectionBanner() {
  const state = useConnectionState();

  if (state === "online") return null;

  return (
    <div className="fixed top-0 left-0 w-full z-banner bg-red-500 text-white text-xs font-bold text-center py-1.5 flex items-center justify-center gap-2 shadow-md">
      <WifiOff className="w-3.5 h-3.5" />
      {state === "offline" 
        ? "You are currently offline. Please check your internet connection." 
        : "Reconnecting to server..."}
    </div>
  );
}

