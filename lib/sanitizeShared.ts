// lib/sanitizeShared.ts — UNIVERSAL HTML sanitization (server + client)
//
// CITIVISER XSS ARCHITECTURE (two independent layers, BOTH synchronous):
//   Layer 1 (lib/sanitizeServer.ts, write time): user HTML is sanitized
//     before persistence (server-only module).
//   Layer 2 (this module, render time): the SAME allowlist runs again at
//     render. Because sanitizePure is dependency-free, it runs identically
//     sanitization is synchronous in both runtimes — meaning RSC output
//     CONTAINS the sanitized blog body. The previous SafeHtml component
//     sanitized only after hydration (useEffect), so crawlers and
//     pre-hydration users received an empty article body.
//
// The two layers share one allowlist on purpose: if either layer has a
// bypass, the other still holds.


import { sanitizePure } from "./sanitizePure";

// NOTE 2026-09-25: isomorphic-dompurify was removed from this path after its
// jsdom chain threw ERR_REQUIRE_ESM on Vercel prod (500ing /blog/[slug]).
// sanitizePure enforces the same allowlist with zero dependencies.
export function sanitizeHtmlUniversal(dirty: string | null | undefined): string {
  return sanitizePure(dirty);
}
