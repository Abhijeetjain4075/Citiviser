export interface CapacityFields {
  minGuestCapacity?: unknown;
  maxGuestCapacity?: unknown;
}

export interface GuestCapacityBounds {
  minGuestCapacity: number;
  maxGuestCapacity: number | null;
}

/**
 * Normalize listing capacity without manufacturing an upper bound. Missing,
 * non-integer, unsafe, or contradictory values remain unknown (null maximum).
 */
export function normalizeGuestCapacity(fields: CapacityFields): GuestCapacityBounds {
  const rawMin = Number(fields.minGuestCapacity);
  const minGuestCapacity = Number.isSafeInteger(rawMin) && rawMin > 0 ? rawMin : 1;
  const rawMax = Number(fields.maxGuestCapacity);
  const maxGuestCapacity = Number.isSafeInteger(rawMax) && rawMax >= minGuestCapacity
    ? rawMax
    : null;

  return { minGuestCapacity, maxGuestCapacity };
}
