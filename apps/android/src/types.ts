export type Venue = {
  id: string;
  slug: string | null;
  propertyName: string;
  propertyType: string;
  listingType?: string | null;
  city: string | null;
  state?: string | null;
  price: string | number | null;
  priceUnit?: string | null;
  minGuestCapacity?: number | null;
  maxGuestCapacity?: number | null;
  coverImage?: string | null;
  images?: string[] | null;
  amenities?: string[] | null;
  description?: string | null;
  shortDesc?: string | null;
  verified?: boolean | null;
  featured?: boolean | null;
  status?: string | null;
};

export type LeadStatus =
  | "new"
  | "pinged"
  | "quoted"
  | "pending_utr"
  | "accepted"
  | "rejected"
  | "expired"
  | "archived"
  | "cancelled"
  | "paid";

export type Lead = {
  id: string;
  venueId: string;
  venueName: string | null;
  venueCity?: string | null;
  venueImage?: string | null;
  eventDate: string;
  guestCount: number;
  eventType: string;
  timeSlot?: string | null;
  status: LeadStatus;
  hostQuote?: string | null;
  hostQuoteAmount?: string | number | null;
  expiresAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  message?: string | null;
};

export type BookingStatus =
  | "slot_locked"
  | "utr_submitted"
  | "confirmed"
  | "completed"
  | "cancelled"
  | "refunded";

export type Booking = {
  id: string;
  venueId: string;
  venueName: string;
  venueCity?: string | null;
  venueImage?: string | null;
  eventDate: string;
  checkoutDate?: string | null;
  timeSlot: string;
  guestCount: number;
  eventType: string;
  totalAmount: string | number;
  advancePercentage: number;
  advanceAmount: string | number;
  balanceAmount: string | number;
  platformFee: number;
  status: BookingStatus;
  utr?: string | null;
  utrSubmittedAt?: string | null;
  utrVerified?: boolean;
  utrRejectedReason?: string | null;
  guestName?: string;
  guestPhone?: string;
  hostName?: string | null;
  hostPhone?: string | null;
  hostUpiId?: string;
  createdAt?: string;
};

export type Notification = {
  id: string;
  type: string;
  title: string;
  message: string;
  link?: string | null;
  read: boolean;
  createdAt: string;
};

export type AccountProfile = {
  id: string;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  photo?: string | null;
  role?: string | null;
  isHost?: boolean;
  emailVerified?: boolean;
};
