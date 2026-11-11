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

export function getPriceUnitLabel(unit: string | null | undefined): string | null {
  const normalized = unit?.trim().toLowerCase();
  if (!normalized) return null;
  return PRICE_UNIT_LABELS[normalized] ?? null;
}
