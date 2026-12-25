import { describe, expect, it } from "vitest";
import { checkRefundNote, REFUND_NOTE_MAX_LENGTH } from "./refundNote";

describe("checkRefundNote", () => {
  it("accepts a short ordinary note and normalises whitespace", () => {
    const result = checkRefundNote("  sent from   my UPI app,\nref last 4 digits 1234 ");
    expect(result).toEqual({ ok: true, note: "sent from my UPI app, ref last 4 digits 1234" });
  });

  it("treats an empty or missing note as no note", () => {
    expect(checkRefundNote("")).toEqual({ ok: true, note: null });
    expect(checkRefundNote("   ")).toEqual({ ok: true, note: null });
    expect(checkRefundNote(null)).toEqual({ ok: true, note: null });
    expect(checkRefundNote(undefined)).toEqual({ ok: true, note: null });
  });

  it("caps the note length at the published maximum", () => {
    expect(checkRefundNote("a".repeat(REFUND_NOTE_MAX_LENGTH)).ok).toBe(true);
    const tooLong = checkRefundNote("a".repeat(REFUND_NOTE_MAX_LENGTH + 1));
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.error).toMatch(/200 characters/);
  });

  it("refuses email addresses, UPI IDs and links", () => {
    for (const note of [
      "guest email rahul@example.com",
      "paid to rahul.k@okhdfcbank",
      "see https://example.com/proof",
      "screenshot at www.example.com",
    ]) {
      const result = checkRefundNote(note);
      expect(result.ok).toBe(false);
    }
  });

  it("refuses long digit runs, grouped or not", () => {
    for (const note of [
      "account 123456789012",
      "card 1234 5678 9012 3456",
      "phone 9876543210",
      "acct 1234-5678-9012",
    ]) {
      const result = checkRefundNote(note);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toMatch(/long numbers/i);
    }
  });

  it("refuses an IFSC code and banking secret words", () => {
    for (const note of [
      "IFSC HDFC0001234",
      "cvv 123",
      "otp 445566",
      "account number changed",
      "aadhaar copy attached",
      "upi pin reset",
    ]) {
      expect(checkRefundNote(note).ok).toBe(false);
    }
  });

  it("still accepts the last four digits of a reference", () => {
    expect(checkRefundNote("ref 1234").ok).toBe(true);
    expect(checkRefundNote("UTR ending 9876").ok).toBe(true);
  });
});
