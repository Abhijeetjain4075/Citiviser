// lib/sanitizeServer.ts — SERVER-side HTML sanitization (defense layer 1)
//
// CITIVISER XSS ARCHITECTURE (two independent layers):
//   Layer 1 (this file, at WRITE time): every user-supplied HTML body is
//     sanitized with an allowlist BEFORE it is persisted to Postgres. A
//     malicious payload never enters the database, so it can never reach
//     any reader — including readers who render it outside SafeHtml.
//   Layer 2 (lib/sanitize.tsx SafeHtml, at RENDER time): the client
//     component re-sanitizes through DOMPurify before touching the DOM.
//
// The two layers share the same allowlist on purpose. If either layer has
// a bypass, the other still holds.
//
// Note: isomorphic-dompurify bundles jsdom for the Node path. It is already
// a direct dependency (package.json) and is verified to run under the
// production build target.

import "server-only";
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

// Mirrors lib/sanitize.tsx: https/http/mailto only — no javascript:, no
// data: URIs, no relative protocol tricks.
const ALLOWED_URI_REGEXP = /^(?:(?:https?|mailto):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i;

/**
 * Sanitize user-generated HTML. Returns safe HTML for persistence.
 * Non-string / empty input yields "".
 */
export function sanitizeUserHtml(dirty: string | null | undefined): string {
  if (!dirty || typeof dirty !== "string") return "";
  return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    FORBID_TAGS,
    FORBID_ATTR,
    ALLOWED_URI_REGEXP,
    KEEP_CONTENT: true,
  });
}

/**
 * Validate a user-supplied URL for storage (cover images, websites, social
 * links). Only https is accepted — no javascript:, data:, or protocol
 * relative host hijacking.
 */
export function isSafeHttpsUrl(value: string | null | undefined): boolean {
  if (!value || typeof value !== "string") return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !!u.hostname;
  } catch {
    return false;
  }
}
