const INDIA_OFFSET_MINUTES = 5 * 60 + 30;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Earliest date-only booking whose India-local midnight is at least 24 hours
 * after now. This matches submitUTR's payment eligibility rule and prevents
 * creating inquiries that can never reach payment.
 */
// poka-yoke: prevents inquiries that the 24-hour UTR eligibility gate would later reject.
export function earliestBookableDateIST(nowMs = Date.now()): string {
  if (!Number.isFinite(nowMs)) throw new TypeError("nowMs must be a finite timestamp");
  const thresholdIst = new Date(nowMs + DAY_MS + INDIA_OFFSET_MINUTES * 60_000);
  // Adding the +05:30 offset lets UTC getters read the India-local calendar
  // date and clock without depending on the runtime's local timezone.
  const isIndiaMidnight =
    thresholdIst.getUTCHours() === 0 &&
    thresholdIst.getUTCMinutes() === 0 &&
    thresholdIst.getUTCSeconds() === 0 &&
    thresholdIst.getUTCMilliseconds() === 0;
  const dateAtUtcMidnight = Date.UTC(
    thresholdIst.getUTCFullYear(),
    thresholdIst.getUTCMonth(),
    thresholdIst.getUTCDate(),
  );
  return new Date(dateAtUtcMidnight + (isIndiaMidnight ? 0 : DAY_MS))
    .toISOString()
    .slice(0, 10);
}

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
