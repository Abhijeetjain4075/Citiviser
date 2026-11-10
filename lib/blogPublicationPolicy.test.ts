import { describe, expect, it } from "vitest";
import { assertBlogPublicationAllowed, inspectBlogPublication } from "./blogPublicationPolicy";

describe("blog publication product-claim policy", () => {
  it("blocks AI fraud-verification claims", () => {
    const findings = inspectBlogPublication({
      body: "AI-verified fraud protection ensures a secure booking experience.",
    });
    expect(findings.map((finding) => finding.code)).toContain("AI_FRAUD_VERIFICATION");
    expect(findings.map((finding) => finding.code)).toContain("SECURE_PAYMENT_OR_BOOKING_GUARANTEE");
  });

  it("blocks unsupported verified-inventory claims", () => {
    const findings = inspectBlogPublication({
      body: "Citiviser's verified inventory helps every guest find a venue.",
    });
    expect(findings.map((finding) => finding.code)).toContain("VERIFIED_INVENTORY");
  });

  it("blocks unsourced venue-count claims", () => {
    const findings = inspectBlogPublication({
      body: "Our platform includes over 100 venues in this city.",
    });
    expect(findings.map((finding) => finding.code)).toContain("UNSOURCED_INVENTORY_COUNT");
  });

  it("requires the payment clarification on UPI and advance-payment articles", () => {
    const findings = inspectBlogPublication({
      body: "Guests may pay a 20% advance by UPI to the host.",
    });
    expect(findings.map((finding) => finding.code)).toContain("MISSING_PAYMENT_CLARIFICATION");
  });

  it("allows qualified payment guidance with the canonical clarification section", () => {
    expect(() => assertBlogPublicationAllowed({
      body: [
        "Guests may pay the host directly by UPI after accepting a quote.",
        "## Payment and booking clarification",
        "Citiviser does not process or hold funds. UTR submission is not payment confirmation. The host must verify settlement and explicitly confirm the booking.",
      ].join("\n"),
    })).not.toThrow();
  });

  it("allows content with no unsupported product claims", () => {
    expect(inspectBlogPublication({
      title: "How to plan a garden event",
      body: "Compare capacity, accessibility, weather contingency and event timings with the property representative.",
    })).toEqual([]);
  });

  it("throws a deterministic policy error instead of silently altering content", () => {
    expect(() => assertBlogPublicationAllowed({
      body: "AI-verified fraud protection.",
    })).toThrow(/AI_FRAUD_VERIFICATION/);
  });
});
