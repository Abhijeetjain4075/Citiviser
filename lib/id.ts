// lib/id.ts — Crypto-quality ID generator
//
// Same shape as Firestore's auto-IDs (20-char URL-safe string), so we
// can preserve ID references in the migration. The prefix lets the
// logs tell the type at a glance: "book_xxx" vs "lead_xxx".

import { randomBytes } from "crypto";

const PREFIX_LENGTH = 6;

export function generateId(prefix?: string): string {
  const id = randomBytes(15).toString("base64url");
  return prefix ? `${prefix.slice(0, PREFIX_LENGTH)}_${id}` : id;
}
