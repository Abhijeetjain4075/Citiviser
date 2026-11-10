// scripts/seed.ts — Seed the database with sample data
//
// Run once after the first migration to populate:
//   - The bootstrap admin user
//   - A few sample venues
//   - A few published blogs
//
// Re-runnable: checks for existing rows before inserting.

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import {
  users, venues, blogs,
} from "../db/schema";
import { generateId } from "../lib/id";
import slugify from "slugify";

const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "admin@example.com";

async function run() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set.");
    process.exit(1);
  }

  const pg = postgres(url, { max: 1 });
  const db = drizzle(pg);

  console.log("→ Seeding...");

  // 1. Admin user (uses Firebase Auth UID format; the user must sign
  //    in once with Google to create the auth record, then run this
  //    script to mirror them into Postgres).
  const adminUid = process.env.ADMIN_FIREBASE_UID;
  if (adminUid) {
    const existing = await db.select().from(users).where(sql`${users.id} = ${adminUid}`).limit(1);
    if (existing.length === 0) {
      await db.insert(users).values({
        id: adminUid,
        email: ADMIN_EMAIL,
        name: "Citiviser Admin",
        role: "admin",
        isAdmin: true,
        isHost: true,
        emailVerified: true,
      });
      console.log("  ✓ admin user created");
    } else {
      console.log("  · admin user already exists");
    }
  } else {
    console.log("  ! ADMIN_FIREBASE_UID not set — skipping admin seed");
  }

  // 2. Sample venues
  const sampleVenues = [
    { propertyName: "Royal Banquet Hall", propertyType: "Banquet Hall" as const, city: "Mumbai",    price: 150000, maxGuestCapacity: 500 },
    { propertyName: "Sunset Lawn",        propertyType: "Lawn" as const,         city: "Bangalore", price:  90000, maxGuestCapacity: 300 },
    { propertyName: "Heritage Resort",    propertyType: "Resort" as const,       city: "Jaipur",    price: 200000, maxGuestCapacity: 250 },
  ];

  for (const v of sampleVenues) {
    const id = generateId("venue");
    const slug = `${slugify(v.propertyName, { lower: true, strict: true })}-${id.slice(-6)}`;
    const existing = await db.select().from(venues).where(sql`${venues.slug} = ${slug}`).limit(1);
    if (existing.length === 0) {
      await db.insert(venues).values({
        id,
        slug,
        propertyName: v.propertyName,
        propertyType: v.propertyType,
        city: v.city,
        country: "India",
        price: String(v.price),
        maxGuestCapacity: v.maxGuestCapacity,
        // Seed fixtures are never evidence of ownership or verification.
        // Keep them out of public discovery until a real host is onboarded.
        status: "pending",
        verified: false,
        featured: false,
      });
      console.log(`  ✓ venue created: ${v.propertyName}`);
    } else {
      console.log(`  · venue exists: ${v.propertyName}`);
    }
  }

  // 3. Sample blog draft. Seed content is never published as a factual
  // marketplace claim; a human editor must review before publication.
  const blogTitle = "Welcome to Citiviser";
  const blogSlug  = "welcome-to-citiviser";
  const existingBlog = await db.select().from(blogs).where(sql`${blogs.slug} = ${blogSlug}`).limit(1);
  if (existingBlog.length === 0) {
    await db.insert(blogs).values({
      id: generateId("blog"),
      slug: blogSlug,
      title: blogTitle,
      excerpt: "A draft introduction to Citiviser's event venue and stays discovery platform.",
      body: "Citiviser helps people discover event venues and stays. Listing details, prices, host responses, and availability must be confirmed directly with the host. This sample article is a development seed and is not a verified marketplace inventory statement.",
      category: "Platform Updates",
      status: "draft",
      authorName: "Citiviser Team",
    });
    console.log("  ✓ blog created");
  } else {
    console.log("  · blog exists");
  }

  console.log("✓ Seed complete.");
  await pg.end();
  process.exit(0);
}

run().catch((err) => {
  console.error("✗ Seed failed:", err);
  process.exit(1);
});
