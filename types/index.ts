// types/index.ts — Citiviser Platform-Wide TypeScript Definitions
// ARCHITECTURE: Zero-Bypass Edition + Unified Global Schema + AI Sync + Soft Deletes
// NOTE: Post-Supabase-migration there is no Firebase dependency anywhere —
// timestamps are ISO strings or Date objects (serialized over REST/RPC).

// ── GLOBAL ENUMS & STATUSES ──────────────────────────────────────────────────
export type VenueCategory   = "Banquet Hall" | "Farmhouse" | "Resort" | "Conference Room" | "Marriage Garden" | "Homestay" | "Rooftop" | "Lawn" | "Hotel" | "Other";
export type VenueStatus     = "draft" | "pending" | "published" | "rejected" | "inactive" | "deleted" | "unclaimed";
export type ListingType     = "Venue" | "Stay";
// FIX P2-4/P3-2: "pending_utr" added to LeadStatus — was referenced in the audit
// as already existing but was actually missing. It's the state between "quoted"
// (host sent a price) and "accepted" (host confirmed payment received) —
// entered when the guest submits their UTR and is awaiting host verification.
// "failed" removed from BookingStatus — no code path ever sets this state.
// FIX (TRD-flagged technical debt): "pending_utr" removed from BookingStatus.
// It was never set by any code path -- only "utr_submitted" represents this
// stage for bookings. It remains correct and in use as a LeadStatus value
// (a lead's state while its booking's UTR is being verified) -- the overlap
// in name between two different state machines was the actual problem,
// not the presence of the state itself.
// `refunded` is a legacy stored value. New code never writes it; read it as a
// cancelled booking with refund evidence (lib/paymentState.ts).
export type BookingStatus   = "slot_locked" | "utr_submitted" | "confirmed" | "completed" | "cancelled" | "refunded";
export type LeadStatus      = "new" | "pinged" | "quoted" | "pending_utr" | "accepted" | "rejected" | "expired" | "archived" | "cancelled" | "paid";
export type BlogStatus      = "draft" | "pending_review" | "pending" | "published" | "rejected";
export type BlogCategory    = "Venue Guide" | "Wedding Tips" | "Corporate Events" | "Travel & Stays" | "Host Guide" | "Platform Updates" | "City Spotlights";
export type HostStatus      = "active" | "pending" | "suspended";
export type UserRole        = "customer" | "host" | "admin";
export type ConnectionState = "online" | "offline" | "reconnecting";
export type CancellationPolicy = "Flexible" | "Moderate" | "Strict" | "Non-Refundable";
export type VenueRuleStatus = "Allowed" | "Not Allowed" | "With Permission" | "Paid Extra";

/**
 * Timestamp value as it actually arrives after the Postgres migration: a Date
 * from Drizzle on the server, an ISO string after RSC serialization / REST.
 * These fields were previously declared `any`, which let every consumer treat
 * `undefined` as a valid date and hid projection mistakes from the compiler.
 */
export type Timestamp = string | Date | null;

// 🌟 SYSTEM-LOCKED CONSTANTS (Compiler-Enforced Gatekeepers)
export type SystemAdvancePercentage = 20; 
export type SystemPlatformFee = 0;

// ── VENUE (Optimized for 1-Read Checkout & AI Context) ───────────────────────
export interface Venue {
  id:             string;
  slug?:          string;          
  propertyName:   string;
  description:    string;
  aiDescription?: string;           
  
  // 🌟 NEW: The AI "Potential Matrix" Fields
  spatialVibe?:   string;
  capacityTier?:  string;
  idealFor?:      readonly string[];

  category:       VenueCategory;
  listingType?:   ListingType;
  
  // 📍 Geo Data & Origin
  dataSource?:    "OSM_unverified" | "user_generated"; 
  location?:      string;           
  city:           string;
  state?:         string;
  pincode?:       string;
  geoCoordinates?: { latitude: number; longitude: number; };
  landmark?:      string;           

  // 💰 Transparent Pricing. null means unknown (quote-led listing); it is
  // never shown as ₹0 and never treated as a numeric rate.
  price:          number | null;
  priceUnit?:     "day" | "night" | "event" | "hour";
  pricingBreakdown?: {              
    basePrice:       number;
    securityDeposit: number;
    cleaningFee?:    number;
  };
  cancellationPolicy?: CancellationPolicy;

