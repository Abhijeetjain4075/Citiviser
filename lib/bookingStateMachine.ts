// lib/bookingStateMachine.ts — centralized booking status transition rules.
//
// Payment truth rules:
//   • A UTR submission is not payment verification. Only the host may confirm
//     receipt (confirmBooking) after checking their bank statement.
//   • A refund is an off-platform arrangement between guest and host. The
//     application must not invent a "refunded" state without real evidence.
//   • Deletion/archival is not a status transition. Hard-delete/archive must
//     preserve historical status and payment evidence.
//
// Administrator overrides are deliberately narrow: an administrator may only
// cancel a booking that is not terminal. Terminal states (completed, cancelled,
// refunded) can never be reopened. Admin actions cannot set confirmed,
// completed, refunded, utr_submitted, or slot_locked.

import type { BookingStatus } from "@/types";

export const ALL_BOOKING_STATUSES: readonly BookingStatus[] = [
  "slot_locked",
  "utr_submitted",
  "confirmed",
  "completed",
  "cancelled",
  "refunded",
];

export const TERMINAL_BOOKING_STATUSES: readonly BookingStatus[] = [
  "completed",
  "cancelled",
  "refunded",
];

const ADMIN_ALLOWED_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  slot_locked:  ["cancelled"],
  utr_submitted: ["cancelled"],
  confirmed:    ["cancelled"],
  completed:    [],
  cancelled:    [],
  refunded:     [],
};

export class BookingPolicyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BookingPolicyError";
  }
}

export function isTerminalBookingStatus(status: string): boolean {
  return (TERMINAL_BOOKING_STATUSES as readonly string[]).includes(status);
}

export function canAdminTransitionBooking(from: string, to: string): boolean {
  const allowed = ADMIN_ALLOWED_TRANSITIONS[from as BookingStatus] ?? [];
  return from !== to && (allowed as readonly string[]).includes(to);
}

export function assertAdminBookingTransition(from: string, to: string): void {
  if (!(ALL_BOOKING_STATUSES as readonly string[]).includes(to)) {
    throw new BookingPolicyError("Unknown booking status.");
  }
  if (from === to) {
    throw new BookingPolicyError("Booking is already in that status.");
  }
  if (!canAdminTransitionBooking(from, to)) {
    throw new BookingPolicyError(
      isTerminalBookingStatus(from)
        ? "A terminal booking cannot be reopened or changed."
        : "An administrator can only cancel an active booking. Confirmation requires host payment verification; refunds are arranged off-platform.",
    );
  }
}

/** Amount edits are only legal before any payment evidence exists. */
export function canEditBookingAmount(state: {
  status: string;
  utr?: string | null;
  utrSubmittedAt?: Date | string | null;
  utrVerified?: boolean | null;
  deletedAt?: Date | string | null;
}): boolean {
  if (state.deletedAt) return false;
  if (state.status !== "slot_locked") return false;
  if (state.utr !== null && state.utr !== undefined) return false;
  if (state.utrSubmittedAt !== null && state.utrSubmittedAt !== undefined) return false;
  if (state.utrVerified === true) return false;
  return true;
}
