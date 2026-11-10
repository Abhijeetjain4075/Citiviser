export type VenueListingType = "Venue" | "Stay";
export type VenuePriceUnit = "per_event" | "per_day" | "per_hour" | "per_person" | "per_night" | "per_month";

export interface VenuePublicationCandidate {
  id: string;
  status: string;
  ownerUid: string | null;
  verified: boolean;
  deletedAt: Date | null;
  propertyName: string;
  listingType: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  price: string | number;
  priceUnit: string | null;
  description: string | null;
  coverImage: string | null;
  images: string[] | null;
  ownerName: string | null;
  ownerPhone: string | null;
  hostUpiId: string | null;
}

export interface VenuePublicationBlocker {
  code: string;
  message: string;
}

const VENUE_PRICE_UNITS = new Set(["per_event", "per_day", "per_hour", "per_person"]);
const STAY_PRICE_UNITS = new Set(["per_night", "per_month"]);

/**
 * A venue may enter public inventory only after an admin review and only while
 * its record remains host-owned and complete. This function is pure so the
 * data-quality rules are tested independently of database authorization.
 */
export function getVenuePublicationBlockers(
  venue: VenuePublicationCandidate,
): VenuePublicationBlocker[] {
  const blockers: VenuePublicationBlocker[] = [];
  const add = (code: string, message: string) => blockers.push({ code, message });

  if (venue.status !== "pending") add("invalid-status", "Only pending listings can enter the publication review.");
  if (venue.deletedAt) add("deleted", "Deleted listings cannot be published.");
  if (!venue.ownerUid?.trim()) add("missing-owner", "The listing must be assigned to a canonical host account.");
  if (venue.verified) add("already-verified", "This listing is already marked as reviewed.");
  if (venue.propertyName.trim().length < 5) add("property-name", "Add a property name of at least five characters.");
  if (venue.listingType !== "Venue" && venue.listingType !== "Stay") {
    add("listing-type", "Choose a supported Venue or Stay listing type.");
  }
  if (!venue.address?.trim() || venue.address.trim().length < 5) add("address", "Add the property's full street address.");
  if (!venue.city?.trim() || venue.city.trim().length < 2) add("city", "Add a valid city.");
  if (!venue.state?.trim() || venue.state.trim().length < 2) add("state", "Add a valid state.");
  if (!venue.pincode || !/^\d{6}$/.test(venue.pincode.trim())) add("pincode", "Add a valid six-digit pincode.");

  const price = typeof venue.price === "number" ? venue.price : Number(venue.price);
  if (!Number.isFinite(price) || price < 500) add("price", "The indicative listing price must be at least ₹500.");
  const unit = venue.priceUnit?.trim() ?? "";
  if (!unit) {
    add("price-unit", "Select an explicit price unit; it is never inferred from the listing type.");
  } else if (venue.listingType === "Venue" && !VENUE_PRICE_UNITS.has(unit)) {
    add("venue-price-unit", "Venue price unit must be per event, day, hour or person.");
  } else if (venue.listingType === "Stay" && !STAY_PRICE_UNITS.has(unit)) {
    add("stay-price-unit", "Stay price unit must be per night or month.");
  }

  if (!venue.description?.trim() || venue.description.trim().length < 20) {
    add("description", "Add an accurate property description of at least 20 characters.");
  }
  if (!venue.coverImage?.trim()) add("cover-image", "Add a real property cover photograph.");
  const images = Array.isArray(venue.images) ? venue.images.filter((value) => typeof value === "string" && value.trim()) : [];
  if (images.length === 0) add("gallery", "Add at least one property photograph to the gallery.");
  if (!venue.ownerName?.trim()) add("owner-name", "Add the authorized host contact name.");
  if (!venue.ownerPhone?.trim()) add("owner-phone", "Add a host contact phone number.");
  if (!venue.hostUpiId?.trim()) add("host-upi", "Add the host's direct UPI payee before accepting booking payments.");

  return blockers;
}

export function isPubliclyBookableVenue(venue: {
  status: string;
  verified: boolean;
  ownerUid: string | null;
  deletedAt: Date | null;
  listingType: string | null;
  price: string | number;
  priceUnit: string | null;
}): boolean {
  const price = typeof venue.price === "number" ? venue.price : Number(venue.price);
  const unit = venue.priceUnit?.trim() ?? "";
  const validUnit = venue.listingType === "Venue"
    ? VENUE_PRICE_UNITS.has(unit)
    : venue.listingType === "Stay"
      ? STAY_PRICE_UNITS.has(unit)
      : false;
  return venue.status === "published" &&
    venue.verified === true &&
    Boolean(venue.ownerUid?.trim()) &&
    venue.deletedAt === null &&
    Number.isFinite(price) &&
    price >= 500 &&
    validUnit;
}
