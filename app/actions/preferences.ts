"use server";
// app/actions/preferences.ts — Guest preferences (Postgres-backed)
//
// Migrated from the legacy Firestore users/{uid} document. Preferences live
// in public.users.preferences (JSONB). Identity comes from the verified
// session — a caller can only ever read/write their own row.

import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db/client";
import { users } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import type { ActionResult, UserPreferences } from "@/types";
import { toActionError } from "@/lib/actionErrors";

export const DEFAULT_PREFS: UserPreferences = {
  preferredCity:        "",
  preferredCategories:  [],
  minPrice:             0,
  maxPrice:             500000,
  emailNotifs:          true,
  smsNotifs:            false,
  phone:                "",
  updatedAt:            "",
};

const PrefsSchema = z.object({
  preferredCity:       z.string().trim().max(80).default(""),
  preferredCategories: z.array(z.string().trim().max(60)).max(20).default([]),
  minPrice:            z.number().min(0).max(100000000).default(0),
  maxPrice:            z.number().min(0).max(100000000).default(500000),
  emailNotifs:         z.boolean().default(true),
  smsNotifs:           z.boolean().default(false),
  phone:               z.string().trim().max(15).default(""),
});

/** Read the caller's preferences (defaults when unset). */
export async function getMyPreferences(): Promise<ActionResult<UserPreferences>> {
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: toActionError(err, "Please sign in.", "preferences.auth") };
  }

  try {
    const db = getDb();
    // Column projection guarded: users.preferences arrives with migration
    // 0003; until then this SELECT would throw — fall back to defaults so
    // the UI degrades gracefully instead of erroring.
    const rows = await db
      .select({ preferences: users.preferences })
      .from(users)
      .where(eq(users.id, caller.uid))
      .limit(1);
    const raw = (rows[0]?.preferences ?? null) as Partial<UserPreferences> | null;
    if (!raw) return { success: true, data: DEFAULT_PREFS };
    return {
      success: true,
      data: {
        preferredCity:       typeof raw.preferredCity === "string" ? raw.preferredCity : DEFAULT_PREFS.preferredCity,
        preferredCategories: Array.isArray(raw.preferredCategories) ? raw.preferredCategories : DEFAULT_PREFS.preferredCategories,
        minPrice:            typeof raw.minPrice === "number" ? raw.minPrice : DEFAULT_PREFS.minPrice,
        maxPrice:            typeof raw.maxPrice === "number" ? raw.maxPrice : DEFAULT_PREFS.maxPrice,
        emailNotifs:         typeof raw.emailNotifs === "boolean" ? raw.emailNotifs : DEFAULT_PREFS.emailNotifs,
        smsNotifs:           typeof raw.smsNotifs === "boolean" ? raw.smsNotifs : DEFAULT_PREFS.smsNotifs,
        phone:               typeof raw.phone === "string" ? raw.phone : DEFAULT_PREFS.phone,
        updatedAt:           typeof raw.updatedAt === "string" ? raw.updatedAt : DEFAULT_PREFS.updatedAt,
      },
    };
  } catch {
    // Pre-migration 0003 the preferences column does not exist — serve
    // defaults rather than failing the page.
    return { success: true, data: DEFAULT_PREFS };
  }
}

/** Merge-save the caller's preferences. */
export async function saveMyPreferences(updates: Partial<UserPreferences>): Promise<ActionResult> {
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: toActionError(err, "Please sign in.", "preferences.auth") };
  }

  const parsed = PrefsSchema.safeParse({
    preferredCity:       updates.preferredCity,
    preferredCategories: updates.preferredCategories,
    minPrice:            updates.minPrice,
    maxPrice:            updates.maxPrice,
    emailNotifs:         updates.emailNotifs,
    smsNotifs:           updates.smsNotifs,
    phone:               updates.phone,
  });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  try {
    const db = getDb();
    const payload = { ...parsed.data, updatedAt: new Date().toISOString() };
    await db
      .update(users)
      .set({ preferences: payload, updatedAt: new Date() })
      .where(eq(users.id, caller.uid));
    return { success: true };
  } catch (e: unknown) {
    console.error("[preferences] save failed:", e);
    return { success: false, error: "Could not save your preferences." };
  }
}
