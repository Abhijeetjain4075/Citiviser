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
