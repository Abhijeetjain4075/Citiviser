import { describe, expect, it } from "vitest";
import {
  AUTHORITY_EVIDENCE_CONTENT_TYPES,
  MAX_AUTHORITY_EVIDENCE_BYTES,
  inspectAuthorityEvidence,
} from "./venueAuthorityEvidence";

describe("inspectAuthorityEvidence", () => {
  it("accepts a PDF with the expected size and produces a SHA-256 digest", () => {
    const bytes = new TextEncoder().encode("%PDF-1.7");
    const result = inspectAuthorityEvidence(bytes, "application/pdf", bytes.length);
    expect(result.contentType).toBe("application/pdf");
    expect(result.size).toBe(bytes.length);
    expect(result.sha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it("recognises PNG and JPEG signatures", () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff]);
    expect(inspectAuthorityEvidence(png, "image/png", png.length).contentType).toBe("image/png");
    expect(inspectAuthorityEvidence(jpeg, "image/jpeg", jpeg.length).contentType).toBe("image/jpeg");
  });

  it("rejects browser-declared MIME types that do not match file signatures", () => {
    const bytes = new TextEncoder().encode("%PDF-1.7");
    expect(() => inspectAuthorityEvidence(bytes, "image/png", bytes.length)).toThrow(/does not match/i);
  });

  it("rejects unsupported media types and empty files", () => {
    const bytes = new TextEncoder().encode("not a supported file");
    expect(() => inspectAuthorityEvidence(bytes, "text/plain", bytes.length)).toThrow(/Only PDF/i);
    expect(() => inspectAuthorityEvidence(new Uint8Array(), "application/pdf", 0)).toThrow(/outside the allowed range/i);
    expect(AUTHORITY_EVIDENCE_CONTENT_TYPES).toEqual(["application/pdf", "image/png", "image/jpeg"]);
  });

  it("rejects size mismatches and over-limit files before hashing", () => {
    const bytes = new TextEncoder().encode("%PDF-1.7");
    expect(() => inspectAuthorityEvidence(bytes, "application/pdf", bytes.length + 1)).toThrow(/does not match/i);
    expect(() => inspectAuthorityEvidence(bytes, "application/pdf", MAX_AUTHORITY_EVIDENCE_BYTES + 1)).toThrow(/outside the allowed range/i);
  });
});
