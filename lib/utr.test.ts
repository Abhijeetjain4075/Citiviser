import { describe, expect, it } from "vitest";
import { canonicalUtr, checkUtr, UTR_ERROR_MESSAGES } from "./utr";

describe("UTR format and canonical form", () => {
  it("accepts 12 letters or digits and uppercases them", () => {
    expect(checkUtr("abcd1234ef56")).toEqual({ ok: true, utr: "ABCD1234EF56" });
    expect(checkUtr("  HDFC01234567  ")).toEqual({ ok: true, utr: "HDFC01234567" });
    expect(canonicalUtr(" abcd1234ef56 ")).toBe("ABCD1234EF56");
  });

  it("rejects a forged or placeholder reference", () => {
    expect(checkUtr("111111111111")).toEqual({ ok: false, reason: "obvious-placeholder" });
    expect(checkUtr("123456789012")).toEqual({ ok: false, reason: "obvious-placeholder" });
    expect(checkUtr("")).toEqual({ ok: false, reason: "empty" });
  });

  it("rejects a reference with inner spaces instead of silently joining it", () => {
    expect(checkUtr("ABCD 1234 5678")).toEqual({ ok: false, reason: "inner-whitespace" });
  });

  it("rejects wrong lengths and symbols", () => {
    expect(checkUtr("ABCD1234567")).toEqual({ ok: false, reason: "format" });
    expect(checkUtr("ABCD123456789")).toEqual({ ok: false, reason: "format" });
    expect(checkUtr("ABCD-1234567")).toEqual({ ok: false, reason: "format" });
  });

  it("has a clear message for every rejection reason", () => {
    for (const reason of ["empty", "inner-whitespace", "format", "obvious-placeholder"] as const) {
      expect(UTR_ERROR_MESSAGES[reason].length).toBeGreaterThan(10);
    }
  });
});
