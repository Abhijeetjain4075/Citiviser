import type { Venue, VenueCategory, VenueStatus } from "@/types";

/**
 * Allowlisted transport shape for publicly rendered venue cards.
 *
 * Do not spread ORM rows into client components: venue rows also contain
 * private owner contact details, direct-payment routing and internal fields.
 */
export type PublicVenueSource = {
  id: string;
  slug: string | null;
  propertyName: string;
  description: string | null;
  propertyType: string;
  listingType: string | null;
  city: string | null;
  state: string | null;
  price: string | number | null;
  priceUnit: string | null;
  minGuestCapacity: number | null;
  maxGuestCapacity: number | null;
  coverImage: string | null;
  images: string[] | null;
  amenities: string[] | null;
  status: string;
  verified: boolean;
};

export type PublicVenueCard = Pick<
  Venue,
  | "id" | "slug" | "propertyName" | "description" | "category"
  | "listingType" | "city" | "state" | "price" | "priceUnit"
  | "capacity" | "minGuestCapacity" | "maxGuestCapacity"
  | "amenities" | "images" | "coverImage" | "status" | "verified"
>;

const CATEGORIES: readonly VenueCategory[] = [
  "Banquet Hall", "Farmhouse", "Resort", "Conference Room", "Marriage Garden",
  "Homestay", "Rooftop", "Lawn", "Hotel", "Other",
];

const STATUSES: readonly VenueStatus[] = [
  "draft", "pending", "published", "rejected", "inactive", "deleted", "unclaimed",
];

function finitePrice(value: string | number | null): number {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : 0;
  if (typeof value !== "string" || !/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value.trim())) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function publicPriceUnit(value: string | null): PublicVenueCard["priceUnit"] {
  switch (value) {
    case "day":
    case "night":
    case "event":
    case "hour":
      return value;
    case "per_day":
      return "day";
    case "per_night":
      return "night";
    case "per_event":
      return "event";
    case "per_hour":
      return "hour";
    default:
      return undefined;
  }
}

/** Build a strictly public DTO; never use object spread on the database row. */
export function toPublicVenueCard(source: PublicVenueSource): PublicVenueCard {
  const propertyType = CATEGORIES.includes(source.propertyType as VenueCategory)
    ? source.propertyType as VenueCategory
    : "Other";
  const status = STATUSES.includes(source.status as VenueStatus)
    ? source.status as VenueStatus
    : "pending";

  return {
    id: source.id,
    slug: source.slug || undefined,
    propertyName: source.propertyName,
    description: source.description || "",
    category: propertyType,
    listingType: source.listingType === "Stay" ? "Stay" : "Venue",
    city: source.city || "",
    state: source.state || undefined,
    price: finitePrice(source.price),
    priceUnit: publicPriceUnit(source.priceUnit),
    capacity: source.maxGuestCapacity ?? undefined,
    minGuestCapacity: source.minGuestCapacity ?? undefined,
    maxGuestCapacity: source.maxGuestCapacity ?? undefined,
    amenities: Array.isArray(source.amenities) ? source.amenities.filter((v): v is string => typeof v === "string") : [],
    images: Array.isArray(source.images) ? source.images.filter((v): v is string => typeof v === "string") : [],
    coverImage: source.coverImage || undefined,
    status,
    verified: source.verified === true,
  };
}
