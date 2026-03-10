// types/index.ts — Citiviser platform-wide TypeScript definitions

export type VenueCategory =
  | "Banquet Hall" | "Farmhouse" | "Resort" | "Conference Room"
  | "Marriage Garden" | "Homestay" | "Rooftop" | "Lawn" | "Hotel" | "Other";

export type VenueStatus   = "pending" | "active" | "rejected" | "inactive";
export type ListingType   = "Venue" | "Stay";
export type BookingStatus =
  | "slot_locked" | "pending_utr" | "utr_submitted"
  | "confirmed" | "completed" | "cancelled" | "refunded";
export type BlogStatus    = "draft" | "pending_review" | "published" | "rejected";
export type BlogCategory  =
  | "Venue Guide" | "Wedding Tips" | "Corporate Events"
  | "Travel & Stays" | "Host Guide" | "Platform Updates" | "City Spotlights";
export type HostStatus    = "active" | "pending" | "suspended";
export type UserRole      = "customer" | "host" | "admin";

// ── VENUE ────────────────────────────────────────────────────────────────────
export interface Venue {
  id:             string;
  slug:           string;
  propertyName:   string;
  description:    string;
  aiDescription:  string;
  category:       VenueCategory;
  listingType:    ListingType;
  location:       string;
  city:           string;
  state:          string;
  pincode:        string;
  price:          number;
  priceUnit:      "day" | "night";
  capacity:       number;
  amenities:      string[];
  images:         string[];
  coverImage:     string;
  ownerUid:       string;
  ownerEmail:     string;
  ownerName:      string;
  ownerPhone:     string;
  status:         VenueStatus;
  aiVerified:     boolean;
  aiScore:        number;
  rating:         number;
  reviewCount:    number;
  bookingCount:   number;
  seoTitle:       string;
  seoDescription: string;
  seoKeywords:    string[];
  createdAt:      string;
  updatedAt:      string;
  approvedAt?:    string;
}

// ── BOOKING ──────────────────────────────────────────────────────────────────
export interface Booking {
  id:              string;
  venueId:         string;
  venueSlug:       string;
  venueName:       string;
  venueCity:       string;
  venueImage:      string;
  ownerUid:        string;
  ownerEmail:      string;
  guestUid:        string;
  guestName:       string;
  guestEmail:      string;
  guestPhone:      string;
  eventDate:       string;
  timeSlot:        string;
  guestCount:      number;
  eventType:       string;
  specialRequests?: string;
  totalAmount:     number;
  advanceAmount:   number;
  balanceAmount:   number;
  platformFee:     number;
  utr:             string;
  utrVerified:     boolean;
  status:          BookingStatus;
  cancellationReason?: string;
  refundAmount?:   number;
  cancelledAt?:    string;
  createdAt:       string;
  updatedAt:       string;
  confirmedAt?:    string;
}

// ── BLOG ─────────────────────────────────────────────────────────────────────
export interface Blog {
  id:           string;
  slug:         string;
  title:        string;
  seoTitle:     string;
  excerpt:      string;
  body:         string;
  coverImage:   string;
  category:     BlogCategory;
  tags:         string[];
  authorUid:    string;
  authorName:   string;
  authorEmail:  string;
  authorPhoto?: string;
  status:       BlogStatus;
  aiApproved:   boolean;
  aiScore:      number;
  aiReason:     string;
  aiFeedback: {
    seo: number; aeo: number; geo: number;
    eeat: number; readability: number; overall: number;
  };
  views:        number;
  readTime:     number;
  publishedAt?: string;
  createdAt:    string;
  updatedAt:    string;
}

// ── REVIEW ───────────────────────────────────────────────────────────────────
export interface Review {
  id:            string;
  venueId:       string;
  bookingId:     string;
  reviewerUid:   string;
  reviewerName:  string;
  reviewerPhoto?: string;
  rating:        number;
  title:         string;
  body:          string;
  aiVerified:    boolean;
  createdAt:     string;
}

// ── HOST ─────────────────────────────────────────────────────────────────────
export interface Host {
  uid:           string;
  email:         string;
  displayName:   string;
  phone:         string;
  businessName?: string;
  city:          string;
  state:         string;
  upiId?:        string;
  status:        HostStatus;
  venueCount:    number;
  totalBookings: number;
  totalEarnings: number;
  rating:        number;
  joinedAt:      string;
}

// ── AI RESPONSES ─────────────────────────────────────────────────────────────
export interface BlogAIResult {
  approved:       boolean;
  reason:         string;
  improvedExcerpt: string;
  seoTitle:       string;
  seoKeywords:    string[];
  scores: {
    seo: number; aeo: number; geo: number;
    eeat: number; readability: number; overall: number;
  };
}

export interface VenueAIResult {
  approved:       boolean;
  reason:         string;
  aiDescription:  string;
  seoTitle:       string;
  seoDescription: string;
  seoKeywords:    string[];
  score:          number;
}

// ── SERVER ACTION RESULTS ─────────────────────────────────────────────────────
export interface ActionResult<T = void> {
  success: boolean;
  data?:   T;
  error?:  string;
}

// ── IN-APP NOTIFICATIONS ──────────────────────────────────────────────────────
export type NotificationType =
  | "booking_created"
  | "booking_confirmed"
  | "booking_cancelled"
  | "utr_submitted"
  | "venue_approved"
  | "venue_rejected"
  | "general";

export interface Notification {
  id:        string;
  uid:       string;
  type:      NotificationType;
  title:     string;
  body:      string;
  link?:     string;
  read:      boolean;
  createdAt: string;
}

// ── USER PREFERENCES ──────────────────────────────────────────────────────────
export interface UserPreferences {
  preferredCity:        string;
  preferredCategories:  string[];
  minPrice:             number;
  maxPrice:             number;
  emailNotifs:          boolean;
  smsNotifs:            boolean;
  phone:                string;
  updatedAt:            string;
}
// Add these to your types.ts or types/index.ts file

export interface RecentVenue {
  id: string;
  slug: string;
  propertyName: string;
  coverImage: string;
  category: string;
  city: string;
  price: number;
  viewedAt?: number;
}

export interface UserPreferences {
  preferredCity: string;
  preferredCategories: string[];
  minPrice: number;
  maxPrice: number;
  emailNotifs: boolean;
  smsNotifs: boolean;
  phone: string;
  updatedAt: string;
}
export type ConnectionState = "online" | "offline" | "reconnecting";
