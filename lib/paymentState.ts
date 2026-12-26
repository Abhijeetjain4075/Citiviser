// lib/paymentState.ts — truthful payment and refund state for the
// guest-to-host UPI flow.
//
// Boundary: Citiviser does not receive, hold, send, reverse, or independently
// verify money. Two separate facts exist and must never be merged:
//
//   1. Payment evidence
//        - "UTR submitted": the guest typed a reference.
//        - "Payment confirmed by host": the host of the booking pressed
//          confirm after checking their own bank statement. Only the host
//          action sets `utrVerified`.
//   2. Refund evidence
//        - "Refund due": an amount this platform calculates from the policy.
//          It is owed by the host and has NOT been confirmed as sent.
//        - "Refund reported by host": the host recorded that they sent money
//          back. Even then, Citiviser only relays the host's report and
//          never labels a booking "Refunded".
//
// All date cut-offs are evaluated on the Indian calendar (Asia/Kolkata),
// independent of the server time zone.

import { isUtrVerificationExpired, indiaLocalDateTimeToEpoch } from "./bookingPolicy";

const HOUR_MS = 60 * 60 * 1000;

export type PaymentState =
  | "awaiting_guest_payment"
  | "utr_submitted"
  | "host_verification_overdue"
  | "payment_confirmed_by_host"
  | "payment_confirmed_then_cancelled"
  | "payment_not_confirmed";

export type RefundState =
  | "not_applicable"
  | "no_refund_due"
  | "refund_due"
  | "refund_reported_by_host"
  | "legacy_admin_record";

export type RefundDueReason =
  | "guest_cancel_50"
  | "guest_cancel_25"
  | "guest_cancel_0"
  | "guest_cancel_unpaid"
  | "host_cancel_full"
  | "admin_cancel_full"
  | "admin_cancel_unpaid"
  | "legacy_admin_record";

export const REFUND_DUE_REASONS: readonly RefundDueReason[] = [
  "guest_cancel_50",
  "guest_cancel_25",
  "guest_cancel_0",
  "guest_cancel_unpaid",
  "host_cancel_full",
  "admin_cancel_full",
  "admin_cancel_unpaid",
  "legacy_admin_record",
];

export interface PaymentSnapshot {
  status: string;
  utr?: string | null;
  utrSubmittedAt?: Date | string | null;
  utrVerified?: boolean | null;
  utrVerifiedAt?: Date | string | null;
  eventDate: string;
  checkoutDate?: string | null;
  timeSlot?: string | null;
}

export interface RefundSnapshot {
  status: string;
  utrVerified?: boolean | null;
  refundDueAmount?: string | number | null;
  refundDueReason?: string | null;
  refundReportedAmount?: string | number | null;
  refundReportedAt?: Date | string | null;
  refundReportedNote?: string | null;
  /** DEPRECATED (0022): an old administrator record, not host evidence. */
  refundAmount?: string | number | null;
  /** DEPRECATED (0022): when the old administrator record was written. */
  refundedAt?: Date | string | null;
}

export type CancelledStatus = "cancelled" | "refunded";

export const PAYMENT_STATE_LABELS: Record<PaymentState, string> = {
  awaiting_guest_payment: "Awaiting guest payment",
  utr_submitted: "UTR submitted — host checking transfer",
  host_verification_overdue: "UTR submitted — host has not confirmed",
  payment_confirmed_by_host: "Payment confirmed by host",
  payment_confirmed_then_cancelled: "Payment confirmed by host — booking cancelled",
  payment_not_confirmed: "Payment not confirmed by host",
};

export const REFUND_STATE_LABELS: Record<RefundState, string> = {
  not_applicable: "No refund applies",
  no_refund_due: "No refund due under the policy",
  refund_due: "Refund due from host — not yet reported as sent",
  refund_reported_by_host: "Refund reported by host",
  legacy_admin_record: "Unverified past admin refund note",
};

/**
 * A refund line belongs only to a cancelled or legacy `refunded` booking. A
 * live or completed booking has no refund question, so the guest, host and
 * admin screens must not print one.
 */
export function refundLineApplies(status: string | null | undefined): boolean {
  return status === "cancelled" || status === "refunded";
}

/**
 * True when the stored row is in the legacy `refunded` status. That status
 * came from an administrator recording a refund without host evidence. It is
 * read as "refund reported" at best and is never written by new code.
 */
export function isLegacyRefundedStatus(status: string | null | undefined): boolean {
  return status === "refunded";
}

