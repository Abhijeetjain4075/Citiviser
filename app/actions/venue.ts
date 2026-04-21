"use server";
// app/actions/venue.ts — Venue listing server actions with AI enhancement

import { adminDb, FieldValue }      from "@/lib/firebaseAdmin";
import { enhanceVenueListing }      from "@/lib/groq";
import { makeSlug }                 from "@/lib/utils";
import type { ActionResult, Venue, Host } from "@/types";
import { z }                        from "zod";
import { dispatchNotification }     from "@/lib/notifications";

// ── SCHEMA ────────────────────────────────────────────────────────────────────
// FIX: description min lowered 50→20, location min lowered 10→5
// FIX: minGuestCapacity now has a proper default so the form can omit it
const VenueSchema = z.object({
  propertyName: z.string().trim().min(5,  "Property name must be at least 5 characters"),
  description:  z.string().trim().min(20, "Please add a short description (20+ characters)"),
  category:     z.string().trim().min(1,  "Category is required"),
  listingType:  z.enum(["Venue", "Stay"]),
  location:     z.string().trim().min(5,  "Please enter a street address"),
  city:         z.string().trim().min(2,  "City is required"),
  state:        z.string().trim().min(2,  "State is required"),
  pincode:      z.string().trim().regex(/^\d{6}$/, "Invalid pincode — must be 6 digits"),
  price:        z.coerce.number().min(500, "Price must be at least ₹500"),
  // FIX: minGuestCapacity defaults to 1 so the host form doesn't need to send it
  minGuestCapacity: z.coerce.number().min(1).default(1),
  maxGuestCapacity: z.coerce.number().min(1, "Maximum capacity is required"),
  amenities:    z.array(z.string().trim()).min(1, "Select at least one amenity"),
  ownerUid:     z.string().trim().min(1,  "Owner UID missing"),
  ownerEmail:   z.string().trim().email("Invalid email address"),
  ownerName:    z.string().trim().min(1,  "Owner name missing"),
  ownerPhone:   z.string().trim().min(10, "Phone number must be at least 10 digits"),
});

// ── CREATE / SUBMIT VENUE ─────────────────────────────────────────────────────
export async function createVenue(
  formData: FormData
): Promise<ActionResult<{ venueId: string }>> {
  const amenities = formData.getAll("amenities") as string[];

  const raw = {
    propertyName:     formData.get("propertyName")?.toString()     || "",
    description:      formData.get("description")?.toString()      || "",
    category:         formData.get("category")?.toString()         || "",
    listingType:      formData.get("listingType")?.toString()      || "Venue",
    location:         formData.get("location")?.toString()         || "",
    city:             formData.get("city")?.toString()             || "",
    state:            formData.get("state")?.toString()            || "",
    pincode:          formData.get("pincode")?.toString()          || "",
    price:            formData.get("price"),
    // FIX: host form sends 'capacity' mapped to maxGuestCapacity; minGuestCapacity defaults to 1
    minGuestCapacity: formData.get("minGuestCapacity") ?? "1",
    maxGuestCapacity: formData.get("maxGuestCapacity") || formData.get("capacity"),
    amenities,
    ownerUid:         formData.get("ownerUid")?.toString()         || "",
    ownerEmail:       formData.get("ownerEmail")?.toString()       || "",
    ownerName:        formData.get("ownerName")?.toString()        || "",
    ownerPhone:       formData.get("ownerPhone")?.toString()       || "",
  };

  const parsed = VenueSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message };
  }

  const data    = parsed.data;
  const coverImage = formData.get("coverImage")?.toString() || "";

  try {
    // AI-enhance the listing description
    let aiDescription = "";
    try {
      // FIX: use the exact params that enhanceVenueListing expects
      const aiResult = await enhanceVenueListing({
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
      // VenueAIResult has aiDescription field
      aiDescription = aiResult.aiDescription ?? "";
    } catch (aiErr) {
      console.error("AI enhancement failed (non-fatal):", aiErr);
    }

    const slug  = makeSlug(`${data.propertyName}-${data.city}`);
    const now   = new Date().toISOString();
    const docRef = adminDb.collection("venues").doc();

    const venue: Omit<Venue, "id"> = {
      slug,
      propertyName:     data.propertyName,
      description:      data.description,
      aiDescription:    aiDescription || data.description,
      category:         data.category as Venue["category"],
      listingType:      data.listingType,
      location:         data.location,
      city:             data.city,
      state:            data.state,
      pincode:          data.pincode,
      price:            data.price,
      priceUnit:        "day",
      minGuestCapacity: data.minGuestCapacity,
      maxGuestCapacity: data.maxGuestCapacity,
      capacity:         data.maxGuestCapacity,  // backward compat
      amenities:        data.amenities,
      coverImage,
      images:           coverImage ? [coverImage] : [],
      ownerUid:         data.ownerUid,
      ownerEmail:       data.ownerEmail,
      ownerName:        data.ownerName,
      ownerPhone:       data.ownerPhone,
      status:           "pending",
      aiVerified:       false,
      rating:           0,
      reviewCount:      0,
      bookingCount:     0,
      createdAt:        now,
      updatedAt:        now,
    } as unknown as Omit<Venue, "id">;

    await docRef.set(venue);

    // Register host profile if first listing
    try {
      const hostRef  = adminDb.collection("hosts").doc(data.ownerUid);
      const hostSnap = await hostRef.get();
      if (!hostSnap.exists) {
        const host: Omit<Host, "id"> = {
          uid:         data.ownerUid,
          name:        data.ownerName,
          email:       data.ownerEmail,
          phone:       data.ownerPhone,
          status:      "pending",
          venueIds:    [docRef.id],
          createdAt:   now,
          updatedAt:   now,
        } as unknown as Omit<Host, "id">;
        await hostRef.set(host);
      } else {
        await hostRef.update({
          venueIds:  FieldValue.arrayUnion(docRef.id),
          updatedAt: now,
        });
      }
    } catch (hostErr) {
      console.error("Host profile update failed (non-fatal):", hostErr);
    }

    // Notify admin
    try {
      const adminEmail = process.env.ADMIN_EMAIL;
      if (adminEmail) {
        await dispatchNotification(
          {
            uid:   data.ownerUid,
            type:  "general" as const,
            title: "New venue submitted for review",
            body:  `${data.propertyName} in ${data.city} submitted by ${data.ownerName}.`,
            link:  "/admin",
          },
          {
            propertyName: data.propertyName,
            city:         data.city,
            ownerName:    data.ownerName,
            ownerEmail:   data.ownerEmail,
          }
        );
      }
    } catch (notifErr) {
      console.error("Admin notification failed (non-fatal):", notifErr);
    }

    return { success: true, data: { venueId: docRef.id } };
  } catch (e: unknown) {
    return {
      success: false,
      error: e instanceof Error ? e.message : "Venue submission failed.",
    };
  }
}
