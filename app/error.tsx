"use client";

import { useEffect, useState, startTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertOctagon, RefreshCcw, WifiOff, ServerCrash, TerminalSquare } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  const [isOffline, setIsOffline] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [isAttemptingRepair, setIsAttemptingRepair] = useState(false);

  // ── 1. SYSTEM-LEVEL DIAGNOSTICS & TELEMETRY ──────────────────────────────
  useEffect(() => {
    // A. Check if the error is just a user network drop
    if (typeof window !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
    }

    // B. Secure Telemetry Payload — sent to /api/log-error (rate-limited
    //    per IP). The previous version left a commented-out fetch here
    //    so the dashboard never saw the error.
    const errorPayload = {
      message:     error.message,
      digest:      error.digest,
      stack:       error.stack?.slice(0, 8000),  // cap stack size
      url:         typeof window !== "undefined" ? window.location.href : "server",
      time:        new Date().toISOString(),
      userAgent:   typeof window !== "undefined" ? navigator.userAgent : "unknown",
      category:    "global-error-boundary",
      retryAttempt: retryCount,
    };

    // C. Fire-and-forget. We never block the UI on telemetry.
    fetch("/api/log-error", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify(errorPayload),
    }).catch(() => { /* the endpoint has its own rate-limit + error log */ });

    // D. Auto-Recovery Attempt (If it's the first time it failed, try to silently fix it)
    if (retryCount === 0 && !isOffline) {
      handleSystemReset();
    }
    // handleSystemReset is intentionally excluded — it's a stable
    // function that triggers router.refresh; we don't want it in the
    // effect's dep array.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error, retryCount, isOffline]);

  // ── 2. AUTONOMOUS CACHE PURGE & REPAIR ───────────────────────────────────
  const handleSystemReset = () => {
    setIsAttemptingRepair(true);
    setRetryCount((prev) => prev + 1);

    // In Next.js 15+, calling reset() alone doesn't clear corrupted server cache.
    // We must wrap it in a transition and force a hard router refresh.
    startTransition(() => {
      router.refresh(); // Purges corrupted Next.js Edge Cache
      reset();          // Re-mounts the React Component Tree
      
      setTimeout(() => {
        setIsAttemptingRepair(false);
      }, 1000);
    });
  };

  // Determine the exact visual state based on system diagnosis
  const isNetworkIssue = isOffline || error.message.toLowerCase().includes("fetch");
  const ErrorIcon = isNetworkIssue ? WifiOff : ServerCrash;
  const systemMessage = isNetworkIssue 
    ? "We lost connection to your device. Please check your internet." 
    : "Our servers hit a temporary snag. The system is auto-repairing.";

  return (
    <main className="min-h-[85vh] flex items-center justify-center bg-gray-50/50 p-5 selection:bg-[#F26B21] selection:text-white">
      <div className="max-w-md w-full bg-white rounded-[2rem] border border-gray-100 shadow-[0_20px_40px_rgba(0,0,0,0.06)] p-8 text-center animate-in fade-in zoom-in-95 duration-500">
        
        {/* ── 3. DIAGNOSTIC UI ──────────────────────────────────────────────── */}
        <div className="relative w-24 h-24 mx-auto mb-6 flex items-center justify-center">
          <div className={`absolute inset-0 rounded-full animate-ping opacity-75 ${isAttemptingRepair ? 'bg-[#0A4D92]/20' : 'bg-[#F26B21]/15'}`}></div>
          <div className={`relative w-full h-full rounded-full flex items-center justify-center border-2 ${isAttemptingRepair ? 'border-[#0A4D92]/30 bg-[#0A4D92]/5' : 'border-[#F26B21]/30 bg-[#F26B21]/5'}`}>
            {isAttemptingRepair ? (
               <RefreshCcw className="w-10 h-10 text-[#0A4D92] animate-spin" strokeWidth={2.5} />
            ) : (
               <ErrorIcon className={`w-10 h-10 ${isNetworkIssue ? 'text-gray-500' : 'text-[#F26B21]'}`} strokeWidth={2.5} />
            )}
          </div>
        </div>

        <h1 className="font-black text-2xl text-gray-900 mb-2 tracking-tight">
          {isAttemptingRepair ? "System Repairing..." : "Connection Interrupted"}
        </h1>
        
        <p className="text-[14px] text-gray-500 font-medium mb-8 leading-relaxed px-2">
          {systemMessage}
        </p>

        {/* ── 4. SYSTEM RECOVERY CONTROLS ───────────────────────────────────── */}
        <div className="space-y-3">
          <button 
            onClick={handleSystemReset}
            disabled={isAttemptingRepair}
            className="w-full flex items-center justify-center gap-2 py-4 bg-[#0A4D92] text-white font-black text-[15px] rounded-xl shadow-lg shadow-[#0A4D92]/20 hover:bg-[#083d75] active:scale-95 transition-all disabled:opacity-70 disabled:active:scale-100"
          >
            {isAttemptingRepair ? "Reconnecting..." : "Force System Refresh"}
          </button>

          <Link 
            href="/"
            className="w-full flex items-center justify-center gap-2 py-4 bg-white border-2 border-gray-100 text-gray-900 font-black text-[15px] rounded-xl hover:border-[#0A4D92] hover:text-[#0A4D92] active:scale-95 transition-all shadow-sm"
          >
            Return to Safe Zone (Home)
          </Link>
        </div>

        {/* ── 5. ENGINEERING DIGEST ─────────────────────────────────────────── */}
        <div className="mt-8 pt-6 border-t border-gray-100 flex flex-col items-center gap-2">
          {error.digest && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-md text-[10px] font-mono text-gray-500">
              <TerminalSquare className="w-3 h-3" />
              Trace: {error.digest}
            </div>
          )}
          <span className="text-[11px] font-bold text-gray-400 uppercase tracking-widest">
            Citiviser Server Protocol
          </span>
        </div>

      </div>
    </main>
  );
}

