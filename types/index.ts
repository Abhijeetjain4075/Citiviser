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
export type BookingStatus   = "slot_locked" | "utr_submitted" | "confirmed" | "completed" | "cancelled" | "refunded";
export type LeadStatus      = "new" | "pinged" | "quoted" | "pending_utr" | "accepted" | "rejected" | "expired" | "archived" | "cancelled" | "paid";
export type BlogStatus      = "draft" | "pending_review" | "pending" | "published" | "rejected";
export type BlogCategory    = "Venue Guide" | "Wedding Tips" | "Corporate Events" | "Travel & Stays" | "Host Guide" | "Platform Updates" | "City Spotlights";
export type HostStatus      = "active" | "pending" | "suspended";
export type UserRole        = "customer" | "host" | "admin";
export type ConnectionState = "online" | "offline" | "reconnecting";
export type CancellationPolicy = "Flexible" | "Moderate" | "Strict" | "Non-Refundable";
export type VenueRuleStatus = "Allowed" | "Not Allowed" | "With Permission" | "Paid Extra";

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

  // 💰 Transparent Pricing
  price:          number;           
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
  /** Administrator-recorded host-authority review; not a property-condition certificate. */
  verified?:          boolean;
  aiVerified?:        boolean;
  aiScore?:           number | string;
  rating?:            number; 
  reviewCount?:       number;
  bookingCount?:      number; 
  verifiedByAdminId?: string;       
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
  deletedAt?:     any;

  createdAt?:     any;
  updatedAt?:     any;
  approvedAt?:    any;
  metadata?:      Record<string, unknown>;
}

// ── NEW: LEAD / INQUIRY (The Asymmetric Value Funnel) ───────────────────────
export interface Lead {
  id:                 string;
  venueId:            string;
  venueName:          string;
  
  guestUid:           string; 
  guestName:          string;
  guestPhone:         string;
  guestEmail:         string;
  
  eventDate:          string;
  checkoutDate?:      string | null;
  timeSlot?:          string | null;
  guestCount:         number;
  eventType:          string;
  djRequired:         boolean;
  alcoholServed:      boolean;
  outsideCatering:    boolean;
  
  status:             LeadStatus;
  hostQuoteAmount?:   number;
  expiresAt?:         any; 
  
  // 🌟 ADDED: Negotiation Logs & Self-Healing Tracking
  hostNotes?:             string;  // Host can attach a custom message with their quote
  rejectionReason?:       string;  // Why did the host reject?
  alternativeVenuesSent?: boolean; // Flag to track if the auto-pivot fired

  isDeleted?:         boolean;

  createdAt:          any;
  updatedAt?:         any;
}

// ── NEW: DOUBLE-BLIND CHAT MESSAGE ──────────────────────────────────────────
export interface Message {
  id:                  string;
  leadId:              string; 
  senderId:            string;
  senderRole:          "host" | "guest" | "admin";
  content:             string;
  containsBlockedData: boolean; 
  createdAt:           any;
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

  joinedAt?:      any; 
}

// ── BOOKING (The Un-Bypassable Transaction Ledger) ───────────────────────────
export interface Booking {
  id:                 string;
  venueId:            string;
  venueSlug?:         string;
  venueName:          string;
  venueCity?:         string;
  venueImage?:        string;
  listingType?:       "Venue" | "Stay";
  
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
  checkoutDate?:      string;         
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
  utrSubmittedAt?:     any;
  utrVerified:         boolean;
  utrVerifiedAt?:      any;
  utrVerifiedByAdmin?: string; 
  payerVpa?:           string;          
  
  status:              BookingStatus;
  cancellationReason?: string;
  refundAmount?:       number;
  
  // 🌟 ADDED: Soft Deletes
  isDeleted?:      boolean;

  cancelledAt?:    any; 
  confirmedAt?:    any; 
  createdAt?:      any; 
  updatedAt?:      any; 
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
  tags:         readonly string[];
  
  authorUid:    string;
  authorName:   string;
  authorEmail:  string;
  authorPhoto?: string;
  authorBio?:   string;           
  status:       BlogStatus;
  
  aiApproved:   boolean;
  aiScore:      number;
  aiReason:     string;
  
  aiFeedback?: {
    seo:         number; 
    aeo:         number; 
    geo:         number;
    eeat:        number; 
    readability: number; 
    overall:     number;
  };
  
  views:        number;
  readTime:     number;           
  canonicalUrl?: string;          
  
  // 🌟 ADDED: Soft Deletes
  isDeleted?:   boolean;

  publishedAt?: any; 
  createdAt?:   any; 
  updatedAt?:   any; 
}

export interface Review {
  id:            string;
  venueId:       string;
  bookingId:     string;
  reviewerUid:   string;
  reviewerName:  string;
  reviewerPhoto?: string;
  rating:               number;      
  cleanlinessRating?:   number;
  accuracyRating?:      number;
  communicationRating?: number;
  locationRating?:      number;
  valueRating?:         number;
  title:         string;
  body:          string;
  images?:       readonly string[];        
  hostResponse?: string;          
  aiVerified?:   boolean;         
  createdAt?:    any; 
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
  body:      string;
  link?:     string;
  read:      boolean;
  createdAt?: any; 
}

export interface RecentVenue {
  id:           string;
  slug:         string;
  propertyName: string;
  coverImage:   string;
  category:     string;
  city:         string;
  price:        number;
  priceUnit?:    string;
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
  updatedAt?:          any; 
  }
  