  // 🏡 Property Details & Strict Rules
  capacity?:        number; 
  minGuestCapacity?: number;         
  maxGuestCapacity?: number;         
  bedroomCount?:    number;
  bathroomCount?:   number;
  parkingCapacity?: number;
  propertySize?:    string;         
  amenities?:            readonly string[]; 
  accessibilityFeatures?: readonly string[]; 
  alcoholPolicy?:  VenueRuleStatus;
  djMusicPolicy?:  VenueRuleStatus;
  petPolicy?:      VenueRuleStatus;
  cateringPolicy?: "In-house Only" | "Outside Allowed" | "Both";
  decorPolicy?:    "In-house Only" | "Outside Allowed" | "Both";
  houseRules?:     readonly string[];         

  // 📸 Media
  images?:          readonly string[];
  coverImage?:      string;
  videoTourUrl?:    string;           
  virtualTour3DUrl?: string;        

  // 👤 Host Identity & KYC
  ownerUid?:      string;
  ownerEmail?:    string;
  ownerName?:     string;
  ownerPhone?:    string;
  hostUpiId?:     string;
  kycDocUrl?:     string;

  // 🛡️ Governance, SEO, & Analytics
  status:             VenueStatus;
  // Real columns on public.venues (db/schema/venues.ts).
  verified?:          boolean;
  featured?:          boolean;
  shortDesc?:         string | null;
  // Derived by aggregate queries only (review joins), never a venue column.
  rating?:            number;
  reviewCount?:       number;
  bookingCount?:      number;       
  seoTitle?:       string;           
  seoDescription?: string;           
  seoKeywords?:    readonly string[];         
  faqs?: readonly { question: string; answer: string; }[];

  // 🌟 ADDED: Enterprise Operational Tracking & Soft Deletes
  // FIX P3-3: was `any` — no type guarantee on a field used in business logic
  // (unclaimed venue re-ping cooldown). Stored as an ISO string (Postgres
  // timestamp serialized) after the Supabase migration.
  lastPingedAt?:  string | null;
  isDeleted?:     boolean;
  deletedAt?:     Timestamp;

  createdAt?:     Timestamp;
  updatedAt?:     Timestamp;
  approvedAt?:    Timestamp;
  metadata?:      Record<string, unknown>;
}

// ── NEW: LEAD / INQUIRY (The Asymmetric Value Funnel) ───────────────────────
export interface Lead {
  id:                 string;
  venueId:            string;
  // Not a leads column — populated by joined queries only. It used to be
  // declared as required, which hid the fact that un-joined reads are blank.
  venueName?:         string;
  
  // Anonymous inquiries are first-class: guestUid is NULL until a signed-in
  // visitor submits, or until a guest links the inquiry to their account.
  guestUid:           string | null;
  guestName:          string;
  guestPhone:         string;
  guestEmail:         string;
  
  eventDate:          string;
  /** Explicit product semantics. Legacy rows are events, never stays. */
  dateMode?:          "event" | "stay";
  stayCheckIn?:       string | null;
  stayCheckOut?:      string | null;
  stayNights?:        number | null;
  timeSlot?:          string | null;
  guestCount:         number;
  eventType:          string;
  /** Free-text note captured with the inquiry (real `leads.message` column). */
  message?:           string | null;
  djRequired:         boolean;
  alcoholServed:      boolean;
  outsideCatering:    boolean;
  
  status:             LeadStatus;
  hostQuoteAmount?:   number;
  /** What the quote amount buys. Never inferred from the amount. */
  quoteUnit?:         "night" | "stay" | "event" | "hour" | null;
  quoteNights?:       number | null;
  quoteNightlyRate?:  number | null;
  quoteFees?:         number | null;
  quoteTaxesIncluded?: boolean;
  quoteTaxesNote?:    string | null;
  expiresAt?:         Timestamp; 
  
