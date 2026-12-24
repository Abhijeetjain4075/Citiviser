// lib/stayBooking.ts — Stay (check-in / check-out) domain rules.
//
// A stay and an event are different products. An event occupies one calendar
// day. A stay occupies a half-open range of nights: check-in day inclusive,
// check-out day exclusive. This module is the single source of truth for:
//
//   • strict calendar-date parsing (YYYY-MM-DD, no time, no browser timezone),
//   • night counting on the Indian local calendar,
//   • range validation (order, bounds, past dates, platform min/max nights),
//   • quote term arithmetic (per-night rate × nights + mandatory fees),
//   • quote expiry that never outlives the check-in date,
//   • half-open overlap detection.
//
// India has one time zone and no daylight saving, so a "night" is always one
// calendar day. We never add milliseconds to a local Date: both dates are
// first mapped to UTC midnight from their calendar parts, which makes the
// result independent of the server timezone and of DST elsewhere.

import { QUOTE_WINDOW_HOURS, indiaLocalDateTimeToEpoch } from "@/lib/bookingPolicy";

/** A stay must cover at least one night. Same-day in/out is zero nights. */
export const STAY_MIN_NIGHTS = 1;

/** Platform ceiling, mirrored by the database CHECK constraints. */
export const STAY_MAX_NIGHTS = 90;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export interface StayDateRange {
  checkIn: string;
  checkOut: string;
  nights: number;
}

export type StayRangeResult =
  | { ok: true; range: StayDateRange }
  | { ok: false; error: string };

export type PriceUnit = "night" | "day" | "event" | "hour";

const PRICE_UNITS: Readonly<Record<string, PriceUnit>> = {
  night: "night",
  per_night: "night",
  day: "day",
  per_day: "day",
  event: "event",
  per_event: "event",
  hour: "hour",
  per_hour: "hour",
};

/** Normalize a stored price unit. Unknown units stay `null`, never guessed. */
export function normalizePriceUnit(value: string | null | undefined): PriceUnit | null {
  const key = value?.trim().toLowerCase();
  if (!key) return null;
  return PRICE_UNITS[key] ?? null;
}

interface CalendarParts {
  year: number;
  month: number;
  day: number;
}

/**
 * Parse a strict `YYYY-MM-DD` calendar date. Rejects times, offsets, impossible
 * days (2027-02-30) and any value that would need a timezone to interpret.
 */
export function parseCalendarDate(value: unknown): CalendarParts | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2999) return null;
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) return null;
  return { year, month, day };
}

function isCalendarDate(value: unknown): value is string {
  return parseCalendarDate(value) !== null;
}

function toUtcMidnight(parts: CalendarParts): number {
  return Date.UTC(parts.year, parts.month - 1, parts.day);
}

function formatUtcMidnight(ms: number): string {
  const date = new Date(ms);
  const year = String(date.getUTCFullYear()).padStart(4, "0");
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Add whole calendar days to a strict date. Returns null for invalid input. */
export function addCalendarDays(date: string, days: number): string | null {
  const parts = parseCalendarDate(date);
  if (!parts || !Number.isInteger(days)) return null;
  return formatUtcMidnight(toUtcMidnight(parts) + days * DAY_MS);
}

/**
 * Nights between two strict calendar dates: check-out minus check-in.
 * Returns null when either date is invalid. Zero and negative ranges return
 * the real difference so the caller can explain the problem.
 */
export function nightsBetween(checkIn: string, checkOut: string): number | null {
  const start = parseCalendarDate(checkIn);
  const end = parseCalendarDate(checkOut);
  if (!start || !end) return null;
  return Math.round((toUtcMidnight(end) - toUtcMidnight(start)) / DAY_MS);
}

export interface ValidateStayInput {
  checkIn: unknown;
  checkOut: unknown;
  /** India-local today (YYYY-MM-DD). Omit to skip the past-date rule. */
  todayIst?: string;
  minNights?: number;
  maxNights?: number;
}

/**
 * Validate a stay range. Messages are written for a guest, not for a log.
 * A same-day range is refused because it has no night to sell.
 */
export function validateStayRange(input: ValidateStayInput): StayRangeResult {
  if (!isCalendarDate(input.checkIn)) {
    return { ok: false, error: "Choose a valid check-in date (YYYY-MM-DD)." };
  }
  if (!isCalendarDate(input.checkOut)) {
    return { ok: false, error: "Choose a valid check-out date (YYYY-MM-DD)." };
  }
  const checkIn = input.checkIn;
  const checkOut = input.checkOut;

  if (input.todayIst && isCalendarDate(input.todayIst) && checkIn < input.todayIst) {
    return { ok: false, error: "Check-in cannot be in the past." };
  }

  const nights = nightsBetween(checkIn, checkOut);
  if (nights === null) {
    return { ok: false, error: "The stay dates could not be read." };
  }
  if (nights === 0) {
    return { ok: false, error: "Check-out must be after check-in. A stay needs at least one night." };
  }
  if (nights < 0) {
    return { ok: false, error: "Check-out must be after check-in." };
  }

  const minNights = Math.max(STAY_MIN_NIGHTS, input.minNights ?? STAY_MIN_NIGHTS);
  const maxNights = Math.min(STAY_MAX_NIGHTS, input.maxNights ?? STAY_MAX_NIGHTS);

  if (nights < minNights) {
    return { ok: false, error: `This stay needs at least ${minNights} night${minNights === 1 ? "" : "s"}.` };
  }
  if (nights > maxNights) {
    return { ok: false, error: `This stay can be at most ${maxNights} nights. Please split longer requests.` };
  }

  return { ok: true, range: { checkIn, checkOut, nights } };
}

/**
 * A quote must not stay payable past the start of the stay. The earlier of the
 * standard quote window and check-in midnight (India time) wins.
 */
export function quoteExpiryForStay(nowMs: number, checkIn: string): Date {
  const windowEnd = nowMs + QUOTE_WINDOW_HOURS * HOUR_MS;
  const checkInStart = indiaLocalDateTimeToEpoch(checkIn, "00:00");
  if (checkInStart === null) return new Date(windowEnd);
  return new Date(Math.min(windowEnd, Math.max(checkInStart, nowMs)));
}

/**
 * Half-open range overlap: [aStart, aEnd) intersects [bStart, bEnd).
 * The end date is the check-out day, which is free for the next stay.
 */
export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  if (!isCalendarDate(aStart) || !isCalendarDate(aEnd) || !isCalendarDate(bStart) || !isCalendarDate(bEnd)) {
    return false;
  }
  return aStart < bEnd && bStart < aEnd;
}

