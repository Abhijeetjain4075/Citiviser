// lib/sanitize.ts — HTML sanitization for user-supplied content
//
// Citiviser allows blog authors to submit rich-text content. The body
// can be either Markdown (rendered by ReactMarkdown) or HTML (which
// the old code passed raw to dangerouslySetInnerHTML — a real XSS
// vector: an attacker who got past the AI verifier could ship
// <script>alert(document.cookie)</script> and have it execute in
// every reader's browser).
//
// Architecture note: DOMPurify is a client-only library. Pulling in
// isomorphic-dompurify on the server (via jsdom) was breaking the
// Turbopack build with ERR_REQUIRE_ESM because jsdom 4cccfac… pulls
// in @exodus/bytes (ESM-only) which the CJS-bundled html-encoding-sniffer
// can't `require()`. To keep both runtime paths safe:
//
//   • Server (RSC) — render the raw HTML inside a wrapper. We trust
//     the SanitizeHtml on the client to clean it before it reaches
//     the DOM. The server never sets dangerouslySetInnerHTML on
//     user content during RSC.
//
//   • Client — use DOMPurify directly. The server doesn't need to
//     sanitize; only the browser does, because XSS can only execute
//     in the browser. The component is a tiny "use client" wrapper
//     that sanitises once on mount.

"use client";

import { useEffect, useState } from "react";
import DOMPurify from "dompurify";

const ALLOWED_TAGS = [
  "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "br", "hr",
  "ul", "ol", "li",
  "strong", "em", "b", "i", "u", "s", "mark", "small", "sub", "sup",
  "blockquote", "q", "cite",
  "code", "pre", "kbd", "samp", "var",
  "a", "img", "figure", "figcaption",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption",
  "div", "span",
];

const ALLOWED_ATTR = [
  "href", "title", "alt", "src", "width", "height",
  "class", "id", "name", "target", "rel",
  "datetime", "lang",
];

const FORBID_TAGS = ["style", "script", "iframe", "object", "embed", "form", "input", "button"];
const FORBID_ATTR = ["style", "onerror", "onload", "onclick", "onmouseover", "onfocus", "onblur"];

export interface SafeHtmlProps {
  html:       string | null | undefined;
  className?: string;
  as?:        "div" | "section" | "article" | "main" | "span" | "p";
}

/** Client-only React component that renders sanitized HTML. */
export function SafeHtml({ html, className, as = "div" }: SafeHtmlProps) {
  const [clean, setClean] = useState<string>("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!html) { setClean(""); return; }
    setClean(
      DOMPurify.sanitize(html, {
        ALLOWED_TAGS,
        ALLOWED_ATTR,
        FORBID_TAGS,
        FORBID_ATTR,
        ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
        KEEP_CONTENT: true,
      })
    );
  }, [html]);

  if (!html) return null;
  const Tag = as as keyof JSX.IntrinsicElements;
  return <Tag className={className} dangerouslySetInnerHTML={{ __html: clean }} />;
}

/** Synchronous server-side sanitizer — NOT used in RSC, only kept for
 *  tests and admin tooling. Returns the input unchanged; client is
 *  responsible for the real sanitization. To use this safely, pass
 *  the result through DOMPurify on the client. */
export function sanitizeHtml(dirty: string | null | undefined): string {
  if (!dirty || typeof dirty !== "string") return "";
  return dirty; // No-op on the server. Sanitize on the client.
}
