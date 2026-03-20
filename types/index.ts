// types/index.ts — Citiviser Platform-Wide God-Level TypeScript Definitions

// ── GLOBAL ENUMS & STATUSES ──────────────────────────────────────────────────
export type VenueCategory = "Banquet Hall" | "Farmhouse" | "Resort" | "Conference Room" | "Marriage Garden" | "Homestay" | "Rooftop" | "Lawn" | "Hotel" | "Other";
export type VenueStatus   = "pending" | "active" | "rejected" | "inactive";
export type ListingType   = "Venue" | "Stay";
export type BookingStatus = "slot_locked" | "pending_utr" | "utr_submitted" | "confirmed" | "completed" | "cancelled" | "refunded";

// 🛠️ CRITICAL FIX: Added "pending" so your AI queueing system in blog.ts compiles perfectly on Vercel.
export type BlogStatus    = "draft" | "pending_review" | "pending" | "published" | "rejected";

export type BlogCategory  = "Venue Guide" | "Wedding Tips" | "Corporate Events" | "Travel & Stays" | "Host Guide" | "Platform Updates" | "City Spotlights";
export type HostStatus    = "active" | "pending" | "suspended";
export type UserRole      = "customer" | "host" | "admin";
export type ConnectionState = "online" | "offline" | "reconnecting";
export type CancellationPolicy = "Flexible" | "Moderate" | "Strict" | "Non-Refundable";
export type VenueRuleStatus = "Allowed" | "Not Allowed" | "With Permission" | "Paid Extra";

// ── VENUE (The Ultimate Engine for SEO, AEO & Operations) ────────────────────
export interface Venue {
  id:             string;
  slug:           string;           // e.g., "royal-heritage-villa-jaipur"
  propertyName:   string;
  description:    string;
  aiDescription:  string;           // AI-generated summary optimized for search intent
  category:       VenueCategory;
  listingType:    ListingType;
  
  // 📍 Geo & Local SEO Data
  location:       string;           // Full address string
  city:           string;
  state:          string;
  pincode:        string;
  geoCoordinates?: {                // CRITICAL for Google Maps & LocalBusiness Schema
    latitude: number;
    longitude: number;
  };
  landmark?:      string;           // Useful for Indian context directions

  // 💰 Transparent Pricing Engine
  price:          number;           // Base display price
  priceUnit:      "day" | "night" | "event" | "hour";
  pricingBreakdown?: {              // Detailed financial transparency
    basePrice: number;
    securityDeposit: number;
    cleaningFee?: number;
    platformFee?: number;
    gstPercentage?: number;
  };
  cancellationPolicy: CancellationPolicy;

  // 🏡 Property Details & VEO (Voice Engine) Keywords
  minGuestCapacity: number;
  maxGuestCapacity: number;
  bedroomCount?:    number;
  bathroomCount?:   number;
  parkingCapacity?: number;
  propertySize?:    string;         // e.g., "5 Acres" or "10,000 sqft"
  
  amenities:      string[];         // e.g., ["Pool", "WiFi", "AC"]
  accessibilityFeatures?: string[]; // e.g., ["Wheelchair Ramp", "Elevator"]
  
  // 🚦 Strict Venue Rules (The Dealbreakers)
  alcoholPolicy:  VenueRuleStatus;
  djMusicPolicy:  VenueRuleStatus;
  petPolicy:      VenueRuleStatus;
  cateringPolicy: "In-house Only" | "Outside Allowed" | "Both";
  decorPolicy:    "In-house Only" | "Outside Allowed" | "Both";
  houseRules?:    string[];         // e.g., "No loud music after 10 PM"

  // 📸 Media & Virtual Reality
  images:         string[];
  coverImage:     string;
  videoTourUrl?:  string;           // YouTube/Vimeo link
  virtualTour3DUrl?: string;        // Matterport/3D view link

  // 👤 Host/Owner E-E-A-T Data
  ownerUid:       string;
  ownerEmail:     string;
  ownerName:      string;
  ownerPhone:     string;

  // 🛡️ Governance & Trust
  status:         VenueStatus;
  aiVerified:     boolean;
  aiScore:        number;
  rating:         number;
  reviewCount:    number;
  bookingCount:   number;
  verifiedByAdminId?: string;       // Which employee verified this?

  // 🤖 Dynamic Schema & SEO Data
  seoTitle:       string;           
  seoDescription: string;           
  seoKeywords:    string[];         
  faqs?: {                          // Powers the FAQPage Schema
    question: string;
    answer: string;
  }[];

  createdAt:      string;
  updatedAt:      string;
  approvedAt?:    string;
  
