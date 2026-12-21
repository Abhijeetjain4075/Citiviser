/**
 * Public price policy.
 *
 * A price is only meaningful when a unit says what the amount buys. Missing or
 * unsupported units stay UNKNOWN. They are never converted to "per day" and a
 * missing price is never shown as ₹0.
 */

const PRICE_UNIT_LABELS: Readonly<Record<string, string>> = {
  day: "day",
  per_day: "day",
  night: "night",
  per_night: "night",
  event: "event",
  per_event: "event",
  hour: "hour",
  per_hour: "hour",
};

/** The only raw price-unit values a public listing may carry. */
export const PUBLIC_PRICE_UNITS = Object.freeze(
  Object.keys(PRICE_UNIT_LABELS),
) as readonly string[];

export function getPriceUnitLabel(
  unit: string | null | undefined,
): "day" | "night" | "event" | "hour" | null {
  const normalized = unit?.trim().toLowerCase();
  if (!normalized) return null;
  return (PRICE_UNIT_LABELS[normalized] as
    | "day"
    | "night"
    | "event"
    | "hour"
    | undefined) ?? null;
}

/**
 * Return a public rate only when it is a positive, finite amount.
 * Zero, negative, blank and non-numeric values are UNKNOWN (null).
 */
export function parsePublicPrice(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value !== "string") return null;
  const raw = value.trim();
  // Match the database's numeric(12,2) shape. Reject signs, exponents and
  // partial numbers rather than letting Number() accept them.
  if (!/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,2})?$/.test(raw)) return null;
  const amount = Number(raw);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}
