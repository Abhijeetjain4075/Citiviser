import { createHash } from "node:crypto";

export const MAX_AUTHORITY_EVIDENCE_BYTES = 10 * 1024 * 1024;

export const AUTHORITY_EVIDENCE_CONTENT_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
] as const;

export type AuthorityEvidenceContentType = typeof AUTHORITY_EVIDENCE_CONTENT_TYPES[number];

const SIGNATURES: Record<AuthorityEvidenceContentType, (bytes: Uint8Array) => boolean> = {
  "application/pdf": (bytes) =>
    bytes.length >= 5 &&
    bytes[0] === 0x25 && bytes[1] === 0x50 &&
    bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d,
  "image/png": (bytes) =>
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 &&
    bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a &&
    bytes[6] === 0x1a && bytes[7] === 0x0a,
  "image/jpeg": (bytes) =>
    bytes.length >= 3 &&
    bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
};

/**
 * Inspect uploaded authority evidence without trusting the browser's MIME
 * header or filename. The caller must still perform malware scanning before
 * making this evidence available for human review in a public workflow.
 */
export function inspectAuthorityEvidence(
  bytes: Uint8Array,
  expectedContentType: string,
  expectedSize: number,
): { contentType: AuthorityEvidenceContentType; size: number; sha256: string } {
  if (!Number.isSafeInteger(expectedSize) || expectedSize < 1 || expectedSize > MAX_AUTHORITY_EVIDENCE_BYTES) {
    throw new Error("Evidence file size is outside the allowed range.");
  }
  if (bytes.byteLength !== expectedSize) {
    throw new Error("Uploaded evidence size does not match the issued upload.");
  }
  if (bytes.byteLength > MAX_AUTHORITY_EVIDENCE_BYTES) {
    throw new Error("Evidence file is larger than the 10 MB limit.");
  }
  if (!AUTHORITY_EVIDENCE_CONTENT_TYPES.includes(expectedContentType as AuthorityEvidenceContentType)) {
    throw new Error("Only PDF, PNG and JPEG evidence files are accepted.");
  }

  const contentType = expectedContentType as AuthorityEvidenceContentType;
  if (!SIGNATURES[contentType](bytes)) {
    throw new Error("The uploaded file content does not match its declared file type.");
  }

  return {
    contentType,
    size: bytes.byteLength,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}
