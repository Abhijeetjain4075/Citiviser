/**
 * Deterministic publication guard for public Citiviser editorial content.
 *
 * AI moderation scores are not evidence that a product, inventory, payment,
 * or security claim is true. This policy blocks a small, explicit set of
 * unsupported product promises and requires a standard disclosure whenever
 * content discusses UPI/UTR/advance payments.
 */

import { ActionError } from "@/lib/actionErrors";

export interface BlogPublicationInput {
  title: string;
  excerpt?: string | null;
  body: string;
}

export interface BlogPublicationViolation {
  code: "unsupported-product-claim" | "payment-clarification-required";
  message: string;
}

export interface BlogPublicationPolicyResult {
  allowed: boolean;
  violations: BlogPublicationViolation[];
}

export const PAYMENT_BOOKING_CLARIFICATION = `## Payment and booking clarification

Citiviser is not a payment processor, does not process transactions, and never holds guest funds. It makes no representation or guarantee about the security of off-platform transfers. Any agreed advance is paid directly to the host only after the host provides a quote and the guest accepts it. The host manually checks the UTR against their bank account. Submitting a UTR is not payment confirmation or a confirmed booking; the host must separately confirm receipt and availability.`;

function toPlainText(value: string): string {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .normalize("NFKC");
}

const UNSUPPORTED_PRODUCT_CLAIMS: ReadonlyArray<{
  code: string;
  pattern: RegExp;
  message: string;
}> = [
  {
    code: "ai-fraud-protection",
    pattern: /\bAI[\s-]?(?:verified|powered|based)\s+fraud\s+(?:protection|prevention)\b/i,
    message: "Do not claim AI-verified or AI-powered fraud protection; no such payment/fraud guarantee is an approved Citiviser capability.",
  },
  {
    code: "ai-verified-inventory",
    pattern: /\bAI[\s-]?verified\s+(?:inventory|venues?|properties|listings?)\b/i,
    message: "Do not describe inventory as AI-verified. AI assistance does not establish ownership, authenticity, or physical verification.",
  },
  {
    code: "verified-inventory",
    pattern: /\b(?:Citiviser(?:'s)?|our\s+(?:platform|inventory|listings?))\b[\s\S]{0,120}\bverified\s+(?:inventory|venues?|properties|stays?)\b|\bverified\s+(?:inventory|venues?|properties)\b[\s\S]{0,100}\b(?:Citiviser|our\s+platform)\b/i,
    message: "Do not claim Citiviser has verified inventory or verified venues while no current public listings meet the verified, host-owned publication predicate.",
  },
  {
    code: "transaction-security-guarantee",
    pattern: /\b(?:Citiviser(?:'s)?|our\s+platform)\b[\s\S]{0,100}\b(?:secure|secured|guaranteed)\s+(?:UPI|payments?|bookings?|reservations?)\b|\b(?:secure|secured|guaranteed)\s+(?:UPI\s+)?(?:payments?|bookings?|reservations?)\b[\s\S]{0,100}\b(?:Citiviser|our\s+platform)\b|\bsecure\s+(?:direct\s+)?(?:\d{1,2}\s*%\s+)?UPI\s+advance\b/i,
    message: "Do not promise secure or guaranteed UPI payments/bookings. Payments are off-platform and manually checked by the host.",
  },
  {
    code: "unsupported-inventory-count",
    pattern: /\b(?:Citiviser(?:'s)?|our\s+platform|we)\b[\s\S]{0,120}\b(?:over|more\s+than|around|about)\s+\d[\d,]*\s+(?:verified\s+)?(?:venues?|properties|stays?|listings?)\b/i,
    message: "Do not publish a marketplace inventory count without a current, independently reproducible source and a dated measurement.",
  },
];

function hasPaymentClarification(text: string): boolean {
  const hasHeading = /##\s*payment\s+and\s+booking\s+clarification\b/i.test(text);
  const explainsFunds = /\bCitiviser\b[\s\S]{0,100}\bdoes\s+not\b[\s\S]{0,100}\b(?:process|hold|secure)\b[\s\S]{0,40}\b(?:payments?|funds?)\b/i.test(text);
  const identifiesPayee = /\b(?:advance|payment|transfer)\b[\s\S]{0,100}\bpaid\s+directly\s+to\s+(?:the\s+)?host\b/i.test(text);
  const explainsManualCheck = /\bhost\b[\s\S]{0,80}\bmanually\s+(?:checks?|verifies?|reviews?)\b[\s\S]{0,40}\bUTR\b/i.test(text);
  const deniesAutoConfirmation = /\bsubmitting\s+(?:a\s+|the\s+)?UTR\b[\s\S]{0,100}\b(?:is\s+not|does\s+not|doesn't)\b[\s\S]{0,80}\b(?:payment\s+confirmation|booking\s+confirmation|a\s+confirmed\s+booking)\b/i.test(text);
  const requiresHostConfirmation = /\bhost\b[\s\S]{0,80}\bseparately\s+confirm(?:s|ed)?\b[\s\S]{0,60}\b(?:receipt|payment|availability|booking)\b/i.test(text);

  return hasHeading && explainsFunds && identifiesPayee && explainsManualCheck &&
    deniesAutoConfirmation && requiresHostConfirmation;
}

export function evaluateBlogPublicationPolicy(input: BlogPublicationInput): BlogPublicationPolicyResult {
  const text = toPlainText([input.title, input.excerpt ?? "", input.body].join("\n"));
  const violations: BlogPublicationViolation[] = [];

  for (const claim of UNSUPPORTED_PRODUCT_CLAIMS) {
    if (claim.pattern.test(text)) {
      violations.push({
        code: "unsupported-product-claim",
        message: claim.message,
      });
    }
  }

  const discussesPayment = /\b(?:UPI|UTR|advance\s+(?:payment|deposit|amount)|payment\s+verification)\b/i.test(text);
  if (discussesPayment && !hasPaymentClarification(text)) {
    violations.push({
      code: "payment-clarification-required",
      message: "Articles mentioning UPI, UTR, or advance payments must include a complete “Payment and booking clarification” section. Explain that Citiviser does not process/hold funds, payment goes directly to the host, the host manually checks the UTR, and UTR submission is not booking/payment confirmation.",
    });
  }

  return { allowed: violations.length === 0, violations };
}

export function assertBlogPublicationAllowed(input: BlogPublicationInput): void {
  const result = evaluateBlogPublicationPolicy(input);
  if (!result.allowed) {
    // ActionError marks this as an intentional, user-facing rejection so the
    // server action can surface the policy text instead of a generic fallback.
    throw new ActionError(
      `Blog publication blocked by content policy: ${result.violations.map((violation) => violation.message).join(" ")}`,
    );
  }
}