  // 🌟 ADDED: Negotiation Logs & Self-Healing Tracking
  hostNotes?:             string;  // Host can attach a custom message with their quote
  rejectionReason?:       string;  // Why did the host reject?
  alternativeVenuesSent?: boolean; // Flag to track if the auto-pivot fired

  isDeleted?:         boolean;

  createdAt:          Timestamp;
  updatedAt?:         Timestamp;
}

// ── NEW: DOUBLE-BLIND CHAT MESSAGE ──────────────────────────────────────────
export interface Message {
  id:                  string;
  leadId:              string; 
  senderId:            string;
  senderRole:          "host" | "guest" | "admin";
  content:             string;
  containsBlockedData: boolean; 
  createdAt:           Timestamp;
}

// ── HOST (Strict Financial Compliance) ───────────────────────────────────────
export interface Host {
  uid:             string;
  email:           string;
  displayName?:    string;
  phone?:          string;
  businessName?:   string;
  city?:           string;
  state?:          string;
  languagesSpoken?: readonly string[];       
  
  isKycVerified?:  boolean;
  kycType?:        "Aadhaar" | "PAN" | "GST" | "Company Incorporation";
  kycDocumentUrl?: string;          
  hostBadge?:      "New" | "SuperHost" | "Premium Partner";
  
  upiId?:              string; 
  bankAccountDetails?: {
    accountName:   string;
    accountNumber: string;
    ifscCode:      string;
  };
  gstNumber?:           string;            
  taxComplianceStatus?: "Verified" | "Pending";

  status?:        HostStatus;
  venueCount?:    number;
  totalBookings?: number;
  totalEarnings?: number;
  rating?:        number;
  
  // 🌟 ADDED: Algorithm Ranking Metric
  responseTimeScore?: number;

  joinedAt?:      Timestamp; 
}

// ── BOOKING (The Un-Bypassable Transaction Ledger) ───────────────────────────
export interface Booking {
  id:                 string;
  venueId:            string;
  venueSlug?:         string;
  venueName:          string;
  venueCity?:         string;
  venueImage?:        string;
  
  // 🌟 ADDED: The Missing Ledger Link
  leadId?:            string; // Ties the final checkout permanently back to the negotiation Lead
  
  ownerUid:           string; 
  ownerEmail:         string; 
  hostName?:          string;
  hostPhone?:         string; 
  hostUpiId:          string; 
  
  guestUid:           string;
  guestName:          string;
  guestEmail:         string;
  guestPhone:         string;
  guestIdDocumentUrl?: string;      
  
  eventDate:          string; 
  checkoutDate?:      string | null;
  nights?:            number | null;
  nightlyRate?:       number | null;
  feesAmount?:        number | null;
  /** Snapshot of the host quote's tax statement (0022). */
  taxesIncluded?:     boolean;
  timeSlot:           string; 
  guestCount:         number;
  eventType:          string;          
  specialRequests?:   string;
  
  totalAmount:           number;
  advancePercentage:     SystemAdvancePercentage; 
  advanceAmount:         number;                  
  balanceAmount:         number;                  
  platformFee:           SystemPlatformFee;       
  
  utr?:                string;          
  utrSubmittedAt?:     Timestamp;
  utrVerified:         boolean;
  utrVerifiedAt?:      Timestamp;
  utrVerifiedByAdmin?: string; 
  payerVpa?:           string;          
  
  status:              BookingStatus;
  cancellationReason?: string;
  cancelledBy?:        "host" | "guest" | "admin" | "system" | null;
  /** Policy calculation of what the host owes. Not proof a refund was sent. */
  refundDueAmount?:    number | null;
  refundDueReason?:    string | null;
  /** The host's own report that they sent money back. Not verified by Citiviser. */
  refundReportedAmount?: number | null;
  refundReportedAt?:     Timestamp;
  refundReportedNote?:   string | null;
  /** DEPRECATED legacy column. New code never writes it. */
  refundAmount?:       number;
  /** DEPRECATED legacy column: when the old admin record was written. */
  refundedAt?:         Timestamp;
  
  // 🌟 ADDED: Soft Deletes
  isDeleted?:      boolean;

  cancelledAt?:    Timestamp; 
  confirmedAt?:    Timestamp; 
  createdAt?:      Timestamp; 
  updatedAt?:      Timestamp; 
}

