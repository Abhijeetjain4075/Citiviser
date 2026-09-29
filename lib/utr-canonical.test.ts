import { describe, it, expect } from "vitest";
import { canonicalUtr, isValidUTR } from "./utils";

describe("UTR canonical form (ledger replay guard)", () => {
  it("collapses case variants to one key", () => {
    expect(canonicalUtr("abcd1234ef56")).toBe(canonicalUtr("ABCD1234EF56"));
    expect(canonicalUtr("  AbCd1234Ef56\n")).toBe("ABCD1234EF56");
  });
  it("canonical form always validates", () => {
    expect(isValidUTR(canonicalUtr("abcd1234ef56"))).toBe(true);
  });
});
