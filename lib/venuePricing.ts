const PRICE_UNIT_LABELS: Readonly<Record<string, string>> = {
  day: "/ day",
  per_day: "/ day",
  night: "/ night",
  per_night: "/ night",
  event: "/ event",
  per_event: "/ event",
  hour: "/ hour",
  per_hour: "/ hour",
};

/** Return a usable, positive host-listed price; unknown/zero values stay unpriced. */
export function getVenuePrice(value: string | number | null | undefined): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(normalized)) return null;

  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/** Render only units that are explicitly understood; never imply a billing period. */
export function getVenuePriceUnitLabel(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  return PRICE_UNIT_LABELS[value.trim().toLowerCase()] ?? null;
}

/**
 * Billing units that the current date-based booking model can represent.
 * Hourly prices remain display-compatible for historical rows, but new
 * Venue/Stay writes must not accept them until duration/time-slot booking
 * semantics exist end-to-end.
 */
export function isVenuePriceUnitCompatible(listingType: string, priceUnit: string): boolean {
  if (listingType === "Venue") return priceUnit === "per_event" || priceUnit === "per_day";
  if (listingType === "Stay") return priceUnit === "per_night" || priceUnit === "per_day";
  return false;
}
