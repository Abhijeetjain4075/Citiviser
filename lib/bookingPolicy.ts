/**
 * Platform-wide advance percentage (advance / total), locked by product
 * design — mirrored by `SystemAdvancePercentage` in types/index.ts.
 *
 * There is no per-venue advance column in the schema; the venue form used to
 * validate and then silently discard an `advancePercentage` field, and
 * submitUTR hard-coded the same number in place. Both now read this constant,
 * so the booking ledger can never disagree with the published policy.
 */
export const PLATFORM_ADVANCE_PERCENTAGE = 20;

const INDIA_OFFSET_MINUTES = 5 * 60 + 30;
const HOUR_MS = 60 * 60 * 1000;

/** Convert a strict local India date/time to a UTC epoch without server-TZ assumptions. */
export function indiaLocalDateTimeToEpoch(date: string, time = "00:00"): number | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day
  ) return null;

  return Date.UTC(year, month - 1, day, hours, minutes) - INDIA_OFFSET_MINUTES * 60_000;
}

/**
 * Validate an overnight Stay date range. Checkout is exclusive: a guest
 * checking in on the 20th and checking out on the 23rd occupies nights 20–22.
 * Both dates are interpreted at India-local midnight.
 */
export function validateStayDateRange(
  checkInDate: string,
  checkoutDate: string | null | undefined,
): string | null {
  const checkInMs = indiaLocalDateTimeToEpoch(checkInDate, "00:00");
  if (checkInMs === null) return "Choose a valid check-in date.";
  if (!checkoutDate) return "Choose a checkout date for this stay.";

  const checkoutMs = indiaLocalDateTimeToEpoch(checkoutDate, "00:00");
  if (checkoutMs === null) return "Choose a valid checkout date.";
  if (checkoutMs <= checkInMs) return "Checkout must be after check-in.";
  return null;
}

/**
 * A time not captured by the current date-only lead form is treated as 23:59
 * India time on the event date, matching the existing all-day booking policy.
 */
export function eventEpochForRefund(eventDate: string, timeSlot: string | null | undefined): number | null {
  const time = timeSlot && /^([01]\d|2[0-3]):([0-5]\d)$/.test(timeSlot) ? timeSlot : "23:59";
  return indiaLocalDateTimeToEpoch(eventDate, time);
}

/**
 * Existing guest-cancellation tiers on the advance: 50% at/above 72 hours,
 * 25% at/above 24 hours, otherwise 0. Returns null for invalid input.
 */
export function guestCancellationRefundAmount(
  advanceAmount: number,
  eventDate: string,
  timeSlot: string | null | undefined,
  nowMs: number,
): number | null {
  if (!Number.isFinite(advanceAmount) || advanceAmount < 0 || !Number.isFinite(nowMs)) return null;
  const eventMs = eventEpochForRefund(eventDate, timeSlot);
  if (eventMs === null) return null;
  const hoursToEvent = (eventMs - nowMs) / HOUR_MS;
  if (hoursToEvent >= 72) return Math.round(advanceAmount * 0.5);
  if (hoursToEvent >= 24) return Math.round(advanceAmount * 0.25);
  return 0;
}
