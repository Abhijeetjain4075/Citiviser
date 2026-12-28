/**
 * The Citiviser trust taxonomy.
 *
 * Citiviser sells several different facts. They are NOT one "verified" badge.
 * Each fact has its own evidence basis, reviewer role, recheck condition and
 * public wording. A fact can be true while every other fact is unknown.
 *
 * Hard rules encoded here:
 *   - A verified email address proves control of that email only.
 *   - A host declaration is not independent evidence.
 *   - An AI score or AI text is never evidence and never approves a fact.
 *   - Citiviser never verifies that money moved.
 *   - Delegated authority never grants owner-level access by default.
 */

export const VERIFICATION_FACT_KEYS = [
  "account_email",
  "property_existence",
  "listing_information",
  "ownership_authority",
  "delegated_authority",
  "physical_inspection",
  "image_rights",
  "payment_verification",
] as const;

export type VerificationFactKey = (typeof VERIFICATION_FACT_KEYS)[number];

export const EVIDENCE_TYPES = [
  "registry_title_document",
  "tax_or_municipal_record",
  "utility_record",
  "government_identity_document",
  "company_registry_extract",
  "signed_authority_letter",
  "photographer_written_licence",
  "photo_metadata_record",
  "site_visit_report",
  "provider_email_confirmation",
] as const;

export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

export interface VerificationFactDefinition {
  key: VerificationFactKey;
  /** The single question this fact answers. */
  question: string;
  /** What Citiviser would need to see. Empty means Citiviser never checks it. */
  evidenceBasis: readonly EvidenceType[];
  /** Who may decide this fact. */
  reviewerRole: "identity_provider" | "administrator" | "none";
  /** Days before the decision must be rechecked. null means no recheck. */
  recheckDays: number | null;
  /** Shown on the public listing only when the fact is approved and current. */
  publicLabel: string;
  /** Public "not checked" wording when no current approval exists. */
  uncheckedPublicLabel: string;
  /** Internal instruction for the reviewing administrator. */
  reviewerNote: string;
}

export const VERIFICATION_FACTS: Record<VerificationFactKey, VerificationFactDefinition> = {
  account_email: {
    key: "account_email",
    question: "Does the account holder control a confirmed email address?",
    evidenceBasis: [],
    reviewerRole: "identity_provider",
    recheckDays: 365,
    publicLabel: "Email address confirmed by the sign-in provider",
    uncheckedPublicLabel: "whether the email address is confirmed",
    reviewerNote:
      "Recorded by Supabase Auth only. It is not ownership proof and no administrator action can set it.",
  },
  property_existence: {
    key: "property_existence",
    question: "Does the property exist at the stated address?",
    evidenceBasis: ["registry_title_document", "tax_or_municipal_record", "utility_record"],
    reviewerRole: "administrator",
    recheckDays: 365,
    publicLabel: "Property existence checked against a public record",
    uncheckedPublicLabel: "whether the property exists at the stated address",
    reviewerNote:
      "Compare the record address with the listing address. A matching name or phone is not enough.",
  },
  listing_information: {
    key: "listing_information",
    question: "Did a human review the listing copy, capacity and amenities?",
    evidenceBasis: ["site_visit_report", "utility_record", "photographer_written_licence"],
    reviewerRole: "administrator",
    recheckDays: 180,
    publicLabel: "Listing details reviewed by Citiviser",
    uncheckedPublicLabel: "whether the listing details are accurate",
    reviewerNote:
      "This is a desk review of supplied material. It is not a physical inspection and not a price guarantee.",
  },
  ownership_authority: {
    key: "ownership_authority",
    question: "Is the claimant the legal owner of the property?",
    evidenceBasis: [
      "registry_title_document",
      "tax_or_municipal_record",
      "company_registry_extract",
      "government_identity_document",
    ],
    reviewerRole: "administrator",
    recheckDays: 365,
    publicLabel: "Ownership authority reviewed by Citiviser",
    uncheckedPublicLabel: "whether the host owns the property",
    reviewerNote:
      "Email, phone, listing ID knowledge and self-declaration are supporting context only. Record the case reference.",
  },
  delegated_authority: {
    key: "delegated_authority",
    question: "Is an authorised representative allowed to act for the owner?",
    evidenceBasis: ["signed_authority_letter", "company_registry_extract"],
    reviewerRole: "administrator",
    recheckDays: 365,
    publicLabel: "Representative authority reviewed by Citiviser",
    uncheckedPublicLabel: "whether an authorised representative may act for the owner",
    reviewerNote:
      "Only used after counsel or product approval. It never grants owner-level access or ownership transfer.",
  },
  physical_inspection: {
    key: "physical_inspection",
    question: "Did a Citiviser representative visit the property?",
    evidenceBasis: ["site_visit_report"],
    reviewerRole: "administrator",
    recheckDays: 365,
    publicLabel: "Property visited by a Citiviser representative",
    uncheckedPublicLabel: "whether anyone visited the property",
    reviewerNote:
      "A visit records condition on one date. It is not a safety certificate and not a valuation.",
  },
  image_rights: {
    key: "image_rights",
    question: "Did the host record a right to use the listing photos?",
    evidenceBasis: ["photographer_written_licence", "photo_metadata_record"],
    reviewerRole: "administrator",
    recheckDays: 730,
    publicLabel: "Photo usage rights recorded",
    uncheckedPublicLabel: "whether the host has the right to use the listing photos",
    reviewerNote:
      "Citiviser records the claimed right. It does not run a copyright search or arbitrate a photo dispute.",
  },
  payment_verification: {
    key: "payment_verification",
    question: "Did Citiviser verify that money moved between guest and host?",
    evidenceBasis: [],
    reviewerRole: "none",
    recheckDays: null,
    publicLabel: "Not checked by Citiviser",
    uncheckedPublicLabel: "whether any payment or refund moved between guest and host",
    reviewerNote:
      "Citiviser never receives, holds, transfers, reverses or verifies money. No record may be approved for this fact.",
  },
};

