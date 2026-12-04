"use client";
// components/AuthExpiredHandler.tsx
//
// Completes TWO recovery flows that redirect to "/" with a query param but
// never had anything listening for it -- the same dead-end bug, found at
// two separate trigger points:
//   1. lib/errorMonitor.ts's autoFix() redirects to "/?auth=expired" on a
//      caught token-expiry/permission-denied error.
//   2. components/SiloRedirector.tsx redirects a logged-out user hitting a
//      protected /host/* route to "/?auth=required".
// Both landed the user on a normal homepage with an ignored URL param and
// zero indication of what happened or what to do next.
//
// Mounted once in app/page.tsx (the actual redirect target for both). Opens
// the existing LoginModal (never a page -- see docs/AGENT_BRIEFING.md
// Invariant 5) with a message matched to which case triggered it, and
// strips the param via router.replace() so a refresh doesn't re-trigger it.

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle } from "lucide-react";
import LoginModal from "@/components/LoginModal";
import { getSupabaseBrowser } from "@/lib/supabase/client";

export default function AuthExpiredHandler() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [showLogin, setShowLogin] = useState(false);
  const [bannerText, setBannerText] = useState<string | null>(null);

  useEffect(() => {
    const authParam = searchParams.get("auth");
    if (authParam !== "expired" && authParam !== "required") return;

    let cancelled = false;
    const next = searchParams.get("next");
    const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";

    // A protected server request can race the browser's OAuth/session
    // hydration. Never open a login modal merely because that stale redirect
    // parameter exists: first ask Supabase whether a valid session is already
    // present in the browser's persistent SSR storage.
    (async () => {
      const supabase = getSupabaseBrowser();
      const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
      if (cancelled) return;
      if (data.session) {
        router.replace(safeNext, { scroll: false });
        return;
      }

      setBannerText(
        authParam === "expired"
          ? "Your session expired. Please log in again to continue."
          : "Please log in to access that page."
      );
      setShowLogin(true);
      router.replace("/", { scroll: false });
    })().catch(() => {
      if (cancelled) return;
      setBannerText("Please log in to access that page.");
      setShowLogin(true);
      router.replace("/", { scroll: false });
    });

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!bannerText) return <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />;

  return (
    <>
      <div className="fixed top-0 inset-x-0 z-banner bg-amber-50 border-b border-amber-200 px-4 py-3">
        <div className="max-w-4xl mx-auto flex items-center gap-2 text-sm text-amber-800">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          <span>{bannerText}</span>
          <button onClick={() => setBannerText(null)} className="ml-auto text-amber-600 hover:text-amber-900 font-bold">×</button>
        </div>
      </div>
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />
    </>
  );
}
