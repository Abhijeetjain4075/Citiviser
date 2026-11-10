/**
 * Deterministic publication guard for product claims that are not currently
 * substantiated by Citiviser's live workflow or verified inventory.
 *
 * This is a conservative pre-publication gate, not a semantic fact checker.
 * Pattern matches require human review; the function never edits article text.
 */
export interface BlogPublicationInput {
  title?: string | null;
  excerpt?: string | null;
  body: string;
}

export interface BlogPublicationFinding {
  code: string;
  message: string;
}

const UNSUPPORTED_PRODUCT_CLAIMS: Array<{
  code: string;
  pattern: RegExp;
  message: string;
}> = [
  {
    code: "AI_FRAUD_VERIFICATION",
    pattern: /\bAI[\s-]*verified\s+(?:fraud|payment|transaction|booking)\s+(?:protection|detection|prevention|security)\b/i,
    message: "Do not claim that AI verifies fraud, payments, transactions, or booking security. No such automated verification is provided.",
  },
  {
    code: "VERIFIED_INVENTORY",
    pattern: /\b(?:Citiviser(?:'s)?\s+)?verified\s+(?:inventory|venues?)\b/i,
    message: "Do not claim a generally verified inventory or verified venues. The public catalogue currently has no verified, host-owned listings.",
  },
  {
    code: "UNSOURCED_INVENTORY_COUNT",
    pattern: /\b(?:over|more than|at least|above)\s+\d+\s+(?:verified\s+)?(?:venues?|properties|stays|event spaces)\b/i,
    message: "Do not publish an inventory count without a dated, queryable source and an explicit scope.",
  },
  {
    code: "SECURE_PAYMENT_OR_BOOKING_GUARANTEE",
    pattern: /\b(?:(?:AI|Citiviser|our platform)\s+)?(?:ensures?|guarantees?|provides?)\s+(?:a\s+)?(?:secure|protected|guaranteed)\s+(?:UPI\s+)?(?:payment|payments|transaction|booking)(?:\s+process)?\b|\b(?:payment|transaction|booking)\s+(?:is|will be)\s+(?:secure|guaranteed|protected)\b/i,
    message: "Do not guarantee that a payment, transaction, or booking is secure or protected. Guests pay hosts directly and payment proof is manually checked by the host.",
  },
];

function plainText(value: string): string {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;|&#xA0;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function inspectBlogPublication(input: BlogPublicationInput): BlogPublicationFinding[] {
  const body = plainText(input.body);
  const haystack = plainText([input.title ?? "", input.excerpt ?? "", input.body].join(" "));
  const findings: BlogPublicationFinding[] = [];

  for (const rule of UNSUPPORTED_PRODUCT_CLAIMS) {
    if (rule.pattern.test(haystack)) {
      findings.push({ code: rule.code, message: rule.message });
    }
  }

  const discussesPayment = /\b(?:UPI|UTR|advance payment|booking advance|payment to the host|pay the host)\b/i.test(body);
  const hasCanonicalClarification = /Payment and booking clarification/i.test(body);
  if (discussesPayment && !hasCanonicalClarification) {
    findings.push({
      code: "MISSING_PAYMENT_CLARIFICATION",
      message: "Articles discussing UPI, UTR, or booking advances must contain the approved Payment and booking clarification section before publication.",
    });
  }

  return findings;
}

export function assertBlogPublicationAllowed(input: BlogPublicationInput): void {
  const findings = inspectBlogPublication(input);
  if (findings.length > 0) {
    const codes = findings.map((finding) => finding.code).join(", ");
    throw new Error(`Blog publication blocked by product-claim policy: ${codes}`);
  }
}
