"use server";

// Browser Server Actions authenticate from the first-party session cookie.
// Native API routes call the same booking operations after verifying a
// Supabase Bearer token in the route handler.

import { requireAuth } from "@/lib/auth";
import type { ActionResult } from "@/types";
import { toActionError } from "@/lib/actionErrors";
import {
  submitUTRForCaller,
  hostRejectBookingForCaller,
  cancelBookingForCaller,
  confirmBookingForCaller,
  linkAnonLeadToRealUserForCaller,
  submitQuoteForCaller,
} from "@/lib/bookingOperations";

export async function submitUTR(formData: FormData): Promise<ActionResult> {
  let caller;
  try { caller = await requireAuth(); }
  catch (err: unknown) {
    return { success: false, error: toActionError(err, "Please sign in to submit your UTR.", "booking.submitUTR") };
  }
  return submitUTRForCaller(caller, formData);
}

export async function hostRejectBooking(formData: FormData): Promise<ActionResult> {
  let caller;
  try { caller = await requireAuth(); }
  catch (err: unknown) {
    return { success: false, error: toActionError(err, "Please sign in.", "booking.auth") };
  }
  return hostRejectBookingForCaller(caller, formData);
}

export async function cancelBooking(formData: FormData): Promise<ActionResult<{
  refundAmount: number;
  paymentVerified: boolean;
  payee: string | null;
  note: string;
}>> {
  let caller;
  try { caller = await requireAuth(); }
  catch (err: unknown) {
    return { success: false, error: toActionError(err, "Please sign in.", "booking.auth") };
  }
  return cancelBookingForCaller(caller, formData);
}

export async function confirmBooking(formData: FormData): Promise<ActionResult> {
  let caller;
  try { caller = await requireAuth(); }
  catch (err: unknown) {
    return { success: false, error: toActionError(err, "Please sign in.", "booking.auth") };
  }
  return confirmBookingForCaller(caller, formData);
}

export async function linkAnonLeadToRealUser(formData: FormData): Promise<ActionResult> {
  let caller;
  try { caller = await requireAuth(); }
  catch (err: unknown) {
    return { success: false, error: toActionError(err, "Please sign in.", "booking.auth") };
  }
  return linkAnonLeadToRealUserForCaller(caller, formData);
}

export async function submitQuote(formData: FormData): Promise<ActionResult> {
  let caller;
  try { caller = await requireAuth(); }
  catch {
    return { success: false, error: "Please sign in to submit a quote." };
  }
  return submitQuoteForCaller(caller, formData);
}
