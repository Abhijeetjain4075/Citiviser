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
// The two layers share the same allowlist on purpose: sanitizePure (lib/
// sanitizePure.ts) owns the only definition of it. This module used to also
// declare ALLOWED_TAGS / ALLOWED_ATTR / FORBID_TAGS / FORBID_ATTR /
// ALLOWED_URI_REGEXP, none of which were ever read — so the "one shared
// allowlist" invariant was actually spread across three drifting copies.
// Duplicated policy constants are gone; there is exactly one source of truth.

import "server-only";
import { sanitizePure } from "./sanitizePure";

/**
 * Sanitize user-generated HTML. Returns safe HTML for persistence.
 * Non-string / empty input yields "".
 */
export function sanitizeUserHtml(dirty: string | null | undefined): string {
  // Pure allowlist sanitizer (see sanitizePure): isomorphic-dompurify is
  // banned from server paths after its jsdom chain crashed Vercel prod.
  return sanitizePure(dirty);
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