// ── BLOG, REVIEWS & NOTIFICATIONS ────────────────────────────────────────────
export interface Blog {
  id:           string;
  slug:         string;
  title:        string;
  seoTitle:     string;
  excerpt:      string;
  body:         string;           
  coverImage:   string;
  category:     BlogCategory;
  // Column-accurate field names. These were `tags` / `views` / `readTime`
  // while the Drizzle schema is `seo_keywords` / `view_count` /
  // `read_time_min`, so every consumer silently read `undefined` (the same
  // class of defect that made notification bodies blank) and TypeScript could
  // not see it.
  seoKeywords:  readonly string[];
  seoDescription?: string | null;
  subtitle?:    string | null;

  authorUid:    string | null;
  authorName:   string | null;
  status:       BlogStatus;

  // AI provenance — the columns that actually exist on public.blogs.
  // These replaced `aiApproved`/`aiScore`/`aiReason`/`aiFeedback`, which had
  // no backing column, so the "AI Reviewed" badge could never render.
  aiGenerated:  boolean;
  aiPrompt?:    string | null;
  aiModel?:     string | null;
  verifiedBy?:  string | null;
  verifiedAt?:  Timestamp;

  viewCount:    number;
  readTimeMin:  number | null;
  deletedAt?:   Timestamp;

  // 🌟 ADDED: Soft Deletes
  isDeleted?:   boolean;

  publishedAt?: Timestamp; 
  createdAt?:   Timestamp; 
  updatedAt?:   Timestamp; 
}

export interface Review {
  id:            string;
  venueId:       string;
  // Nullable/derived: venue_reviews has no booking link and a review can be
  // authored by a deleted account, so these were wrongly required.
  bookingId?:    string;
  reviewerUid?:  string;
  reviewerName?: string;
  reviewerPhoto?: string;
  rating:               number;      
  cleanlinessRating?:   number;
  accuracyRating?:      number;
  communicationRating?: number;
  locationRating?:      number;
  valueRating?:         number;
  title?:        string;
  body:          string;
  images?:       readonly string[];        
  hostResponse?: string;          
  aiVerified?:   boolean;         
  createdAt?:    Timestamp; 
}

export interface BlogAIResult {
  approved:        boolean;
  reason:          string;
  improvedExcerpt: string;
  seoTitle:        string;
  seoKeywords:     readonly string[];
  scores?: {
    seo:         number; 
    aeo:         number; 
    geo:         number;
    eeat:        number; 
    readability: number; 
    overall:     number;
  };
}

export interface VenueAIResult {
  approved?:      boolean;
  reason?:        string;
  aiDescription?: string;
  seoTitle?:      string;
  seoDescription?: string;
  seoKeywords?:   readonly string[];
  score?:         number;
  error?:         string;
}

export interface ActionResult<T = void> {
  success: boolean;
  data?:   T;
  error?:  string;
}

export type NotificationType = "booking_created" | "booking_confirmed" | "booking_cancelled" | "utr_submitted" | "venue_approved" | "venue_rejected" | "kyc_approved" | "general";

export interface Notification {
  id:        string;
  uid:       string;
  type:      NotificationType;
  title:     string;
  // Field name matches the Drizzle column (db/schema/misc.ts: notifications.message)
  // and the payload shape of /api/notifications. Previously declared as `body`,
  // which silently rendered empty notification text in the UI.
  message:   string;
  link?:     string | null;
  read:      boolean;
  createdAt?: Timestamp; 
}

export interface RecentVenue {
  id:           string;
  slug:         string;
  propertyName: string;
  coverImage:   string;
  category:     string;
  city:         string;
  // null means unknown. A missing price is never shown as ₹0.
  price:        number | null;
  priceUnit?:   string | null;
  viewedAt?:    number; 
}

export interface UserPreferences {
  preferredCity:       string;
  preferredCategories: readonly string[];
  minPrice:            number;
  maxPrice:            number;
  emailNotifs:         boolean;
  smsNotifs:           boolean;
  whatsappNotifs?:     boolean;     
  phone:               string;
  updatedAt?:          Timestamp; 
  }
  
