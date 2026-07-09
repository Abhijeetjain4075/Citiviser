"use client";
// components/AuthExpiredHandler.tsx
//
// Completes a recovery flow that lib/errorMonitor.ts's autoFix() starts but
// never finishes: when a token-expiry/permission-denied error is caught,
// autoFix redirects the user to "/?auth=expired" -- but nothing was ever
// listening for that query param. The user landed on a normal homepage with
// an ignored, dead parameter and zero indication of why they were sent
// there or what to do next.
//
// This component is mounted once in app/page.tsx (the actual redirect
// target). It detects the param, shows a brief explanation, opens the
// existing LoginModal (never a page — see docs/AGENT_BRIEFING.md Invariant
// 5), and strips the param from the URL once handled so a refresh doesn't
// re-trigger it indefinitely.

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle } from "lucide-react";
import LoginModal from "@/components/LoginModal";

export default function AuthExpiredHandler() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [showLogin, setShowLogin] = useState(false);
  const [showBanner, setShowBanner] = useState(false);

  useEffect(() => {
    if (searchParams.get("auth") === "expired") {
      setShowBanner(true);
      setShowLogin(true);
      // Strip the param so refreshing the page doesn't re-trigger this —
      // the modal/banner only need to fire once, right after the redirect.
      router.replace("/", { scroll: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!showBanner) return <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />;

  return (
    <>
      {showBanner && (
        <div className="fixed top-0 inset-x-0 z-[100] bg-amber-50 border-b border-amber-200 px-4 py-3">
          <div className="max-w-4xl mx-auto flex items-center gap-2 text-sm text-amber-800">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>Your session expired. Please log in again to continue.</span>
            <button onClick={() => setShowBanner(false)} className="ml-auto text-amber-600 hover:text-amber-900 font-bold">×</button>
          </div>
        </div>
      )}
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />
    </>
  );
}
