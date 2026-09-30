"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { Loader2, ShieldAlert } from "lucide-react";

function safeNext(value: string | null): string {
  return value?.startsWith("/") && !value.startsWith("//") ? value : "/";
}

/**
 * Dedicated OAuth completion boundary.
 *
 * Supabase documents that Next.js prefetch/navigation can race the browser
 * while OAuth access/refresh tokens are still being processed. This page is
 * intentionally a no-prefetch landing point: it waits until the browser can
 * read the newly established session before navigating to the requested page.
 */
export default function AuthCompletePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseBrowser();
    const next = safeNext(searchParams.get("next"));

    if (!supabase) {
      setError("Sign-in is temporarily unavailable. Please try again.");
      return () => { cancelled = true; };
    }

    let attempts = 0;
    const finish = async () => {
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (cancelled) return;

        if (sessionError) throw sessionError;
        if (data.session) {
          // Confirm the browser-side Auth SDK has the same authenticated
          // identity before leaving this no-prefetch boundary.
          const { data: userData, error: userError } = await supabase.auth.getUser();
          if (!userError && userData.user) {
            router.replace(next, { scroll: false });
            return;
          }
        }

        attempts += 1;
        if (attempts < 20) {
          window.setTimeout(finish, 100);
          return;
        }
        setError("Google sign-in completed, but the session could not be restored. Please start sign-in again.");
      } catch {
        attempts += 1;
        if (!cancelled && attempts < 20) {
          window.setTimeout(finish, 100);
        } else if (!cancelled) {
          setError("Google sign-in completed, but the session could not be restored. Please start sign-in again.");
        }
      }
    };

    finish();
    return () => { cancelled = true; };
  }, [router, searchParams]);

  if (error) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-50 px-5">
        <div className="max-w-md w-full rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-xl">
          <ShieldAlert className="w-10 h-10 text-amber-500 mx-auto mb-4" />
          <h1 className="text-xl font-black text-slate-900 mb-2">Sign-in needs another attempt</h1>
          <p className="text-sm text-slate-600 mb-6">{error}</p>
          <button
            type="button"
            onClick={() => router.replace("/")}
            className="w-full rounded-xl bg-[#0A4D92] px-5 py-3 font-bold text-white"
          >
            Return to Citiviser
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 px-5">
      <div className="text-center">
        <Loader2 className="w-10 h-10 text-[#0A4D92] animate-spin mx-auto mb-4" aria-hidden="true" />
        <h1 className="text-lg font-black text-slate-900">Completing sign-in…</h1>
        <p className="text-sm text-slate-500 mt-2">Securing your Citiviser session.</p>
      </div>
    </main>
  );
}
