// types/index.ts — Citiviser Platform-Wide God-Level TypeScript Definitions

// ── GLOBAL ENUMS & STATUSES ──────────────────────────────────────────────────
export type VenueCategory = "Banquet Hall" | "Farmhouse" | "Resort" | "Conference Room" | "Marriage Garden" | "Homestay" | "Rooftop" | "Lawn" | "Hotel" | "Other";
export type VenueStatus   = "pending" | "active" | "rejected" | "inactive";
export type ListingType   = "Venue" | "Stay";
export type BookingStatus = "slot_locked" | "pending_utr" | "utr_submitted" | "confirmed" | "completed" | "cancelled" | "refunded";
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
  slug:           string;           
  propertyName:   string;
  description:    string;
  aiDescription?: string;           
  category:       VenueCategory;
  listingType:    ListingType;
  
  // 📍 Geo & Local SEO Data
  location:       string;           
  city:           string;
  state:          string;
  pincode:        string;
  geoCoordinates?: {                
    latitude: number;
    longitude: number;
  };
  landmark?:      string;           

  // 💰 Transparent Pricing Engine
  price:          number;           
  priceUnit:      "day" | "night" | "event" | "hour";
  pricingBreakdown?: {              
    basePrice: number;
    securityDeposit: number;
    cleaningFee?: number;
    platformFee?: number;
    gstPercentage?: number;
  };
  cancellationPolicy?: CancellationPolicy;

  // 🏡 Property Details & Capacity 
  // 🛠️ FIX: Added `capacity` back to satisfy venue.ts while keeping min/max for future scale.
  capacity?:        number;         // Legacy single capacity 
  minGuestCapacity?: number;        // Advanced range tracking
  maxGuestCapacity?: number;        // Advanced range tracking
  
  bedroomCount?:    number;
  bathroomCount?:   number;
  parkingCapacity?: number;
  propertySize?:    string;         
  
  amenities:      string[];         
  accessibilityFeatures?: string[]; 
  
  // 🚦 Strict Venue Rules
  alcoholPolicy?:  VenueRuleStatus;
  djMusicPolicy?:  VenueRuleStatus;
  petPolicy?:      VenueRuleStatus;
  cateringPolicy?: "In-house Only" | "Outside Allowed" | "Both";
  decorPolicy?:    "In-house Only" | "Outside Allowed" | "Both";
  houseRules?:    string[];         

  // 📸 Media
  images:         string[];
  coverImage:     string;
  videoTourUrl?:  string;           
  virtualTour3DUrl?: string;        

  // 👤 Host/Owner E-E-A-T Data
  ownerUid:       string;
  ownerEmail:     string;
  ownerName?:     string;
  ownerPhone?:    string;

  // 🛡️ Governance & Trust
  status:         VenueStatus;
  aiVerified?:    boolean;
  aiScore?:       number;
  rating?:        number;
  reviewCount?:   number;
  bookingCount?:  number;
  verifiedByAdminId?: string;       

  // 🤖 Dynamic Schema & SEO Data
  seoTitle?:       string;           
  seoDescription?: string;           
  seoKeywords?:    string[];         
  faqs?: {                          
    question: string;
    answer: string;
  }[];

  createdAt?:     string;
  updatedAt?:     string;
  approvedAt?:    string;
  
  // 🛠️ Safety fallback for any random frontend fields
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
  city?:         string;
  state?:        string;
  languagesSpoken?: string[];       
  
  isKycVerified?: boolean;
  kycType?:      "Aadhaar" | "PAN" | "GST" | "Company Incorporation";
  kycDocumentUrl?: string;          
  hostBadge?:    "New" | "SuperHost" | "Premium Partner";
  responseRate?: number;            
  responseTime?: string;            
  
  upiId?:        string;
  bankAccountDetails?: {
    accountName: string;
    accountNumber: string;
    ifscCode: string;
  };
  gstNumber?:    string;            
  taxComplianceStatus?: "Verified" | "Pending";

  status:        HostStatus;
  venueCount?:   number;
  totalBookings?: number;
  totalEarnings?: number;
  rating?:       number;
  joinedAt?:     string;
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
  guestIdDocumentUrl?: string;      
  
  eventDate:       string;
  checkoutDate?:   string;          
  timeSlot:        string;
  guestCount:      number;
  eventType:       string;          
  specialRequests?: string;
  eventPermits?:   string[];        
  
  totalAmount:     number;
  advanceAmount:   number;
  balanceAmount:   number;
  platformFee:     number;
  gstAmount?:      number;
  securityDepositAmount?: number;
  invoiceUrl?:     string;          
  
  utr:             string;          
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
  
  rating:              number;      
  cleanlinessRating?:  number;
  accuracyRating?:     number;
  communicationRating?: number;
  locationRating?:     number;
  valueRating?:        number;

  title:         string;
  body:          string;
  images?:       string[];        
  hostResponse?: string;          
  aiVerified?:   boolean;         
  createdAt:     string;
}

// ── AI RESPONSES & ACTIONS ───────────────────────────────────────────────────
export interface BlogAIResult {
  approved:       boolean;
  reason:         string;
  improvedExcerpt: string;
  seoTitle:       string;
  seoKeywords:    string[];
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
  whatsappNotifs?:     boolean;     
  phone:               string;
  updatedAt:           string;
}

