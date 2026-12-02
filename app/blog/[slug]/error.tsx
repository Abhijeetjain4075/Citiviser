"use client";
//
// app/blog/[slug]/error.tsx
//
// Catches render errors on /blog/[slug] pages and surfaces them
// to the user (and to us) instead of the generic 500 screen.

import { useEffect } from "react";
import Link from "next/link";

export default function BlogError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[blog/[slug] error]", error);
  }, [error]);
  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="max-w-lg w-full bg-white rounded-3xl border border-rose-200 shadow-lg p-8 text-center">
        <h1 className="text-2xl font-black text-slate-900 mb-3">Article could not be rendered</h1>
        <p className="text-sm text-slate-600 mb-2 font-mono break-all">{error.message}</p>
        {error.digest && <p className="text-xs text-slate-500 mb-6 font-mono">digest: {error.digest}</p>}
        <div className="flex gap-3 justify-center">
          <button onClick={reset} className="px-5 py-2.5 bg-slate-900 text-white text-sm font-bold rounded-xl">Try again</button>
          <Link href="/blog" className="px-5 py-2.5 bg-slate-100 text-slate-700 text-sm font-bold rounded-xl">Back to journal</Link>
        </div>
      </div>
    </main>
  );
}
