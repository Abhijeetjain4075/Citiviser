export type PriceBillingUnit = "per_event" | "per_day" | "per_night";

/**
 * Return a pricing period only when the user explicitly states exactly one.
 * Do not infer a period from the words "event", "day", "night", venue category,
 * or the model's interpretation.
 */
export function getExplicitBudgetUnit(text: string): PriceBillingUnit | null {
  const matches: PriceBillingUnit[] = [];
  if (/\bper[\s-]+event\b|\bevent[\s-]+wise\b|\bper[\s-]+function\b/i.test(text)) {
    matches.push("per_event");
  }
  if (/\bper[\s-]+day\b|\bdaily\b|\/day\b/i.test(text)) {
    matches.push("per_day");
  }
  if (/\bper[\s-]+night\b|\bnightly\b|\/night\b/i.test(text)) {
    matches.push("per_night");
  }
  return matches.length === 1 ? matches[0] : null;
}

export function getExplicitBudgetUnitFromMessages(messages: Array<{ role: string; content: string }>): PriceBillingUnit | null {
  const userText = messages
    .filter((message) => message.role === "user")
    .map((message) => message.content)
    .join("\n");
  return getExplicitBudgetUnit(userText);
}