/** Internal case reference format. Never a document, ID number, bank detail or link. */
export const CASE_REFERENCE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{5,159}$/;

export function isValidCaseReference(value: string | null | undefined): value is string {
  return typeof value === "string" && CASE_REFERENCE_PATTERN.test(value) && !value.includes("://");
}

/** Facts a human administrator may decide. */
export function isApprovableFact(fact: VerificationFactKey): boolean {
  const definition = VERIFICATION_FACTS[fact];
  return definition.reviewerRole === "administrator" && definition.evidenceBasis.length > 0;
}

export function evidenceTypesFor(fact: VerificationFactKey): readonly EvidenceType[] {
  return VERIFICATION_FACTS[fact].evidenceBasis;
}

export function isEvidenceTypeAllowed(
  fact: VerificationFactKey,
  evidenceType: string | null | undefined,
): evidenceType is EvidenceType {
  if (!evidenceType) return false;
  return VERIFICATION_FACTS[fact].evidenceBasis.includes(evidenceType as EvidenceType);
}

/** Compute the date a decision must be rechecked. */
export function recheckDateFor(fact: VerificationFactKey, from: Date = new Date()): Date | null {
  const days = VERIFICATION_FACTS[fact].recheckDays;
  if (days === null) return null;
  return new Date(from.getTime() + days * 24 * 60 * 60 * 1000);
}

export interface VerificationRecordState {
  fact: string;
  status: string;
  recheckAt?: Date | string | null;
  reviewedAt?: Date | string | null;
  /** Internal fields may be present in the input; public output drops them. */
  [key: string]: unknown;
}

/**
 * A label is public only when the fact was approved and is not past its
 * recheck date. Expired, rejected and revoked records show nothing.
 */
export function isVerificationCurrent(
  record: VerificationRecordState,
  now: Date = new Date(),
): boolean {
  if (record.status !== "approved") return false;
  if (!record.recheckAt) return true;
  const recheckAt = record.recheckAt instanceof Date ? record.recheckAt : new Date(record.recheckAt);
  if (Number.isNaN(recheckAt.getTime())) return false;
  return recheckAt.getTime() > now.getTime();
}

export interface PublicTrustLabel {
  fact: VerificationFactKey;
  label: string;
}

const PUBLIC_FACT_ORDER: VerificationFactKey[] = [
  "ownership_authority",
  "delegated_authority",
  "property_existence",
  "listing_information",
  "physical_inspection",
  "image_rights",
];

/**
 * Browser-safe labels. The input may contain internal fields (reviewer,
 * evidence reference, notes); the output never carries them.
 */
export function publicTrustLabels(
  records: readonly VerificationRecordState[],
  now: Date = new Date(),
): PublicTrustLabel[] {
  const approved = new Set<VerificationFactKey>();
  for (const record of records) {
    if (!isVerificationCurrent(record, now)) continue;
    const fact = record.fact as VerificationFactKey;
    if (!PUBLIC_FACT_ORDER.includes(fact)) continue;
    approved.add(fact);
  }
  return PUBLIC_FACT_ORDER.filter((fact) => approved.has(fact)).map((fact) => ({
    fact,
    label: VERIFICATION_FACTS[fact].publicLabel,
  }));
}

/** Facts the public page states as not checked. Never claims absence of a problem. */
export function uncheckedPublicFacts(
  labels: readonly PublicTrustLabel[],
): Array<{ fact: VerificationFactKey; label: string }> {
  const shown = new Set(labels.map((label) => label.fact));
  const uncheckedOrder: VerificationFactKey[] = [...PUBLIC_FACT_ORDER, "payment_verification"];
  return uncheckedOrder.filter((fact) => !shown.has(fact)).map((fact) => ({
    fact,
    label: `Not checked by Citiviser: ${VERIFICATION_FACTS[fact].uncheckedPublicLabel}`,
  }));
}

