// lib/refundNote.ts — the host's refund note must not become a store of
// personal or payment data.
//
// The note is optional and short. It exists so the host can say what happened
// ("sent from my UPI app, ref last 4 digits 1234"), not to record bank
// credentials, account numbers, card data, phone numbers or screenshots. Every
// write path (server action and repository) runs this check before saving.

export const REFUND_NOTE_MAX_LENGTH = 200;

// An email address and a UPI ID have the same shape: local@domain.
const EMAIL_OR_UPI_ID = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|[A-Za-z0-9._-]{2,}@[A-Za-z]{2,}/;
const URL = /(?:https?:\/\/|www\.)/i;
// Account numbers, card numbers and phone numbers. Groups are compacted first,
// so "1234 5678 9012" is caught as one 12-digit run.
const LONG_DIGIT_RUN = /\d{9,}/;
const IFSC = /\b[A-Z]{4}0[A-Z0-9]{6}\b/i;
const SECRET_WORDS =
  /\b(?:cvv|cvc|otp|password|passcode|pin|aadhaar|aadhar|ifsc|net\s*banking|card\s*(?:number|no)|account\s*(?:number|no)|upi\s*(?:id|pin)|username)\b/i;

export type RefundNoteCheck =
  | { ok: true; note: string | null }
  | { ok: false; error: string };

function normalise(raw: string | null | undefined): string {
  return String(raw ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Returns the note to store (trimmed, single-spaced, or null when empty) or a
 * message the host can act on. A refused note is never truncated silently:
 * cutting personal data in half would still store personal data.
 */
export function checkRefundNote(raw: string | null | undefined): RefundNoteCheck {
  const note = normalise(raw);
  if (!note) return { ok: true, note: null };

  if (note.length > REFUND_NOTE_MAX_LENGTH) {
    return {
      ok: false,
      error: `Keep the refund note to ${REFUND_NOTE_MAX_LENGTH} characters or fewer.`,
    };
  }
  if (EMAIL_OR_UPI_ID.test(note) || URL.test(note)) {
    return {
      ok: false,
      error: "Remove email addresses, UPI IDs and links. The refund note must not hold personal data.",
    };
  }
  if (LONG_DIGIT_RUN.test(note.replace(/[\s-]/g, ""))) {
    return {
      ok: false,
      error: "Remove long numbers such as account, card or phone numbers. Keep at most the last 4 digits of a reference.",
    };
  }
  if (IFSC.test(note)) {
    return { ok: false, error: "Remove the bank branch code (IFSC) from the note." };
  }
  if (SECRET_WORDS.test(note)) {
    return {
      ok: false,
      error: "Remove bank credentials, PINs and document numbers. Never enter them in the app.",
    };
  }

  return { ok: true, note };
}
