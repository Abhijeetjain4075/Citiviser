import type { bookings } from "@/db/schema/leads";

type StoredBooking = typeof bookings.$inferSelect;

/** Minimal booking fields required by the guest dashboard. */
type GuestBookingFeedRow = Pick<
  StoredBooking,
  | "id" | "venueName" | "venueCity" | "venueImage" | "listingType"
  | "eventDate" | "checkoutDate" | "timeSlot"
  | "totalAmount" | "advanceAmount" | "balanceAmount"
  | "utr" | "utrVerified" | "status" | "createdAt"
>;

export type GuestBookingFeedItem = Omit<
  GuestBookingFeedRow,
  "totalAmount" | "advanceAmount" | "balanceAmount"
> & {
  totalAmount: number;
  advanceAmount: number;
  balanceAmount: number;
};

/**
 * Host dashboard fields. Guest contact details are disclosed only to the
 * authenticated owner; government-ID document URLs remain private.
 */
type HostBookingFeedRow = Pick<
  StoredBooking,
  | "id" | "venueName"
  | "guestName" | "guestEmail" | "guestPhone"
  | "eventDate" | "checkoutDate" | "listingType" | "timeSlot" | "guestCount" | "eventType"
  | "specialRequests"
  | "totalAmount" | "advanceAmount" | "balanceAmount"
  | "utr" | "utrVerified" | "status" | "createdAt"
>;

export type HostBookingFeedItem = Omit<
  HostBookingFeedRow,
  "totalAmount" | "advanceAmount" | "balanceAmount"
> & {
  totalAmount: number;
  advanceAmount: number;
  balanceAmount: number;
};

export function toGuestBookingFeedItem(row: GuestBookingFeedRow): GuestBookingFeedItem {
  return {
    id: row.id,
    venueName: row.venueName,
    venueCity: row.venueCity,
    venueImage: row.venueImage,
    listingType: row.listingType,
    eventDate: row.eventDate,
    checkoutDate: row.checkoutDate,
    timeSlot: row.timeSlot,
    totalAmount: Number(row.totalAmount),
    advanceAmount: Number(row.advanceAmount),
    balanceAmount: Number(row.balanceAmount),
    utr: row.utr,
    utrVerified: row.utrVerified,
    status: row.status,
    createdAt: row.createdAt,
  };
}

export function toHostBookingFeedItem(row: HostBookingFeedRow): HostBookingFeedItem {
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
    totalAmount: Number(row.totalAmount),
    advanceAmount: Number(row.advanceAmount),
    balanceAmount: Number(row.balanceAmount),
    utr: row.utr,
    utrVerified: row.utrVerified,
    status: row.status,
    createdAt: row.createdAt,
  };
}