export const PUBLIC_TRUST_PREAMBLE =
  "Each label names one separate check Citiviser completed. A label is not a guarantee about anything else.";

/** What Citiviser does not verify, in plain public words. */
export const CITIVISER_DOES_NOT_VERIFY = [
  "property existence unless a property existence label is shown",
  "that the listing photos show the property today",
  "a physical inspection unless an inspection label is shown",
  "that the host owns the property unless an ownership label is shown",
  "prices, availability, amenities or condition",
  "that any payment or refund moved between guest and host",
  "safety, fire, licensing or government approvals",
] as const;

/**
 * Ownership transfer needs two different administrators when the listing
 * carries legacy host contact or payout details, because those details are
 * the easiest way to impersonate the previous operator.
 */
export const OWNERSHIP_DUAL_REVIEW_RULE =
  "Two different administrators must approve an ownership transfer when the listing still carries legacy host email, phone or UPI details.";

export function requiresDualReview(context: { legacyContactPresent: boolean }): boolean {
  return context.legacyContactPresent;
}

export type AdministratorLookup = (
  uid: string,
) => Promise<{ id: string; email: string | null } | null>;

export interface SecondReviewerResolution {
  reviewer: { id: string; email: string | null } | null;
  problem: string | null;
}

/**
 * The whole two-person rule for a transfer: a legacy-contact listing needs a
 * different, active administrator. The trust action and the claim action share
 * this, so the rule cannot drift between them.
 */
export async function resolveSecondReviewer(
  input: { firstReviewerUid: string; secondReviewerUid: string; required: boolean },
  findAdministrator: AdministratorLookup,
): Promise<SecondReviewerResolution> {
  if (!input.required && !input.secondReviewerUid) return { reviewer: null, problem: null };
  if (!input.secondReviewerUid) {
    return {
      reviewer: null,
      problem: "This listing still carries legacy host contact details, so a second administrator must approve.",
    };
  }
  if (input.secondReviewerUid === input.firstReviewerUid) {
    return { reviewer: null, problem: "The second reviewer must be a different administrator." };
  }
  const reviewer = await findAdministrator(input.secondReviewerUid);
  if (!reviewer) {
    return { reviewer: null, problem: "The second reviewer is not an active administrator." };
  }
  return { reviewer, problem: null };
}

/** Facts that must be cleared when a listing changes owner. */
export function factsResetOnOwnershipTransfer(): VerificationFactKey[] {
  return [
    "ownership_authority",
    "delegated_authority",
    "listing_information",
    "physical_inspection",
    "image_rights",
  ];
}

/**
 * Delegated authority is off by default. Counsel or product must approve the
 * policy and set the environment flag. Even then it never grants ownership.
 */
export const DELEGATED_AUTHORITY_POLICY = {
  requiresCounselOrProductApproval: true,
  envFlag: "TRUST_DELEGATED_AUTHORITY_APPROVED",
  grantsOwnerRole: false,
  wording:
    "A representative may receive a delegated-authority review. The owner keeps ownership, payout control and owner-level permissions.",
} as const;

export function isDelegatedAuthorityApproved(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env[DELEGATED_AUTHORITY_POLICY.envFlag] === "true";
}

/** Kept as a function so no caller can "opt in" to owner-level delegation. */
export function delegatedAuthorityGrantsOwnerRole(): false {
  return false;
}

export interface ReviewEvidenceInput {
  fact: VerificationFactKey;
  evidenceType: string | null | undefined;
  caseReference: string | null | undefined;
  evidenceReviewed: boolean;
  conflictDeclared: boolean;
  reason: string;
}

/**
 * Validation used by the administrator action. Returns the first problem, or
 * null when the decision has a complete evidence basis.
 */
export function verificationApprovalProblem(input: ReviewEvidenceInput): string | null {
  const definition = VERIFICATION_FACTS[input.fact];
  if (!definition) return "Unknown verification fact.";
  if (!isApprovableFact(input.fact)) {
    return input.fact === "payment_verification"
      ? "Citiviser never verifies payments, so this fact cannot be approved."
      : "This fact is recorded by the sign-in provider, not by an administrator.";
  }
  if (!isEvidenceTypeAllowed(input.fact, input.evidenceType)) {
    return "Choose an evidence type that matches this fact.";
  }
  if (!isValidCaseReference(input.caseReference)) {
    return "Record a 6–160 character internal case reference. Do not paste a document, ID number or link.";
  }
  if (!input.evidenceReviewed) {
    return "Confirm that you reviewed the evidence yourself. An email, declaration, listing ID or AI score is not enough.";
  }
  if (!input.conflictDeclared) {
    return "Confirm that you have no ownership, employment or family conflict on this listing.";
  }
  if (input.reason.trim().length < 20) {
    return "Write at least 20 characters that say what you reviewed and why it is sufficient.";
  }
  return null;
}
