// lib/revalidateVenue.ts — drop the cached copies of a listing after a write.
//
// /venues/[slug], /[city] and /announcements are now ISR (see their page
// files). ISR only stays correct if a write that changes what a page shows
// also drops that page. The callers here know a venue id, not the slug or the
// city slug, so this resolves them once and invalidates every surface that
// renders that row.
//
// A failure here must never make a committed write look failed: the caller has
// already committed, and the worst case is a page that stays stale for its
// revalidation window.

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db/client";
import { venues } from "@/db/schema";
import { slugifyCityRoute } from "@/lib/cityRouteAllowlist";

export async function revalidateVenueSurfaces(venueId: string): Promise<void> {
  try {
    const rows = await getDb()
      .select({ slug: venues.slug, city: venues.city })
      .from(venues)
      .where(eq(venues.id, venueId))
      .limit(1);
    const row = rows[0];

    if (typeof row?.slug === "string" && row.slug.length > 0) {
      revalidatePath(`/venues/${row.slug}`);
    }
    if (typeof row?.city === "string" && row.city.length > 0) {
      revalidatePath(`/${slugifyCityRoute(row.city)}`);
    }
    revalidatePath("/");
    revalidatePath("/venues");
    // Discovery surfaces cache the canonical predicate for 10 minutes. A
    // verify, publish, unpublish or price correction must not wait for the
    // window, or a suppressed listing stays in a feed/sitemap after removal.
    revalidatePath("/sitemap.xml");
    revalidatePath("/feed.xml");
    revalidatePath("/atom.xml");
  } catch (error) {
    console.error("[revalidateVenue] cache invalidation failed.", {
      venueId,
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
  }
}