/** Start of the event or stay in India time. Used for both refund tiers and cancellation deadlines. */
export function bookingStartEpoch(input: {
  eventDate: string;
  checkoutDate?: string | null;
  timeSlot?: string | null;
}): number | null {
  // A stay starts when the check-in day starts (00:00 IST). A one-day event
  // starts at its recorded time, or 23:59 IST when no time was agreed.
  if (input.checkoutDate) return indiaLocalDateTimeToEpoch(input.eventDate, "00:00");
  const time = input.timeSlot && /^([01]\d|2[0-3]):([0-5]\d)$/.test(input.timeSlot)
    ? input.timeSlot
    : "23:59";
  return indiaLocalDateTimeToEpoch(input.eventDate, time);
}

export function derivePaymentState(booking: PaymentSnapshot, nowMs: number): PaymentState {
  const verified = booking.utrVerified === true;
  const cancelled = booking.status === "cancelled" || booking.status === "refunded";

  if (verified) {
    return cancelled ? "payment_confirmed_then_cancelled" : "payment_confirmed_by_host";
  }
  if (cancelled) return "payment_not_confirmed";

  if (booking.status === "utr_submitted" || booking.utr) {
    if (booking.status === "slot_locked" && !booking.utr) return "awaiting_guest_payment";
    if (booking.status === "utr_submitted") {
      const overdue = isUtrVerificationExpired(
        { utrSubmittedAt: booking.utrSubmittedAt, eventDate: booking.eventDate },
        nowMs,
      );
      return overdue ? "host_verification_overdue" : "utr_submitted";
    }
  }
  return "awaiting_guest_payment";
}

interface LegacyAdminRecord {
  amount: number | null;
  recordedAt: Date | string | null;
}

/**
 * The old `refunded` status was written by an administrator without host
 * evidence. Its `refund_amount` / `refunded_at` record is kept as a past admin
 * note and shown to every screen, but it is never read as a sent refund.
 */
function legacyAdminRecord(booking: RefundSnapshot): LegacyAdminRecord | null {
  if (booking.status !== "refunded") return null;
  const legacyAmount = toAmount(booking.refundAmount);
  const legacyAt = booking.refundedAt ?? null;
  const flagged = booking.refundDueReason === "legacy_admin_record";
  if (legacyAmount === 0 && !legacyAt && !flagged) return null;

  const reported = toAmount(booking.refundReportedAmount);
  const due = toAmount(booking.refundDueAmount);
  const amount = legacyAmount > 0 ? legacyAmount : reported > 0 ? reported : due > 0 ? due : null;
  return {
    amount,
    recordedAt: legacyAt ?? booking.refundReportedAt ?? null,
  };
}

export interface RefundStateResult {
  state: RefundState;
  dueAmount: number;
  reportedAmount: number | null;
  partial: boolean;
  /** Amount written by the old administrator record, when one exists. */
  legacyAmount: number | null;
  /** When the old administrator record was written, when known. */
  legacyRecordedAt: Date | string | null;
}

export function deriveRefundState(booking: RefundSnapshot): RefundStateResult {
  const dueAmount = toAmount(booking.refundDueAmount);
  const reported = booking.refundReportedAt && booking.refundReportedAmount != null
    ? toAmount(booking.refundReportedAmount)
    : null;

  const legacy = legacyAdminRecord(booking);
  if (legacy) {
    return {
      state: "legacy_admin_record",
      dueAmount,
      reportedAmount: null,
      partial: false,
      legacyAmount: legacy.amount,
      legacyRecordedAt: legacy.recordedAt,
    };
  }
  if (reported !== null) {
    return {
      state: "refund_reported_by_host",
      dueAmount,
      reportedAmount: reported,
      partial: reported + 0.005 < dueAmount,
      legacyAmount: null,
      legacyRecordedAt: null,
    };
  }
  if (booking.utrVerified !== true) {
    return { state: "not_applicable", dueAmount: 0, reportedAmount: null, partial: false, legacyAmount: null, legacyRecordedAt: null };
  }
  if (dueAmount > 0) {
    return { state: "refund_due", dueAmount, reportedAmount: null, partial: false, legacyAmount: null, legacyRecordedAt: null };
  }
  return { state: "no_refund_due", dueAmount: 0, reportedAmount: null, partial: false, legacyAmount: null, legacyRecordedAt: null };
}

/**
 * A host may report a refund only when a positive policy amount is due. A
 * zero-rupee report says nothing and must not be offered.
 */
