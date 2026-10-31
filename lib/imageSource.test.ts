import { describe, expect, it } from "vitest";
import { hasMatchingImageMime, isAllowedAnalysisImageUrl, sniffImageMime } from "@/lib/imageSource";

describe("trusted image analysis URL policy", () => {
  it.each([
    "https://firebasestorage.googleapis.com/v0/b/bucket/o/image.jpg",
    "https://res.cloudinary.com/demo/image/upload/v1/venue.jpg",
    "https://citiviser.vercel.app/venue.jpg",
  ])("accepts exact trusted HTTPS host %s", (url) => {
    expect(isAllowedAnalysisImageUrl(url)).toBe(true);
  });

  it("normalizes a trailing DNS dot without broadening host matches", () => {
    expect(isAllowedAnalysisImageUrl("https://res.cloudinary.com./image/upload/venue.jpg")).toBe(true);
  });

  it.each([
    "https://evil.res.cloudinary.com/demo/image/upload/venue.jpg",
    "https://res.cloudinary.com.evil.example/demo/image/upload/venue.jpg",
    "https://attacker.firebasestorage.googleapis.com/image.jpg",
    "https://evil.citiviser.vercel.app/image.jpg",
    "http://res.cloudinary.com/demo/image/upload/venue.jpg",
    "https://user:pass@res.cloudinary.com/demo/image/upload/venue.jpg",
    "https://res.cloudinary.com:8443/demo/image/upload/venue.jpg",
    "https://res.cloudinary.com/demo/image/upload/venue.jpg#fragment",
    "data:image/png;base64,AAAA",
  ])("rejects untrusted or malformed image source %s", (url) => {
    expect(isAllowedAnalysisImageUrl(url)).toBe(false);
  });
});

describe("image binary signature validation", () => {
  it.each([
    ["image/jpeg", [0xff, 0xd8, 0xff, 0x00]],
    ["image/png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
    ["image/gif", [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]],
    ["image/webp", [0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]],
  ])("recognizes %s", (mime, signature) => {
    expect(sniffImageMime(Uint8Array.from(signature))).toBe(mime);
    expect(hasMatchingImageMime(Uint8Array.from(signature), mime)).toBe(true);
  });

  it("rejects content-type and file signature mismatches", () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0x00]);
    expect(hasMatchingImageMime(jpeg, "image/png")).toBe(false);
  });

  it("rejects unknown binary formats", () => {
    expect(sniffImageMime(Uint8Array.from([0x00, 0x01, 0x02, 0x03]))).toBeNull();
  });
});
