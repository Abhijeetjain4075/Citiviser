import { describe, expect, it } from "vitest";
import {
  assertBlogPublicationAllowed,
  evaluateBlogPublicationPolicy,
  PAYMENT_BOOKING_CLARIFICATION,
} from "./blogPublicationPolicy";

describe("blog publication policy", () => {
  it("allows a factual venue guide that does not make unsupported product promises", () => {
    const result = evaluateBlogPublicationPolicy({
      title: "How to compare event venues",
      body: "Compare capacity, location, written inclusions, cancellation terms, and the host's availability response before deciding.",
    });
    expect(result).toEqual({ allowed: true, violations: [] });
  });

  it.each([
    "Direct UPI payments to hosts and AI-verified fraud protection ensure a secure and hassle-free experience.",
    "Our platform provides AI-verified fraud protection for added security.",
    "20% UPI advance and AI-verified fraud protection provide peace of mind.",
  ])("blocks unsupported AI fraud-protection language: %s", (body) => {
    const result = evaluateBlogPublicationPolicy({ title: "Payment and venue guide", body });
    expect(result.allowed).toBe(false);
    expect(result.violations.some((x) => x.code === "unsupported-product-claim")).toBe(true);
  });

  it("blocks an explicit verified-inventory claim associated with Citiviser", () => {
    const result = evaluateBlogPublicationPolicy({
      title: "Citiviser's verified inventory",
      body: "Citiviser's verified inventory includes over 100 venues in Chandigarh.",
    });
    expect(result.allowed).toBe(false);
    expect(result.violations.map((x) => x.code)).toContain("unsupported-product-claim");
  });

  it.each([
    "Citiviser ensures secure UPI payments for every booking.",
    "A secure direct 20% UPI advance provides peace of mind.",
  ])("blocks unsupported transaction guarantees: %s", (body) => {
    const result = evaluateBlogPublicationPolicy({ title: "A booking guide", body });
    expect(result.allowed).toBe(false);
    expect(result.violations.some((x) => x.code === "unsupported-product-claim")).toBe(true);
  });

  it("requires a complete payment disclosure for UPI/advance content", () => {
    const result = evaluateBlogPublicationPolicy({
      title: "Understanding UPI advances",
      body: "A guest may send a UPI advance after receiving a host quote.",
    });
    expect(result.allowed).toBe(false);
    expect(result.violations.map((x) => x.code)).toContain("payment-clarification-required");
  });

  it("accepts the complete standard payment clarification", () => {
    const result = evaluateBlogPublicationPolicy({
      title: "Understanding UPI advances",
      body: `A guest may send a UPI advance after receiving a host quote.\n\n${PAYMENT_BOOKING_CLARIFICATION}`,
    });
    expect(result).toEqual({ allowed: true, violations: [] });
  });

  it("does not classify an explicit payment-security disclaimer as a positive guarantee", () => {
    const result = evaluateBlogPublicationPolicy({
      title: "Understanding direct UPI advances",
      body: `A guest may pay an agreed UPI advance directly to the host after accepting a quote.\n\n${PAYMENT_BOOKING_CLARIFICATION}`,
    });

    expect(result.violations.some((x) => x.code === "unsupported-product-claim")).toBe(false);
    expect(result.violations.some((x) => x.code === "payment-clarification-required")).toBe(false);
  });

  it("does not confuse consumer advice to verify a venue with a Citiviser verification claim", () => {
    const result = evaluateBlogPublicationPolicy({
      title: "How to verify a venue before booking",
      body: "Ask to inspect the property, verify the legal contracting party, and confirm amenities and availability directly with the host.",
    });
    expect(result).toEqual({ allowed: true, violations: [] });
  });

  it("normalizes common HTML entities before evaluating content", () => {
    const result = evaluateBlogPublicationPolicy({
      title: "Payment guide",
      body: `<p>UPI advance</p>${PAYMENT_BOOKING_CLARIFICATION.replace(/&/g, "&amp;")}`,
    });
    expect(result).toEqual({ allowed: true, violations: [] });
  });

  it("throws an actionable message when policy fails", () => {
    expect(() => assertBlogPublicationAllowed({
      title: "UPI payments",
      body: "Send the UTR and your booking is confirmed.",
    })).toThrow(/publication blocked by content policy/i);
  });
});