  // 🛠️ BEST PRACTICE: Avoid `[key: string]: any;` in strictly typed enterprise apps.
  // It defeats the purpose of TypeScript. If you need dynamic metadata, use a specific Record.
  metadata?: Record<string, unknown>;
}

// ── HOST (Maximized for E-E-A-T & Trust) ─────────────────────────────────────
export interface Host {
  uid:           string;
  email:         string;
  displayName:   string;
  phone:         string;
  altPhone?:     string;
  businessName?: string;
  city:          string;
  state:         string;
  languagesSpoken?: string[];       // e.g., ["English", "Hindi", "Marwari"] - Great for VEO
  
  // 🛡️ KYC & Trust Signals (E-E-A-T)
  isKycVerified: boolean;
  kycType?:      "Aadhaar" | "PAN" | "GST" | "Company Incorporation";
  kycDocumentUrl?: string;          // Internal only
  hostBadge?:    "New" | "SuperHost" | "Premium Partner";
  responseRate?: number;            // e.g., 98 (%)
  responseTime?: string;            // e.g., "within an hour"
  
  // 💸 Payments & Tax
  upiId?:        string;
  bankAccountDetails?: {
    accountName: string;
    accountNumber: string;
    ifscCode: string;
  };
  gstNumber?:    string;            
  taxComplianceStatus?: "Verified" | "Pending";

  status:        HostStatus;
  venueCount:    number;
  totalBookings: number;
  totalEarnings: number;
  rating:        number;
  joinedAt:      string;
}

// ── BOOKING (Maximized for UPI & Corporate Audits) ───────────────────────────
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
  guestIdDocumentUrl?: string;      // Internal KYC for the guest
  
  eventDate:       string;
  checkoutDate?:   string;          // For multi-day stays
  timeSlot:        string;
  guestCount:      number;
  eventType:       string;          // e.g., "Wedding", "Corporate Retreat"
  specialRequests?: string;
  eventPermits?:   string[];        // e.g., URLs for liquor licenses uploaded by guest
  
  // 💰 Financials
  totalAmount:     number;
  advanceAmount:   number;
  balanceAmount:   number;
  platformFee:     number;
  gstAmount?:      number;
  securityDepositAmount?: number;
  invoiceUrl?:     string;          // Auto-generated PDF link
  
  // 🏦 UPI & Verification
  utr:             string;          // Transaction ID
  utrVerified:     boolean;
  payerVpa?:       string;          
  payeeVpa?:       string;          
  
  status:          BookingStatus;
  cancellationReason?: string;
  refundAmount?:   number;
  cancelledAt?:    string;
  createdAt:       string;
  updatedAt:       string;
  confirmedAt?:    string;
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
  tags:         string[];
  
  authorUid:    string;
  authorName:   string;
  authorEmail:  string;
  authorPhoto?: string;
  authorBio?:   string;           
  
  status:       BlogStatus;
  
  aiApproved:   boolean;
  aiScore:      number;
  aiReason:     string;
  // 🛠️ BEST PRACTICE: Make aiFeedback optional (?) because if a blog fails AI generation, this might not exist.
  aiFeedback?: {
    seo: number; aeo: number; geo: number;
    eeat: number; readability: number; overall: number;
  };
  
  views:        number;
  readTime:     number;           
  canonicalUrl?: string;          
  
  publishedAt?: string;
  createdAt:    string;
  updatedAt:    string;
}

// ── REVIEW (Granular Airbnb-Style Breakdown) ─────────────────────────────────
export interface Review {
  id:            string;
  venueId:       string;
  bookingId:     string;
  reviewerUid:   string;
  reviewerName:  string;
  reviewerPhoto?: string;
  
  // Granular Ratings
  rating:              number;      // Overall Average
  cleanlinessRating?:  number;
  accuracyRating?:     number;
  communicationRating?: number;
  locationRating?:     number;
  valueRating?:        number;

  title:         string;
  body:          string;
  images?:       string[];        
  hostResponse?: string;          
  aiVerified:    boolean;         
  createdAt:     string;
}

// ── AI RESPONSES & ACTIONS ───────────────────────────────────────────────────
export interface BlogAIResult {
  approved:       boolean;
  reason:         string;
  improvedExcerpt: string;
  seoTitle:       string;
  seoKeywords:    string[];
  // 🛠️ BEST PRACTICE: Make scores optional. If the AI API crashes, it won't return scores.
  scores?: {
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
  createdAt: string;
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
  preferredCategories: string[];
  minPrice:            number;
  maxPrice:            number;
  emailNotifs:         boolean;
  smsNotifs:           boolean;
  whatsappNotifs?:     boolean;     // Added for Indian market standard
  phone:               string;
  updatedAt:           string;
}