export function canReportRefund(refund: RefundStateResult): boolean {
  return refund.state === "refund_due" && refund.dueAmount > 0;
}

function toAmount(value: string | number | null | undefined): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function roundRupees(amount: number): number {
  return Math.round(amount);
}

/**
 * Refund amount owed by the host when the GUEST cancels a booking whose
 * payment the host already confirmed.
 *
 *   >= 72 hours before start : 50% of the advance
 *   >= 24 and < 72 hours     : 25% of the advance
 *   < 24 hours               : 0
 *
 * Returns null when the start has already passed (self-service cancellation
 * is closed) or when the stored date is invalid.
 */
export function guestRefundDue(
  advanceAmount: number,
  startEpochMs: number | null,
  nowMs: number,
): { amount: number; reason: RefundDueReason } | null {
  if (!Number.isFinite(advanceAmount) || advanceAmount < 0 || !Number.isFinite(nowMs)) return null;
  if (startEpochMs === null || !Number.isFinite(startEpochMs)) return null;
  if (nowMs >= startEpochMs) return null;

  const hours = (startEpochMs - nowMs) / HOUR_MS;
  if (hours >= 72) return { amount: roundRupees(advanceAmount * 0.5), reason: "guest_cancel_50" };
  if (hours >= 24) return { amount: roundRupees(advanceAmount * 0.25), reason: "guest_cancel_25" };
  return { amount: 0, reason: "guest_cancel_0" };
}

/** A host cancellation returns the whole confirmed advance. */
export function hostCancellationRefundDue(advanceAmount: number): number {
  if (!Number.isFinite(advanceAmount) || advanceAmount < 0) return 0;
  return roundRupees(advanceAmount);
}

export type CancelBlockReason = "not_cancellable_status" | "event_started";

export interface CancelPermission {
  allowed: boolean;
  reason?: CancelBlockReason;
}

const ACTIVE_STATUSES = ["slot_locked", "utr_submitted", "confirmed"];

/** Guest self-service cancellation is open only before the event or stay starts. */
export function canGuestCancel(booking: { status: string; eventDate: string; checkoutDate?: string | null; timeSlot?: string | null }, nowMs: number): CancelPermission {
  if (!ACTIVE_STATUSES.includes(booking.status)) return { allowed: false, reason: "not_cancellable_status" };
  const start = bookingStartEpoch(booking);
  if (start === null) return { allowed: false, reason: "event_started" };
  if (nowMs >= start) return { allowed: false, reason: "event_started" };
  return { allowed: true };
}

/**
 * A host may cancel a confirmed booking only before the event or stay starts.
 * After the start, only support can intervene and the dispute path applies.
 */
export function canHostCancel(booking: { status: string; eventDate: string; checkoutDate?: string | null; timeSlot?: string | null }, nowMs: number): CancelPermission {
  if (booking.status !== "confirmed") return { allowed: false, reason: "not_cancellable_status" };
  const start = bookingStartEpoch(booking);
  if (start === null) return { allowed: false, reason: "event_started" };
  if (nowMs >= start) return { allowed: false, reason: "event_started" };
  return { allowed: true };
}

/** Render-time helpers for client components (the page must not call Date.now during render). */
export function paymentStateNow(booking: PaymentSnapshot): PaymentState {
  return derivePaymentState(booking, Date.now());
}

export function guestCancellationOpen(booking: PaymentSnapshot): boolean {
  return canGuestCancel(booking, Date.now()).allowed;
}

/** Short status chip for a booking list. Never returns the bare word "Refunded". */
export function bookingStatusLabel(booking: PaymentSnapshot & RefundSnapshot): string {
  const refund = deriveRefundState(booking);
  if (refund.state === "legacy_admin_record") return "Cancelled — unverified past admin note";
  if (refund.state === "refund_reported_by_host") {
    return refund.partial ? "Partial refund reported by host" : "Refund reported by host";
  }
  if (refund.state === "refund_due") return "Cancelled — refund due from host";
  if (booking.status === "cancelled" || booking.status === "refunded") {
    return booking.utrVerified === true ? "Cancelled" : "Cancelled — payment not confirmed";
  }
  switch (booking.status) {
    case "slot_locked": return PAYMENT_STATE_LABELS.awaiting_guest_payment;
    case "utr_submitted": return PAYMENT_STATE_LABELS.utr_submitted;
    case "confirmed": return PAYMENT_STATE_LABELS.payment_confirmed_by_host;
    case "completed": return "Completed — payment confirmed by host";
    default: return booking.status;
  }
}
