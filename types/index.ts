// types/index.ts — Citiviser Platform-Wide God-Level TypeScript Definitions

/**
 * CITIVISER | ENTERPRISE TYPESCRIPT DEFINITIONS (V5.1 - BACKEND SYNCED)
 * ─────────────────────────────────────────────────────────────────────────────
 * STRICT SEQUENCE ALIGNMENT:
 * Ensures data integrity across rankEngine, SEO, AEO, GEO, VEO, EEAT, 
 * Local SEO, VSO, ASO, MO, SSO, CRO, Programmatic SEO, CRO, GHO, TECHNICAL SEO.
 * FIX: Restored ownerUid as the required backend property for booking actions.
 * ─────────────────────────────────────────────────────────────────────────────
 */

// ── GLOBAL ENUMS & STATUSES ──────────────────────────────────────────────────
export type VenueCategory   = "Banquet Hall" | "Farmhouse" | "Resort" | "Conference Room" | "Marriage Garden" | "Homestay" | "Rooftop" | "Lawn" | "Hotel" | "Other";
export type VenueStatus     = "pending" | "active" | "rejected" | "inactive";
export type ListingType     = "Venue" | "Stay";
export type BookingStatus   = "slot_locked" | "pending_utr" | "utr_submitted" | "confirmed" | "completed" | "cancelled" | "refunded";
export type BlogStatus      = "draft" | "pending_review" | "pending" | "published" | "rejected";
export type BlogCategory    = "Venue Guide" | "Wedding Tips" | "Corporate Events" | "Travel & Stays" | "Host Guide" | "Platform Updates" | "City Spotlights";
export type HostStatus      = "active" | "pending" | "suspended";
export type UserRole        = "customer" | "host" | "admin";
export type ConnectionState = "online" | "offline" | "reconnecting";
export type CancellationPolicy = "Flexible" | "Moderate" | "Strict" | "Non-Refundable";
export type VenueRuleStatus = "Allowed" | "Not Allowed" | "With Permission" | "Paid Extra";

// ── VENUE (The Ultimate Engine for SEO, AEO & Operations) ────────────────────
export interface Venue {
  id:             string;
  slug?:          string; // Optional for newly created venues before cloud function runs          
  propertyName:   string;
  description:    string;
  aiDescription?: string;           
  category:       VenueCategory;
  listingType?:   ListingType;
  
  // 📍 Geo & Local SEO Data
  location?:      string;           
  city:           string;
  state?:         string;
  pincode?:       string;
  geoCoordinates?: {                
    latitude:  number;
    longitude: number;
  };
  landmark?:      string;           

  // 💰 Transparent Pricing Engine
  price:          number;           
  priceUnit?:     "day" | "night" | "event" | "hour";
  pricingBreakdown?: {              
    basePrice:       number;
    securityDeposit: number;
    cleaningFee?:    number;
    platformFee?:    number;
    gstPercentage?:  number;
  };
  cancellationPolicy?: CancellationPolicy;

  // 🏡 Property Details & Capacity 
  capacity?:        number; // Maintained for backward compatibility        
  minGuestCapacity?: number;         
  maxGuestCapacity?: number;         
  
  bedroomCount?:    number;
  bathroomCount?:   number;
  parkingCapacity?: number;
  propertySize?:    string;         
  
  amenities?:            readonly string[]; 
  accessibilityFeatures?: readonly string[]; 
  
  // 🚦 Strict Venue Rules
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

  // 👤 Host/Owner E-E-A-T Data
  ownerUid:       string;
  ownerEmail?:    string;
  ownerName?:     string;
  ownerPhone?:    string;

  // 🛡️ Governance & Trust
  status:             VenueStatus;
  aiVerified?:        boolean;
  aiScore?:           number | string;
  rating?:            number; 
  reviewCount?:       number;
  bookingCount?:      number;
  verifiedByAdminId?: string;       

  // 🤖 Dynamic Schema & SEO Data
  seoTitle?:       string;           
  seoDescription?: string;           
  seoKeywords?:    readonly string[];         
  faqs?: readonly {                          
    question: string;
    answer:   string;
  }[];

  // ⏱️ Timestamps (Any allows Firestore Timestamps or ISO Strings)
  createdAt?:     any;
  updatedAt?:     any;
  approvedAt?:    any;
  
  metadata?: Record<string, unknown>;
}

// ── HOST (Maximized for E-E-A-T & Trust) ─────────────────────────────────────
export interface Host {
  uid:             string;
  email:           string;
  displayName?:    string;
  phone?:          string;
  altPhone?:       string;
  businessName?:   string;
  city?:           string;
  state?:          string;
  languagesSpoken?: readonly string[];       
  
  isKycVerified?:  boolean;
  kycType?:        "Aadhaar" | "PAN" | "GST" | "Company Incorporation";
  kycDocumentUrl?: string;          
  hostBadge?:      "New" | "SuperHost" | "Premium Partner";
  responseRate?:   number;           
  responseTime?:   string;           
  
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
  joinedAt?:      any; 
}

// ── BOOKING (Maximized for UPI & Corporate Audits) ───────────────────────────
export interface Booking {
  id:                 string;
  venueId:            string;
  venueSlug?:         string;
  venueName:          string;
  venueCity?:         string;
  venueImage?:        string;
  
  // 👤 Host Identity (VSO & Backend Sync)
  ownerUid:           string; // REQUIRED: Matches app/actions/booking.ts
  ownerEmail:         string; // REQUIRED: Matches app/actions/booking.ts
  hostUid?:           string; // OPTIONAL alias
  hostEmail?:         string; // OPTIONAL alias
  hostName?:          string;
  hostPhone?:         string; // Solves the UI error
  
  // 👤 Guest Identity
  guestUid:           string;
  guestName:          string;
  guestEmail:         string;
  guestPhone:         string;
  guestIdDocumentUrl?: string;      
  
  // 📅 Logistics
  eventDate:          string; 
  checkoutDate?:      string;         
  timeSlot:           string; 
  guestCount:         number;
  eventType:          string;          
  specialRequests?:   string;
  eventPermits?:      readonly string[];        
  
  // 💰 Financials
  totalAmount:           number;
  advanceAmount:         number;
  balanceAmount:         number;
  platformFee?:          number;
  gstAmount?:            number;
  securityDepositAmount?: number;
  invoiceUrl?:           string;          
  
  utr?:            string;          
  utrVerified?:    boolean;
  payerVpa?:       string;          
  payeeVpa?:       string;          
  
  status:              BookingStatus;
  cancellationReason?: string;
  refundAmount?:       number;
  
  // ⏱️ Timestamps
  cancelledAt?:    any; 
  confirmedAt?:    any; 
  createdAt?:      any; 
  updatedAt?:      any; 
}

// ── BLOG (Maximized for Content SEO & Readability) ───────────────────────────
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
  
  publishedAt?: any; 
  createdAt?:   any; 
  updatedAt?:   any; 
}

// ── REVIEW (Granular Airbnb-Style Breakdown) ─────────────────────────────────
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

// ── AI RESPONSES & ACTIONS ───────────────────────────────────────────────────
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

// ── NOTIFICATIONS & PREFERENCES ──────────────────────────────────────────────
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

