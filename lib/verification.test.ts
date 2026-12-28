import { describe, expect, it } from "vitest";
import {
  CASE_REFERENCE_PATTERN,
  CITIVISER_DOES_NOT_VERIFY,
  DELEGATED_AUTHORITY_POLICY,
  VERIFICATION_FACTS,
  VERIFICATION_FACT_KEYS,
  delegatedAuthorityGrantsOwnerRole,
  evidenceTypesFor,
  factsResetOnOwnershipTransfer,
  isApprovableFact,
  isDelegatedAuthorityApproved,
  isEvidenceTypeAllowed,
  isValidCaseReference,
  isVerificationCurrent,
  publicTrustLabels,
  recheckDateFor,
  requiresDualReview,
  resolveSecondReviewer,
  uncheckedPublicFacts,
  verificationApprovalProblem,
} from "./verification";

const now = new Date("2026-12-27T00:00:00.000Z");

describe("verification taxonomy keeps facts separate", () => {
  it("defines every fact with a question, reviewer and public wording", () => {
    for (const key of VERIFICATION_FACT_KEYS) {
      const fact = VERIFICATION_FACTS[key];
      expect(fact.question.length).toBeGreaterThan(10);
      expect(fact.publicLabel.length).toBeGreaterThan(5);
      expect(fact.uncheckedPublicLabel.length).toBeGreaterThan(5);
      expect(fact.reviewerNote.length).toBeGreaterThan(10);
    }
    expect(Object.keys(VERIFICATION_FACTS)).toHaveLength(VERIFICATION_FACT_KEYS.length);
  });

  it("never lets an administrator approve an email or a payment fact", () => {
    expect(isApprovableFact("account_email")).toBe(false);
    expect(isApprovableFact("payment_verification")).toBe(false);
    expect(verificationApprovalProblem({
      fact: "payment_verification",
      evidenceType: "registry_title_document",
      caseReference: "CASE-1",
      evidenceReviewed: true,
      conflictDeclared: true,
      reason: "I checked the bank statement myself.",
    })).toMatch(/never verifies payments/i);
    expect(verificationApprovalProblem({
      fact: "account_email",
      evidenceType: "provider_email_confirmation",
      caseReference: "CASE-1",
      evidenceReviewed: true,
      conflictDeclared: true,
      reason: "Email shows in the provider dashboard.",
    })).toMatch(/sign-in provider/i);
  });

  it("does not accept a person declaration or AI score as ownership evidence", () => {
    expect(evidenceTypesFor("ownership_authority")).not.toContain("signed_authority_letter");
    expect(evidenceTypesFor("ownership_authority")).not.toContain("provider_email_confirmation");
    expect(isEvidenceTypeAllowed("ownership_authority", "self_declaration")).toBe(false);
    expect(isEvidenceTypeAllowed("ownership_authority", "ai_score")).toBe(false);
    expect(isEvidenceTypeAllowed("ownership_authority", "registry_title_document")).toBe(true);
  });

  it("requires a case reference, evidence type, attestation, conflict declaration and rationale", () => {
    const base = {
      fact: "ownership_authority" as const,
      evidenceType: "registry_title_document",
      caseReference: "CASE-2026-001",
      evidenceReviewed: true,
      conflictDeclared: true,
      reason: "Registry title matches the listing address and the claimant name.",
    };
    expect(verificationApprovalProblem(base)).toBeNull();
    expect(verificationApprovalProblem({ ...base, evidenceType: "" })).toMatch(/evidence type/i);
    expect(verificationApprovalProblem({ ...base, caseReference: "" })).toMatch(/case reference/i);
    expect(verificationApprovalProblem({ ...base, evidenceReviewed: false })).toMatch(/reviewed the evidence/i);
    expect(verificationApprovalProblem({ ...base, conflictDeclared: false })).toMatch(/conflict/i);
    expect(verificationApprovalProblem({ ...base, reason: "too short" })).toMatch(/20 characters/i);
  });

  it("computes recheck dates and treats an expired approval as not current", () => {
    const recheckAt = recheckDateFor("listing_information", now);
    expect(recheckAt?.toISOString()).toBe("2027-06-25T00:00:00.000Z");
    expect(isVerificationCurrent({ fact: "listing_information", status: "approved", recheckAt }, now)).toBe(true);
    expect(isVerificationCurrent({
      fact: "listing_information",
      status: "approved",
      recheckAt: "2026-01-01T00:00:00.000Z",
    }, now)).toBe(false);
    expect(isVerificationCurrent({ fact: "ownership_authority", status: "revoked", recheckAt: null }, now)).toBe(false);
    expect(isVerificationCurrent({ fact: "ownership_authority", status: "approved", recheckAt: "not-a-date" }, now)).toBe(false);
  });

  it("publishes only current, approved labels and never internal fields", () => {
    const labels = publicTrustLabels([
      {
        fact: "ownership_authority",
        status: "approved",
        recheckAt: "2027-01-01T00:00:00.000Z",
        reviewerUid: "admin-1",
        caseReference: "CASE-SECRET-1",
        decisionReason: "Internal note",
      },
      { fact: "physical_inspection", status: "approved", recheckAt: "2025-01-01T00:00:00.000Z" },
      { fact: "payment_verification", status: "approved", recheckAt: null },
    ], now);

    expect(labels).toEqual([{
      fact: "ownership_authority",
      label: VERIFICATION_FACTS.ownership_authority.publicLabel,
    }]);
    expect(JSON.stringify(labels)).not.toMatch(/CASE-SECRET|admin-1|Internal note/);
  });

  it("states the unchecked facts in public words without claiming a defect", () => {
    const labels = publicTrustLabels([{ fact: "ownership_authority", status: "approved", recheckAt: null }], now);
    const unchecked = uncheckedPublicFacts(labels);
    expect(unchecked.map((item) => item.fact)).toContain("payment_verification");
    expect(unchecked.map((item) => item.label).join(" ")).toMatch(/payment or refund moved/i);
    expect(unchecked.every((item) => item.label.startsWith("Not checked by Citiviser:"))).toBe(true);
  });

  it("enforces the second-reviewer rule for legacy contact in one place", async () => {
    const find = async (uid: string) => (uid === "admin-2" ? { id: uid, email: "two@test" } : null);

    expect(await resolveSecondReviewer({ firstReviewerUid: "admin-1", secondReviewerUid: "", required: false }, find))
      .toEqual({ reviewer: null, problem: null });
    expect((await resolveSecondReviewer({ firstReviewerUid: "admin-1", secondReviewerUid: "", required: true }, find)).problem)
      .toMatch(/second administrator/i);
    expect((await resolveSecondReviewer({ firstReviewerUid: "admin-1", secondReviewerUid: "admin-1", required: true }, find)).problem)
      .toMatch(/different administrator/i);
    expect((await resolveSecondReviewer({ firstReviewerUid: "admin-1", secondReviewerUid: "admin-9", required: true }, find)).problem)
      .toMatch(/not an active administrator/i);
    expect(await resolveSecondReviewer({ firstReviewerUid: "admin-1", secondReviewerUid: "admin-2", required: true }, find))
      .toEqual({ reviewer: { id: "admin-2", email: "two@test" }, problem: null });
  });

  it("accepts only a case reference, never a document, ID number or link", () => {
    expect(CASE_REFERENCE_PATTERN.test("CASE-2026-0042")).toBe(true);
    expect(isValidCaseReference("case/2026:42.a")).toBe(true);
    expect(isValidCaseReference("12345")).toBe(false);
    expect(isValidCaseReference("https://drive.example/doc")).toBe(false);
    expect(isValidCaseReference("CASE\n0042")).toBe(false);
    expect(isValidCaseReference("")).toBe(false);
  });

  it("requires dual review for legacy contact and revokes labels on transfer", () => {
    expect(requiresDualReview({ legacyContactPresent: true })).toBe(true);
    expect(requiresDualReview({ legacyContactPresent: false })).toBe(false);
    expect(factsResetOnOwnershipTransfer()).toContain("ownership_authority");
    expect(factsResetOnOwnershipTransfer()).toContain("listing_information");
    expect(factsResetOnOwnershipTransfer()).not.toContain("account_email");
  });

  it("keeps delegated authority off by default and never grants owner access", () => {
    expect(DELEGATED_AUTHORITY_POLICY.requiresCounselOrProductApproval).toBe(true);
    expect(DELEGATED_AUTHORITY_POLICY.grantsOwnerRole).toBe(false);
    expect(isDelegatedAuthorityApproved({})).toBe(false);
    expect(isDelegatedAuthorityApproved({ TRUST_DELEGATED_AUTHORITY_APPROVED: "true" })).toBe(true);
    expect(delegatedAuthorityGrantsOwnerRole()).toBe(false);
  });

  it("publishes a plain list of what Citiviser does not verify", () => {
    expect(CITIVISER_DOES_NOT_VERIFY.join(" ")).toMatch(/payment|money/);
    expect(CITIVISER_DOES_NOT_VERIFY.join(" ")).toMatch(/physical inspection/);
    expect(CITIVISER_DOES_NOT_VERIFY.length).toBeGreaterThanOrEqual(5);
  });
});
