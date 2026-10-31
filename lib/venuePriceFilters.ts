export type ComparableVenuePriceUnit = "per_event" | "per_day" | "per_night";

export interface VenuePriceComparable {
  price: number | string | null | undefined;
  /** Missing units are intentionally treated as non-comparable. */
  priceUnit?: string | null;
}

function normalizePriceUnit(value: string | null | undefined): ComparableVenuePriceUnit | "" {
  switch (value) {
    case "per_event":
    case "event":
      return "per_event";
    case "per_day":
    case "day":
      return "per_day";
    case "per_night":
    case "night":
      return "per_night";
    default:
      return "";
  }
}

/**
 * Do not compare price amounts that represent different billing periods.
 * With no explicit period, a budget slider must not hide listings.
 */
export function passesVenueBudget(
  venue: VenuePriceComparable,
  maxBudget: number,
  budgetUnit: ComparableVenuePriceUnit | "",
): boolean {
  if (!Number.isFinite(maxBudget) || maxBudget <= 0 || maxBudget >= 500_000 || !budgetUnit) {
    return true;
  }
  const price = Number(venue.price);
  return normalizePriceUnit(venue.priceUnit) === budgetUnit && Number.isFinite(price) && price > 0 && price <= maxBudget;
}

export function compareVenuePrices(
  a: VenuePriceComparable,
  b: VenuePriceComparable,
  direction: "asc" | "desc",
  budgetUnit: ComparableVenuePriceUnit | "",
): number {
  if (!budgetUnit) return 0;
  const comparableA = normalizePriceUnit(a.priceUnit) === budgetUnit &&
    Number.isFinite(Number(a.price)) && Number(a.price) > 0;
  const comparableB = normalizePriceUnit(b.priceUnit) === budgetUnit &&
    Number.isFinite(Number(b.price)) && Number(b.price) > 0;
  // Non-comparable periods remain visible but never precede genuinely
  // comparable amounts in either sorting direction.
  if (!comparableA && !comparableB) return 0;
  if (!comparableA) return 1;
  if (!comparableB) return -1;
  const priceA = Number(a.price);
  const priceB = Number(b.price);
  return direction === "asc" ? priceA - priceB : priceB - priceA;
}
