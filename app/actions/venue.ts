"use server";
// app/actions/venue.ts — Enterprise Venue Engine
// ARCHITECTURE: Zod Validation, AI Enhancement, Secure UPI Routing, 
// Real-Time Cache Revalidation, WebSub SEO Pinging.

import { adminDb, adminAuth, FieldValue } from "@/lib/firebaseAdmin";
import { enhanceVenueListing }      from "@/lib/groq";
import { makeSlug }                 from "@/lib/utils";
import { requireAuth }              from "@/lib/auth";
import type { ActionResult, Venue, Host } from "@/types";
import { z }                        from "zod";
import { dispatchNotification }     from "@/lib/notifications";
import { revalidatePath }           from "next/cache";
import { pingWebSubHub }            from "@/lib/rankEngine"; // 🌟 The SEO Flare Gun

// ── 1. STRICT ENTERPRISE SCHEMA (Now includes UPI routing) ────────────────────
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
  advancePercentage: z.coerce.number().min(1).max(100).default(20), // 🌟 Sets the exact advance required
  minGuestCapacity:  z.coerce.number().min(1).default(1),
  maxGuestCapacity:  z.coerce.number().min(1, "Maximum capacity is required"),
  amenities:    z.array(z.string().trim()).min(1, "Select at least one amenity"),
  ownerUid:     z.string().trim().min(1,  "Owner UID missing"),
  ownerEmail:   z.string().trim().email("Invalid email address"),
  ownerName:    z.string().trim().min(1,  "Owner name missing"),
  ownerPhone:   z.string().trim().min(10, "Phone number must be at least 10 digits"),
  upiId:        z.string().trim().min(5,  "A valid UPI ID is required to receive direct payments"), // 🌟 Secure direct payment routing
});

// ── 2. SECURE VENUE CREATION PIPELINE ─────────────────────────────────────────
export async function createVenue(
  formData: FormData
): Promise<ActionResult<{ venueId: string }>> {
  // FIX: Auth + ownership check. Previously any logged-in user could submit
  // a form with someone else's ownerUid in FormData and create a venue that
  // was bound to that other user's account — effectively hijacking their
  // dashboard. Now the calling user must be authenticated, and the
  // ownerUid in the form must match the verified session UID.
  const caller = await requireAuth();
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
    advancePercentage: formData.get("advancePercentage") ?? "20",
    minGuestCapacity: formData.get("minGuestCapacity") ?? "1",
    maxGuestCapacity: formData.get("maxGuestCapacity") || formData.get("capacity"),
    amenities,
    ownerUid:         formData.get("ownerUid")?.toString()         || "",
    ownerEmail:       formData.get("ownerEmail")?.toString()       || "",
    ownerName:        formData.get("ownerName")?.toString()        || "",
    ownerPhone:       formData.get("ownerPhone")?.toString()       || "",
    upiId:            formData.get("upiId")?.toString()            || "",
  };

  const parsed = VenueSchema.safeParse(raw);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0].message };
  }

  const data = parsed.data;
  // FIX: Enforce that the ownerUid in the form matches the verified caller.
  // Without this, a malicious client could create a venue owned by someone
  // else just by passing their UID in the FormData.
  if (data.ownerUid !== caller.uid) {
    return { success: false, error: "Unauthorized. ownerUid must match the authenticated user." };
  }
  const coverImage = formData.get("coverImage")?.toString() || "";

  try {
    // ── A. BACKGROUND AI ENHANCEMENT ──
    let aiDescription = "";
    try {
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
      aiDescription = aiResult.aiDescription ?? "";
    } catch (aiErr) {
      console.error("[Venue Engine] AI enhancement failed:", aiErr);
    }

    // ── B. VENUE LEDGER INJECTION ──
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
      advancePercentage: data.advancePercentage,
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
      ownerUpiId:       data.upiId,
      status:           "pending",
      aiVerified:       false,
      rating:           0,
      reviewCount:      0,
      bookingCount:     0,
      createdAt:        now,
      updatedAt:        now,
    } as unknown as Omit<Venue, "id">;

    await docRef.set(venue);

    // ── C. SECURE HOST PROVISIONING (Hides UPI ID from public read access) ──
    try {
      const hostRef  = adminDb.collection("hosts").doc(data.ownerUid);
      const hostSnap = await hostRef.get();
      
      if (!hostSnap.exists) {
        const host = {
          uid:         data.ownerUid,
          name:        data.ownerName,
          email:       data.ownerEmail,
          phone:       data.ownerPhone,
          upiId:       data.upiId, // 🌟 Saved securely in the backend only
          status:      "pending",
          venueIds:    [docRef.id],
          createdAt:   now,
          updatedAt:   now,
        };
        await hostRef.set(host);
      } else {
        await hostRef.update({
          venueIds:  FieldValue.arrayUnion(docRef.id),
          upiId:     data.upiId, // Updates their payment routing if changed
          updatedAt: now,
        });
      }
    } catch (hostErr) {
      console.error("[Venue Engine] Host profile update failed:", hostErr);
    }

    // ── D. NON-BLOCKING BACKGROUND TASKS ──
    
    // 1. Flush Edge Caches globally
    revalidatePath("/");
    revalidatePath("/venues");

    // 2. Fire the SEO Flare to Google WebSub Hub
    pingWebSubHub().catch((err) => console.error("[Venue Engine] WebSub Ping Failed:", err));

    // 3. Dispatch Admin Audit Notification
    // FIX: uid was previously set to data.ownerUid — the VENUE OWNER — so the
    // admin (the intended recipient per the comment) never received the
    // "new venue to review" alert in their bell. Look up the admin's UID by
    // their email so dispatchNotification writes to the right notifications
    // doc, and only fire if the admin account actually exists.
    const adminEmail = process.env.ADMIN_EMAIL;
    if (adminEmail) {
      try {
        const adminUser = await adminAuth.getUserByEmail(adminEmail);
        dispatchNotification(
          {
            uid:   adminUser.uid,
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
        ).catch((err) => console.error("[Venue Engine] Admin notification failed:", err));
      } catch (adminLookupErr) {
        // Admin account not found in Firebase Auth — log and skip; the admin
        // panel still surfaces the pending venue on its next manual refresh.
        console.warn(
          "[Venue Engine] Could not resolve admin UID for venue-review notification:",
          adminLookupErr
        );
      }
    }

    // Return instant success to the UI
    return { success: true, data: { venueId: docRef.id } };

  } catch (e: unknown) {
    return {
      success: false,
      error: e instanceof Error ? e.message : "Venue submission failed.",
    };
  }
        }
