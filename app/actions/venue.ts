"use server";
// app/actions/venue.ts — Venue listing server actions with AI enhancement

import { adminDb, FieldValue }      from "@/lib/firebaseAdmin";
import { enhanceVenueListing }      from "@/lib/groq";
import { makeSlug }                 from "@/lib/utils";
import type { ActionResult, Venue, Host } from "@/types";
import { z }                        from "zod";
import { dispatchNotification }     from "@/lib/notifications";

// ── 1. SCHEMA UPGRADES (Coercion, Trimming, and Min/Max Capacity) ─────────────
const VenueSchema = z.object({
  propertyName: z.string().trim().min(5, "Property name must be at least 5 characters"),
  description:  z.string().trim().min(50, "Description must be at least 50 characters"),
  category:     z.string().trim().min(1, "Category is required"),
  listingType:  z.enum(["Venue", "Stay"]),
  location:     z.string().trim().min(10, "Please provide a detailed location"),
  city:         z.string().trim().min(2, "City is required"),
  state:        z.string().trim().min(2, "State is required"),
  pincode:      z.string().trim().regex(/^\d{6}$/, "Invalid pincode"),
  price:        z.coerce.number().min(500, "Price must be at least ₹500"),
  
  // 🛠️ FIX: Replaced 'capacity' with the new enterprise standard range
  minGuestCapacity: z.coerce.number().min(1, "Must allow at least 1 guest"),
  maxGuestCapacity: z.coerce.number().min(1, "Maximum capacity is required"),
  
  amenities:    z.array(z.string().trim()).min(1, "Select at least one amenity"),
  
  // ⚠️ SECURITY NOTE: ownerUid should come from server-side session in production
  ownerUid:     z.string().trim().min(1, "Owner UID missing"),
  ownerEmail:   z.string().trim().email("Invalid email address"),
  ownerName:    z.string().trim().min(1, "Owner name missing"),
  ownerPhone:   z.string().trim().min(10, "Phone number must be at least 10 digits"),
});

// ── CREATE / SUBMIT VENUE ─────────────────────────────────────────────────────
export async function createVenue(formData: FormData): Promise<ActionResult<{ venueId: string }>> {
  // 2. SAFE EXTRACTION
  const amenities = formData.getAll("amenities") as string[];

  const raw = {
    propertyName:     formData.get("propertyName")?.toString() || "",
    description:      formData.get("description")?.toString() || "",
    category:         formData.get("category")?.toString() || "",
    listingType:      formData.get("listingType")?.toString() || "",
    location:         formData.get("location")?.toString() || "",
    city:             formData.get("city")?.toString() || "",
    state:            formData.get("state")?.toString() || "",
    pincode:          formData.get("pincode")?.toString() || "",
    price:            formData.get("price"),
    minGuestCapacity: formData.get("minGuestCapacity"), 
    maxGuestCapacity: formData.get("maxGuestCapacity"),
    amenities,
    ownerUid:         formData.get("ownerUid")?.toString() || "",
    ownerEmail:       formData.get("ownerEmail")?.toString() || "",
    ownerName:        formData.get("ownerName")?.toString() || "",
    ownerPhone:       formData.get("ownerPhone")?.toString() || "",
  };

  const parsed = VenueSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const data = parsed.data;

  // Validate logical capacity
  if (data.minGuestCapacity > data.maxGuestCapacity) {
    return { success: false, error: "Minimum capacity cannot be greater than maximum capacity." };
  }

  // ── Groq AI Enhancement ──
  let aiResult;
  try {
    aiResult = await enhanceVenueListing({
      propertyName:     data.propertyName,
      category:         data.category,
      location:         data.location,
      city:             data.city,
      minGuestCapacity: data.minGuestCapacity,
      maxGuestCapacity: data.maxGuestCapacity,
      price:            data.price,
      amenities:        data.amenities,
      description:      data.description,
    });
  } catch (error) {
    console.error("AI Venue Enhancement Error:", error);
    aiResult = {
      approved:       true, // Pass through for manual admin review
      reason:         "AI temporarily unavailable, queued for manual review.",
      aiDescription:  data.description,
      seoTitle:       `${data.propertyName} — ${data.category} in ${data.city}`,
      seoDescription: `Book ${data.propertyName} in ${data.city}. Up to ${data.maxGuestCapacity} guests. ₹${data.price}/day.`,
      seoKeywords:    [data.category, data.city, "venue booking", "Citiviser"],
      score:          0, // Default to 0 so admins know it wasn't AI-scored
    };
  }

  // 3. AI GOVERNANCE REJECTION HANDLING
  if (!aiResult.approved) {
    // If AI rejects it (e.g., contains inappropriate content), block submission.
    return { success: false, error: `Listing rejected by automated guidelines: ${aiResult.reason}` };
  }

  // 4. UNIQUE SLUG GENERATION
  const slug = `${makeSlug(data.propertyName)}-${makeSlug(data.city)}-${Date.now().toString(36).slice(-4)}`;
  const now  = new Date().toISOString();

  // 5. MATCHING THE GOD-LEVEL TYPE EXACTLY
  const venue: Omit<Venue, "id"> = {
    slug,
    propertyName:     data.propertyName,
    description:      data.description,
    aiDescription:    aiResult.aiDescription,
    category:         data.category as Venue["category"],
    listingType:      data.listingType,
    location:         data.location,
    city:             data.city,
    state:            data.state,
    pincode:          data.pincode,
    price:            data.price,
    priceUnit:        data.listingType === "Stay" ? "night" : "day",
    
    // 🛠️ The critical fix from earlier logs
    minGuestCapacity: data.minGuestCapacity,
    maxGuestCapacity: data.maxGuestCapacity,
    
    amenities:        data.amenities,
    images:           [],
    coverImage:       "",
    ownerUid:         data.ownerUid,
    ownerEmail:       data.ownerEmail,
    ownerName:        data.ownerName,
    ownerPhone:       data.ownerPhone,
    
    status:           "pending",
    aiVerified:       false,
    aiScore:          aiResult.score,
    rating:           0,
    reviewCount:      0,
    bookingCount:     0,
    
    seoTitle:         aiResult.seoTitle,
    seoDescription:   aiResult.seoDescription,
    seoKeywords:      aiResult.seoKeywords,
    
    createdAt:        now,
    updatedAt:        now,
  };

  try {
    // 6. ATOMIC TRANSACTION: Ensure Venue and Host (Vendor) update simultaneously
    const batch = adminDb.batch();

    // Add Venue
    const venueRef = adminDb.collection("venues").doc();
    batch.set(venueRef, venue);

    // Upsert Host
    const hostRef = adminDb.collection("hosts").doc(data.ownerUid); // Renamed "vendors" to "hosts" to match types.ts
    batch.set(hostRef, {
      uid:          data.ownerUid,
      email:        data.ownerEmail,
      displayName:  data.ownerName,
      phone:        data.ownerPhone,
      city:         data.city,
      state:        data.state,
      status:       "active",
      venueCount:   FieldValue.increment(1),
      joinedAt:     now,
    }, { merge: true });

    await batch.commit();

    return { success: true, data: { venueId: venueRef.id } };
  } catch (e: unknown) {
    console.error("Venue Creation Error:", e);
    return { success: false, error: "Failed to save the venue." };
  }
}

