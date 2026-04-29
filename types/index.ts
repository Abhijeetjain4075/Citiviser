// types/index.ts — Citiviser Platform-Wide God-Level TypeScript Definitions
// ARCHITECTURE: Zero-Bypass Edition + Unified Global Schema + AI Sync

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
  category:       VenueCategory;
  listingType?:   ListingType;
  
  // 📍 Geo Data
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
  capacity?:        number; // Maintained for backward compatibility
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

  // 👤 Host Identity & 🌟 DENORMALIZED UPI (Prevents backend double-queries)
  ownerUid:       string;
  ownerEmail?:    string;
  ownerName?:     string;
  ownerPhone?:    string;
  ownerUpiId:     string; // REQUIRED: Keeps checkout instant and secure

  // 🛡️ Governance, SEO, & Analytics
  status:             VenueStatus;
  aiVerified?:        boolean;
  aiScore?:           number | string;
  rating?:            number; 
  reviewCount?:       number;
  bookingCount?:      number; // Restored to track transactions natively
  verifiedByAdminId?: string;       
  seoTitle?:       string;           
  seoDescription?: string;           
  seoKeywords?:    readonly string[];         
  faqs?: readonly { question: string; answer: string; }[];

  createdAt?:     any;
  updatedAt?:     any;
  approvedAt?:    any;
  metadata?:      Record<string, unknown>;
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
  
  // 🌟 STRICT ROUTING: Active hosts MUST provide a valid UPI ID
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

// ── BOOKING (The Un-Bypassable Transaction Ledger) ───────────────────────────
export interface Booking {
  id:                 string;
  venueId:            string;
  venueSlug?:         string;
  venueName:          string;
  venueCity?:         string;
  venueImage?:        string;
  
  // 👤 Host Identity
  ownerUid:           string; 
  ownerEmail:         string; 
  hostName?:          string;
  hostPhone?:         string; 
  hostUpiId:          string; // 🌟 LOCKED: The exact ID money was sent to
  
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
  
  // 💰 THE NON-BYPASSABLE FINANCIALS
  totalAmount:           number;
  advancePercentage:     SystemAdvancePercentage; // 🔒 LOCKED TO 20
  advanceAmount:         number;                  // 🔒 MUST EQUAL totalAmount * 0.20
  balanceAmount:         number;                  // 🔒 MUST EQUAL totalAmount * 0.80
  platformFee:           SystemPlatformFee;       // 🔒 LOCKED TO 0
  
  // 🧾 Transaction Verification (UPI UTR Tracking)
  utr?:                string;          
  utrSubmittedAt?:     any;
  utrVerified:         boolean;
  utrVerifiedAt?:      any;
  utrVerifiedByAdmin?: string; 
  payerVpa?:           string;          
  
  status:              BookingStatus;
  cancellationReason?: string;
  refundAmount?:       number;
  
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

// 🌟 THE FIX: RESTORED AI ENGINE INTERFACES REQUIRED BY GROQ.TS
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
