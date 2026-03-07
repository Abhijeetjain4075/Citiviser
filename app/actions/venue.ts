"use server";
// app/actions/venue.ts — Venue listing server actions with AI enhancement

import { adminDb, FieldValue }   from "@/lib/firebaseAdmin";
import { enhanceVenueListing }  from "@/lib/groq";
import { makeSlug }             from "@/lib/utils";
import type { ActionResult, Venue } from "@/types";
import { z }                    from "zod";
import { dispatchNotification } from "@/lib/notifications";

const VenueSchema = z.object({
  propertyName: z.string().min(5, "Property name must be at least 5 characters"),
  description:  z.string().min(50, "Description must be at least 50 characters"),
  category:     z.string().min(1),
  listingType:  z.enum(["Venue", "Stay"]),
  location:     z.string().min(10),
  city:         z.string().min(2),
  state:        z.string().min(2),
  pincode:      z.string().regex(/^\d{6}$/, "Invalid pincode"),
  price:        z.number().min(500, "Price must be at least ₹500"),
  capacity:     z.number().min(1),
  amenities:    z.array(z.string()),
  ownerUid:     z.string().min(1),
  ownerEmail:   z.string().email(),
  ownerName:    z.string().min(1),
  ownerPhone:   z.string().min(10),
});

// ── CREATE / SUBMIT VENUE ─────────────────────────────────────────────────────
export async function createVenue(formData: FormData): Promise<ActionResult<{ venueId: string }>> {
  const amenities = formData.getAll("amenities") as string[];

  const raw = {
    propertyName: formData.get("propertyName") as string,
    description:  formData.get("description")  as string,
    category:     formData.get("category")     as string,
    listingType:  formData.get("listingType")  as "Venue" | "Stay",
    location:     formData.get("location")     as string,
    city:         formData.get("city")         as string,
    state:        formData.get("state")        as string,
    pincode:      formData.get("pincode")      as string,
    price:        Number(formData.get("price")),
    capacity:     Number(formData.get("capacity")),
    amenities,
    ownerUid:     formData.get("ownerUid")     as string,
    ownerEmail:   formData.get("ownerEmail")   as string,
    ownerName:    formData.get("ownerName")    as string,
    ownerPhone:   formData.get("ownerPhone")   as string,
  };

  const parsed = VenueSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.errors[0].message };

  const data = parsed.data;

  // ── Groq AI enhancement ──
  let aiResult;
  try {
    aiResult = await enhanceVenueListing({
      propertyName: data.propertyName,
      category:     data.category,
      location:     data.location,
      city:         data.city,
      capacity:     data.capacity,
      price:        data.price,
      amenities:    data.amenities,
      description:  data.description,
    });
  } catch {
    aiResult = {
      approved:       true,
      reason:         "AI temporarily unavailable, queued for review.",
      aiDescription:  data.description,
      seoTitle:       `${data.propertyName} — ${data.category} in ${data.city}`,
      seoDescription: `Book ${data.propertyName} in ${data.city}. ${data.capacity} guests. ₹${data.price}/day.`,
      seoKeywords:    [data.category, data.city, "venue booking", "Citiviser"],
      score:          50,
    };
  }

  if (!aiResult.approved) {
    return { success: false, error: `Listing rejected by AI: ${aiResult.reason}` };
  }

  const slug = makeSlug(data.propertyName) + "-" + makeSlug(data.city);
  const now  = new Date().toISOString();

  const venue: Omit<Venue, "id"> = {
    slug,
    propertyName:  data.propertyName,
    description:   data.description,
    aiDescription: aiResult.aiDescription,
    category:      data.category as Venue["category"],
    listingType:   data.listingType,
    location:      data.location,
    city:          data.city,
    state:         data.state,
    pincode:       data.pincode,
    price:         data.price,
    priceUnit:     data.listingType === "Stay" ? "night" : "day",
    capacity:      data.capacity,
    amenities:     data.amenities,
    images:        [],
    coverImage:    "",
    ownerUid:      data.ownerUid,
    ownerEmail:    data.ownerEmail,
    ownerName:     data.ownerName,
    ownerPhone:    data.ownerPhone,
    status:        "pending",
    aiVerified:    false,
    aiScore:       aiResult.score,
    rating:        0,
    reviewCount:   0,
    bookingCount:  0,
    seoTitle:      aiResult.seoTitle,
    seoDescription: aiResult.seoDescription,
    seoKeywords:   aiResult.seoKeywords,
    createdAt:     now,
    updatedAt:     now,
  };

  try {
    const ref = await adminDb.collection("venues").add(venue);

    // Upsert host/vendor record
    await adminDb.collection("vendors").doc(data.ownerUid).set({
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

    return { success: true, data: { venueId: ref.id } };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Failed to save venue." };
  }
}

// ── UPDATE VENUE STATUS (admin) ───────────────────────────────────────────────
export async function approveVenue(venueId: string, adminEmail: string): Promise<ActionResult> {
  if (adminEmail !== process.env.ADMIN_EMAIL) return { success: false, error: "Unauthorised." };
  try {
    await adminDb.collection("venues").doc(venueId).update({
      status:     "active",
      aiVerified: true,
      approvedAt: new Date().toISOString(),
      updatedAt:  new Date().toISOString(),
    });

    // Notify owner venue is live
    try {
      const vsnap = await adminDb.collection("venues").doc(venueId).get();
      const v = vsnap.data()!;
      await dispatchNotification(
        { uid: v.ownerUid, type: "venue_approved", title: "Your venue is live! 🎉",
          body: `${v.propertyName} has been approved and is now visible to guests.`, link: "/host/listings" },
        { venueName: v.propertyName, venueSlug: v.slug }
      );
    } catch { /* non-critical */ }

    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Failed." };
  }
}

export async function rejectVenue(venueId: string, adminEmail: string): Promise<ActionResult> {
  if (adminEmail !== process.env.ADMIN_EMAIL) return { success: false, error: "Unauthorised." };
  try {
    await adminDb.collection("venues").doc(venueId).update({
      status:    "rejected",
      updatedAt: new Date().toISOString(),
    });

    // Notify owner venue was rejected
    try {
      const vsnap = await adminDb.collection("venues").doc(venueId).get();
      const v = vsnap.data()!;
      await dispatchNotification(
        { uid: v.ownerUid, type: "venue_rejected", title: "Listing needs changes",
          body: `${v.propertyName} was not approved. Please update and resubmit.`, link: "/host/listings" },
        { venueName: v.propertyName, reason: "Listing did not meet Citiviser quality standards" }
      );
    } catch { /* non-critical */ }

    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Failed." };
  }
}
