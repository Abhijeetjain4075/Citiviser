export type ComparableVenuePriceUnit = "per_event" | "per_day" | "per_night";

export interface VenuePriceComparable {
  price: number | string | null | undefined;
  priceUnit: string | null | undefined;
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
  return venue.priceUnit === budgetUnit && Number.isFinite(price) && price > 0 && price <= maxBudget;
}

export function compareVenuePrices(
  a: VenuePriceComparable,
  b: VenuePriceComparable,
  direction: "asc" | "desc",
  budgetUnit: ComparableVenuePriceUnit | "",
): number {
  if (!budgetUnit) return 0;
  const priceA = a.priceUnit === budgetUnit && Number.isFinite(Number(a.price)) && Number(a.price) > 0
    ? Number(a.price)
    : Number.POSITIVE_INFINITY;
  const priceB = b.priceUnit === budgetUnit && Number.isFinite(Number(b.price)) && Number(b.price) > 0
    ? Number(b.price)
    : Number.POSITIVE_INFINITY;
  return direction === "asc" ? priceA - priceB : priceB - priceA;
}
