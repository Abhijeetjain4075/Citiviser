import { describe, expect, it } from "vitest";
import {
  toGuestBookingFeedItem,
  toHostBookingFeedItem,
  type GuestBookingFeedItem,
  type HostBookingFeedItem,
} from "@/lib/bookingFeed";

describe("role-specific booking feed projections", () => {
  it("keeps guest responses free of host payout, identity, and document fields", () => {
    const source = {
      id: "book_guest_1",
      venueName: "Example Hall",
      venueCity: "Delhi",
      venueImage: null,
      listingType: "Venue",
      eventDate: "2026-12-01",
      checkoutDate: null,
      timeSlot: "18:00",
      totalAmount: "10000.00",
      advanceAmount: "2000.00",
      balanceAmount: "8000.00",
      utr: "ABC123456789",
      utrVerified: false,
      status: "utr_submitted",
      createdAt: new Date("2026-10-30T00:00:00.000Z"),
      ownerUid: "host-user",
      ownerEmail: "host@example.invalid",
      hostPhone: "+910000000000",
      hostUpiId: "host@upi",
      guestIdDocumentUrl: "https://private.invalid/id.png",
      guestUid: "guest-user",
    } as unknown as Parameters<typeof toGuestBookingFeedItem>[0] & Record<string, unknown>;

    const result = toGuestBookingFeedItem(source);
    expect(Object.keys(result).sort()).toEqual([
      "advanceAmount", "balanceAmount", "createdAt", "eventDate", "id",
      "status", "timeSlot", "totalAmount", "utr", "utrVerified",
      "venueCity", "venueImage", "venueName", "listingType", "checkoutDate",
    ].sort());
    expect(result).not.toHaveProperty("hostUpiId");
    expect(result).not.toHaveProperty("ownerEmail");
    expect(result).not.toHaveProperty("guestIdDocumentUrl");
  });

  it("gives a host operational guest contact data, never ID document URLs or payout secrets", () => {
    const source = {
      id: "book_host_1",
      venueName: "Example Hall",
      guestName: "Guest",
      guestEmail: "guest@example.invalid",
      guestPhone: "+911234567890",
      eventDate: "2026-12-01",
      checkoutDate: null,
      listingType: "Venue",
      timeSlot: "18:00",
      guestCount: 100,
      eventType: "Wedding",
      specialRequests: "Vegetarian catering",
      totalAmount: "10000.00",
      advanceAmount: "2000.00",
      balanceAmount: "8000.00",
      utr: "ABC123456789",
      utrVerified: false,
      status: "utr_submitted",
      createdAt: new Date("2026-10-30T00:00:00.000Z"),
      guestIdDocumentUrl: "https://private.invalid/id.png",
      hostUpiId: "host@upi",
      ownerEmail: "host@example.invalid",
    } as unknown as Parameters<typeof toHostBookingFeedItem>[0] & Record<string, unknown>;

    const result = toHostBookingFeedItem(source);
    expect(result.guestEmail).toBe("guest@example.invalid");
    expect(result.guestPhone).toBe("+911234567890");
    expect(Object.keys(result).sort()).toEqual([
      "advanceAmount", "balanceAmount", "createdAt", "eventDate", "eventType",
      "guestCount", "guestEmail", "guestName", "guestPhone", "id",
      "specialRequests", "status", "timeSlot", "totalAmount", "utr",
      "utrVerified", "venueName", "checkoutDate", "listingType",
    ].sort());
    expect(result).not.toHaveProperty("guestIdDocumentUrl");
    expect(result).not.toHaveProperty("hostUpiId");
    expect(result).not.toHaveProperty("ownerEmail");
  });
});
