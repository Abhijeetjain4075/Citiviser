import { describe, it, expect } from "vitest";
import { isAllowedImageUrl, resolveCover } from "./cover";

describe("cover truth (verified live 2026-09-25)", () => {
  it("rejects Cloudinary demo assets", () => {
    expect(
      isAllowedImageUrl(
        "https://res.cloudinary.com/dxkbnsc8e/image/upload/samples/chair-and-coffee-table.jpg"
      )
    ).toBe(false);
    expect(
      isAllowedImageUrl(
        "https://res.cloudinary.com/dxkbnsc8e/image/upload/cld-sample-4.jpg"
      )
    ).toBe(false);
  });
  it("accepts only exact allowlisted provider hostnames", () => {
    for (const hostname of [
      "firebasestorage.googleapis.com",
      "storage.googleapis.com",
      "lh3.googleusercontent.com",
      "lh4.googleusercontent.com",
      "lh5.googleusercontent.com",
      "lh6.googleusercontent.com",
      "res.cloudinary.com",
      "images.unsplash.com",
      "www.gstatic.com",
      "gen.pollinations.ai",
    ]) {
      expect(isAllowedImageUrl(`https://${hostname}/image.jpg`)).toBe(true);
    }
  });

  it.each([
    "https://evil.res.cloudinary.com/demo/image/upload/venue.jpg",
    "https://res.cloudinary.com.evil.example/demo/image/upload/venue.jpg",
    "https://attacker.storage.googleapis.com/venue.jpg",
    "https://lh3.googleusercontent.com.attacker.example/venue.jpg",
    "https://cdn.images.unsplash.com.attacker.example/venue.jpg",
    "https://evil.gen.pollinations.ai/venue.jpg",
  ])("rejects a provider lookalike or untrusted subdomain: %s", (url) => {
    expect(isAllowedImageUrl(url)).toBe(false);
  });

  it.each([
    "http://res.cloudinary.com/demo/image/upload/venue.jpg",
    "https://user:pass@res.cloudinary.com/demo/image/upload/venue.jpg",
    "https://res.cloudinary.com:8443/demo/image/upload/venue.jpg",
    "https://res.cloudinary.com/demo/image/upload/venue.jpg#fragment",
    "data:image/png;base64,AAAA",
  ])("rejects unsafe URL components: %s", (url) => {
    expect(isAllowedImageUrl(url)).toBe(false);
  });

  it("accepts real Cloudinary uploads", () => {
    expect(
      isAllowedImageUrl(
        "https://res.cloudinary.com/dxkbnsc8e/image/upload/v1774363073/kclauf4urhzgpuwn717a.png"
      )
    ).toBe(true);
  });
  it("maps the verified PNG-advisory creative by slug", () => {
    expect(
      resolveCover(
        "https://res.cloudinary.com/dxkbnsc8e/image/upload/samples/chair-and-coffee-table.jpg",
        "Venue Guide",
        "citiviser-png-transition-advisory"
      )
    ).toContain("kclauf4urhzgpuwn717a");
  });
  it("falls back per category for demo covers without mapping", () => {
    const out = resolveCover(
      "https://res.cloudinary.com/dxkbnsc8e/image/upload/samples/bicycle.jpg",
      "Wedding Tips"
    );
    expect(out).toContain("images.unsplash.com");
  });
});
