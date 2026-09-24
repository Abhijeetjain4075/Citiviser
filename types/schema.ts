// DEPRECATED: stale Firebase-era shape (status:active, ownerId, utrNumber). Do not use. See types/index.ts + db/schema/* for truth.
// File: src/types/schema.ts

// 1. THE VENUE (Supports both Event Spaces & Stays)
export interface Venue {
  id: string; // Firebase Document ID
  slug: string; // e.g., "the-grand-resort-delhi-8f2a"
  status: "unclaimed" | "claimed_setup_pending" | "active" | "suspended";
  category: "event_space" | "stay"; 
  
  // Scraped Data
  title: string;
  city: string;
  scrapedPhoneFallback: string | null; // Hidden from frontend
  
  // 🌟 NEW: The AI "Potential Matrix" Fields
  spatialVibe?: string;
  capacityTier?: string;
  idealFor?: string[];

  // Host Uploaded Data
  images: string[]; // Cloudinary URLs
  upiId: string | null;
  cancellationPolicy: "flexible" | "moderate" | "strict" | null;
  
  // Pricing & Inclusions
  basePrice: number | null;
  inclusions: string[]; // e.g., ["AC", "Pool Access", "Basic Decor"]
  
  // Ownership
  ownerId: string | null; // Tied to Firebase Auth User ID
  verifiedBusinessNumber: string | null;
  
  createdAt: number; // Timestamp
  updatedAt: number; // Timestamp
}

// 2. THE DEMAND (Guest Leads & Questions)
export interface Lead {
  id: string;
  venueId: string;
  venueSlug: string;
  
  // Guest Details
  guestId: string; // Firebase Auth ID
  guestName: string;
  
  // Event Details
  eventDate: string; // ISO Date String
  guestCount: string; // e.g., "100-300"
  eventType: string; // e.g., "Wedding", "Pool Party", or custom
  specialRequest: string | null; // e.g., "Can we bring a DJ?"
  
  // Admin Tracking
  adminStatus: "new" | "pinged" | "closed" | "converted";
  createdAt: number;
}

// 3. THE TRANSACTION (The GMV Lock)
export interface Booking {
  id: string;
  venueId: string;
  guestId: string;
  hostId: string;
  
  // Financials
  totalValue: number;
  advancePaid: number; // The 20%
  utrNumber: string; // 12-digit UPI reference
  
  // Status Protocol
  status: "pending_host_verification" | "confirmed" | "cancelled" | "disputed";
  
  createdAt: number;
}

// 4. THE USER (Guest or Host)
export interface User {
  id: string; // Firebase Auth UID
  role: "guest" | "host" | "admin";
  name: string;
  email: string;
  savedVenues: string[]; // Array of Venue IDs
  createdAt: number;
}
