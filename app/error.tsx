"use client";
import { useEffect } from "react";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Only log in development
    if (process.env.NODE_ENV === "development") {
      console.error("[Citiviser Error]", error);
    }
  }, [error]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center">
      <div className="text-center max-w-md px-4">
        <div className="text-5xl mb-4">⚠️</div>
        <h2 className="font-display font-black text-2xl text-slate-900 mb-3">Something went wrong</h2>
        <p className="text-slate-500 text-sm mb-8 leading-relaxed">
          {error.message || "An unexpected error occurred. Please try again."}
        </p>
        <button onClick={reset}
          className="px-6 py-3 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all">
          Try Again
        </button>
      </div>
    </div>
  );
}
