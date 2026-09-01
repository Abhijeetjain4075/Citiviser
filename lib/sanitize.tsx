// lib/sanitize.tsx — HTML sanitization for user-supplied content
//
// v3: SafeHtml is now a UNIVERSAL component — it sanitizes synchronously
// during render in BOTH runtimes (RSC server render + client hydration)
// via lib/sanitizeShared.ts (isomorphic-dompurify). This means the blog
// body is present in the server HTML: crawlers index it, and users never
// see an empty-then-pop-in article. The client-side re-sanitization at
// hydration is retained as the second defense layer (write-time
// sanitization in lib/sanitizeServer.ts is the first).
//
// History: the original SafeHtml sanitized only in a useEffect — correct
// against XSS, but it emitted an empty container during SSR, hiding every
// sanitized article body from Googlebot and pre-hydration readers.

import { sanitizeHtmlUniversal } from "@/lib/sanitizeShared";

export interface SafeHtmlProps {
  html:       string | null | undefined;
  className?: string;
  as?:        "div" | "section" | "article" | "main" | "span" | "p";
}

/** Renders sanitized HTML synchronously in RSC and client render. */
export function SafeHtml({ html, className, as = "div" }: SafeHtmlProps) {
  if (!html) return null;
  const Tag = as as any;
  return <Tag className={className} dangerouslySetInnerHTML={{ __html: sanitizeHtmlUniversal(html) }} />;
}

/** Synchronous universal sanitizer — same allowlist as SafeHtml. */
export function sanitizeHtml(dirty: string | null | undefined): string {
  return sanitizeHtmlUniversal(dirty);
}