export interface StayQuoteTerms {
  unit: unknown;
  nightlyRate: unknown;
  nights: unknown;
  fees?: unknown;
}

export type StayQuoteResult =
  | { ok: true; nightlyRate: number; nights: number; fees: number; total: number }
  | { ok: false; error: string };

function positiveMoney(value: unknown): number | null {
  const amount = typeof value === "string" ? Number(value) : value;
  if (typeof amount !== "number" || !Number.isFinite(amount)) return null;
  return amount;
}

/**
 * A per-night total is only calculated from an explicit per-night unit.
 * Zero is not a price: a free stay is not a quote, it is a private agreement.
 */
export function computeStayQuote(input: StayQuoteTerms): StayQuoteResult {
  if (normalizePriceUnit(typeof input.unit === "string" ? input.unit : null) !== "night") {
    return { ok: false, error: "Choose a price unit. A stay quote must be priced per night." };
  }
  const nightlyRate = positiveMoney(input.nightlyRate);
  if (nightlyRate === null || nightlyRate <= 0) {
    return { ok: false, error: "Enter a nightly rate above ₹0." };
  }
  const nights = typeof input.nights === "number" ? input.nights : Number(input.nights);
  if (!Number.isInteger(nights) || nights < STAY_MIN_NIGHTS || nights > STAY_MAX_NIGHTS) {
    return { ok: false, error: "The stay length is not valid for a quote." };
  }
  const rawFees = input.fees === undefined || input.fees === null || input.fees === "" ? 0 : positiveMoney(input.fees);
  if (rawFees === null || rawFees < 0) {
    return { ok: false, error: "Mandatory fees cannot be negative." };
  }
  // Round the rate to paise first: the database stores numeric(12,2) and
  // enforces total = round(rate × nights, 2) + fees on that stored value, so
  // the arithmetic must use the same number the row will hold.
  const rate = Math.round(nightlyRate * 100) / 100;
  const fees = Math.round(rawFees * 100) / 100;
  const total = Math.round((rate * nights + fees) * 100) / 100;
  if (!Number.isFinite(total) || total <= 0) {
    return { ok: false, error: "The quote total must be above ₹0." };
  }
  return { ok: true, nightlyRate: rate, nights, fees, total };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function shortDate(value: string): string {
  const parts = parseCalendarDate(value);
  if (!parts) return value;
  return `${parts.day} ${MONTHS[parts.month - 1]} ${parts.year}`;
}

/** "12 Jan 2027 → 15 Jan 2027 · 3 nights" for notifications and cards. */
export function formatStayRange(input: {
  checkIn: string;
  checkOut: string;
  nights?: number | null;
}): string {
  const nights = input.nights ?? nightsBetween(input.checkIn, input.checkOut);
  const suffix = nights && nights > 0 ? ` · ${nights} night${nights === 1 ? "" : "s"}` : "";
  return `${shortDate(input.checkIn)} → ${shortDate(input.checkOut)}${suffix}`;
}

/** One line for any lead: stay range, or the event date. */
export function formatLeadDates(input: {
  dateMode?: string | null;
  eventDate: string;
  stayCheckIn?: string | null;
  stayCheckOut?: string | null;
  stayNights?: number | null;
}): string {
  if (input.dateMode === "stay" && input.stayCheckIn && input.stayCheckOut) {
    return formatStayRange({
      checkIn: input.stayCheckIn,
      checkOut: input.stayCheckOut,
      nights: input.stayNights,
    });
  }
  return input.eventDate;
}
