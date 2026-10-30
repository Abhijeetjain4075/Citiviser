import type { bookings } from "@/db/schema/leads";

type StoredBooking = typeof bookings.$inferSelect;

/** Minimal booking fields required by the guest dashboard. */
export type GuestBookingFeedItem = Pick<
  StoredBooking,
  | "id" | "venueName" | "venueCity" | "venueImage" | "listingType"
  | "eventDate" | "checkoutDate" | "timeSlot"
  | "totalAmount" | "advanceAmount" | "balanceAmount"
  | "utr" | "utrVerified" | "status" | "createdAt"
>;

/**
 * Host dashboard fields. Guest contact details are disclosed only to the
 * authenticated owner; government-ID document URLs remain private.
 */
export type HostBookingFeedItem = Pick<
  StoredBooking,
  | "id" | "venueName"
  | "guestName" | "guestEmail" | "guestPhone"
  | "eventDate" | "checkoutDate" | "listingType" | "timeSlot" | "guestCount" | "eventType"
  | "specialRequests"
  | "totalAmount" | "advanceAmount" | "balanceAmount"
  | "utr" | "utrVerified" | "status" | "createdAt"
>;

export function toGuestBookingFeedItem(row: GuestBookingFeedItem): GuestBookingFeedItem {
  return {
    id: row.id,
    venueName: row.venueName,
    venueCity: row.venueCity,
    venueImage: row.venueImage,
    listingType: row.listingType,
    eventDate: row.eventDate,
    checkoutDate: row.checkoutDate,
    timeSlot: row.timeSlot,
    totalAmount: row.totalAmount,
    advanceAmount: row.advanceAmount,
    balanceAmount: row.balanceAmount,
    utr: row.utr,
    utrVerified: row.utrVerified,
    status: row.status,
    createdAt: row.createdAt,
  };
}

export function toHostBookingFeedItem(row: HostBookingFeedItem): HostBookingFeedItem {
  return {
    id: row.id,
    venueName: row.venueName,
    listingType: row.listingType,
    guestName: row.guestName,
    guestEmail: row.guestEmail,
    guestPhone: row.guestPhone,
    eventDate: row.eventDate,
    checkoutDate: row.checkoutDate,
    timeSlot: row.timeSlot,
    guestCount: row.guestCount,
    eventType: row.eventType,
    specialRequests: row.specialRequests,
    totalAmount: row.totalAmount,
    advanceAmount: row.advanceAmount,
    balanceAmount: row.balanceAmount,
    utr: row.utr,
    utrVerified: row.utrVerified,
    status: row.status,
    createdAt: row.createdAt,
  };
}
