// lib/utr.ts — canonical UTR (UPI bank reference) format rules.
//
// A UTR is a reference number the guest reads from their own bank or UPI app.
// It is NOT proof of payment. Citiviser only checks the shape and keeps a
// global ledger so the same reference cannot be claimed twice.
//
// Canonical form: letters uppercased, no surrounding whitespace. Inner
// whitespace or separators are rejected instead of being stripped: a space or
// dash inside a reference is almost always a typing error, and silently
// removing it could turn a mistyped reference into a different, valid one.

export const UTR_LENGTH = 12;
export const UTR_PATTERN = /^[A-Z0-9]{12}$/;

export type UtrCheck =
  | { ok: true; utr: string }
  | { ok: false; reason: "empty" | "inner-whitespace" | "format" | "obvious-placeholder" };

// Values that are never real bank references. Kept small and conservative:
// a legitimate reference is rejected only when it is an obvious placeholder.
function isObviousPlaceholder(utr: string): boolean {
  if (/^(.)\1{11}$/.test(utr)) return true;
  if (utr === "123456789012" || utr === "098765432109") return true;
  return false;
}

export function canonicalUtr(raw: string): string {
  return raw.trim().toUpperCase();
}

export function checkUtr(raw: string | null | undefined): UtrCheck {
  const value = (raw ?? "").trim();
  if (!value) return { ok: false, reason: "empty" };
  if (/\s/.test(value)) return { ok: false, reason: "inner-whitespace" };
  const utr = canonicalUtr(value);
  if (!UTR_PATTERN.test(utr)) return { ok: false, reason: "format" };
  if (isObviousPlaceholder(utr)) return { ok: false, reason: "obvious-placeholder" };
  return { ok: true, utr };
}

export const UTR_ERROR_MESSAGES: Record<Exclude<UtrCheck, { ok: true }>["reason"], string> = {
  empty: "Enter the 12-character UTR from your bank or UPI app.",
  "inner-whitespace": "Remove spaces from the UTR. It has 12 letters or digits with no spaces.",
  format: "UTR must be exactly 12 letters or digits.",
  "obvious-placeholder": "This looks like a placeholder, not a real UTR. Enter the reference from your bank or UPI app.",
};
