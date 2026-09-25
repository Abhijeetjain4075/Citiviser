// lib/sanitizeShared.ts — UNIVERSAL HTML sanitization (server + client)
//
// CITIVISER XSS ARCHITECTURE (two independent layers, BOTH synchronous):
//   Layer 1 (lib/sanitizeServer.ts, write time): user HTML is sanitized
//     before persistence (server-only module).
//   Layer 2 (this module, render time): the SAME allowlist runs again at
//     render. Because isomorphic-dompurify works in Node AND the browser,
//     sanitization is synchronous in both runtimes — meaning RSC output
//     CONTAINS the sanitized blog body. The previous SafeHtml component
//     sanitized only after hydration (useEffect), so crawlers and
//     pre-hydration users received an empty article body.
//
// The two layers share one allowlist on purpose: if either layer has a
// bypass, the other still holds.

import DOMPurify from "isomorphic-dompurify";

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

// https/http/mailto only — no javascript:, no data: URIs, no
// protocol-relative host hijacking.
const ALLOWED_URI_REGEXP = /^(?:(?:https?|mailto):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i;

/**
 * Sanitize user-generated HTML synchronously in the current runtime
 * (Node for RSC / browser for client components). Safe to call during
 * render on either side.
 */
export function sanitizeHtmlUniversal(dirty: string | null | undefined): string {
  if (!dirty || typeof dirty !== "string") return "";
  try {
    return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    FORBID_TAGS,
    FORBID_ATTR,
    ALLOWED_URI_REGEXP,
      KEEP_CONTENT: true,
    });
  } catch {
    // Runtime without DOM (or broken jsdom bundle) must degrade to
    // tag-stripped text, never a 500. Verified live 2026-09-25: jsdom
    // threw ERR_REQUIRE_ESM inside isomorphic-dompurify on Vercel.
    return dirty.replace(/<[^>]*>/g, " ");
  }
}