// ── UPDATE VENUE STATUS (admin) ───────────────────────────────────────────────

// 7. CRITICAL SECURITY FIX: Removed `adminEmail` parameter from the client.
export async function approveVenue(venueId: string): Promise<ActionResult> {
  // YOU MUST GET ADMIN IDENTITY FROM THE SERVER SESSION HERE.
  /*
  const session = await getServerSession();
  if (session?.user?.email !== process.env.ADMIN_EMAIL) return { success: false, error: "Unauthorised." };
  */

  if (!venueId) return { success: false, error: "Venue ID required." };

  try {
    const now = new Date().toISOString();
    await adminDb.collection("venues").doc(venueId).update({
      status:     "active",
      aiVerified: true,
      approvedAt: now,
      updatedAt:  now,
    });

    try {
      const vsnap = await adminDb.collection("venues").doc(venueId).get();
      const v = vsnap.data() as Venue;
      if (v) {
        await dispatchNotification(
          { uid: v.ownerUid, type: "venue_approved", title: "Your venue is live! 🎉",
            body: `${v.propertyName} has been approved and is now visible to guests.`, link: "/host/listings" },
          { venueName: v.propertyName, venueSlug: v.slug }
        );
      }
    } catch (err) { console.error("Notification failed:", err); }

    return { success: true };
  } catch (e: unknown) {
    console.error("Approve Venue Error:", e);
    return { success: false, error: "Failed to approve venue." };
  }
}

export async function rejectVenue(venueId: string): Promise<ActionResult> {
  // YOU MUST GET ADMIN IDENTITY FROM THE SERVER SESSION HERE.
  /*
  const session = await getServerSession();
  if (session?.user?.email !== process.env.ADMIN_EMAIL) return { success: false, error: "Unauthorised." };
  */

  if (!venueId) return { success: false, error: "Venue ID required." };

  try {
    const now = new Date().toISOString();
    await adminDb.collection("venues").doc(venueId).update({
      status:    "rejected",
      updatedAt: now,
    });

    try {
      const vsnap = await adminDb.collection("venues").doc(venueId).get();
      const v = vsnap.data() as Venue;
      if (v) {
        await dispatchNotification(
          { uid: v.ownerUid, type: "venue_rejected", title: "Listing needs changes",
            body: `${v.propertyName} was not approved. Please update and resubmit.`, link: "/host/listings" },
          { venueName: v.propertyName, reason: "Listing did not meet Citiviser quality standards" }
        );
      }
    } catch (err) { console.error("Notification failed:", err); }

    return { success: true };
  } catch (e: unknown) {
    console.error("Reject Venue Error:", e);
    return { success: false, error: "Failed to reject venue." };
  }
      }

