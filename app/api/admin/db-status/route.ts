// app/api/admin/db-status/route.ts
//
// Verifies the migration result. Returns row counts for every table
// plus the number of public.users that have a supabase_uid (i.e. the
// user invite step has linked them). Use this to confirm the
// migration worked end-to-end.
//
// Trigger:  curl -H "x-cron-secret: $CRON_SECRET" \
//             https://<your-domain>/api/admin/db-status

import { NextRequest, NextResponse } from "next/server";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { count, eq, isNotNull, isNull, and, sql } from "drizzle-orm";
import {
  users, venues, venueReviews, leads, bookings, blogs,
  notifications, errorLogs, utrLedger, auditLog, rateLimits, pipelineSaves, pipelineRuns,
} from "@/db/schema";

export const runtime = "nodejs";

function checkAuth(req: NextRequest) {
  const expected = process.env.CRON_SECRET;
  if (!expected) return { ok: false, status: 500, error: "CRON_SECRET not configured" };
  const provided = req.headers.get("x-cron-secret") ?? req.nextUrl.searchParams.get("secret");
  if (provided !== expected) return { ok: false, status: 401, error: "Unauthorized" };
  return { ok: true };
}

const TABLES: Array<{ name: string; table: any; notDeleted: boolean }> = [
  { name: "users",          table: users,          notDeleted: true  },
  { name: "venues",         table: venues,         notDeleted: true  },
  { name: "venue_reviews",  table: venueReviews,   notDeleted: true  },
  { name: "leads",          table: leads,          notDeleted: true  },
  { name: "bookings",       table: bookings,       notDeleted: true  },
  { name: "blogs",          table: blogs,          notDeleted: true  },
  { name: "notifications",  table: notifications,  notDeleted: false },
  { name: "error_logs",     table: errorLogs,      notDeleted: false },
  { name: "utr_ledger",     table: utrLedger,      notDeleted: false },
  { name: "audit_log",      table: auditLog,       notDeleted: false },
  { name: "rate_limits",    table: rateLimits,     notDeleted: false },
  { name: "pipeline_saves", table: pipelineSaves,  notDeleted: false },
  { name: "pipeline_runs",  table: pipelineRuns,   notDeleted: false },
];

export async function GET(req: NextRequest) {
  const auth = checkAuth(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) throw new Error("DATABASE_URL is not set");
    const sql = postgres(dbUrl, { max: 1 });
    const db  = drizzle(sql);

    const counts: any = {};
    for (const t of TABLES) {
      try {
        const [{ value }] = await db
          .select({ value: count() })
          .from(t.table)
          .where(t.notDeleted && (t.table as any).deletedAt ? isNull((t.table as any).deletedAt) : undefined);
        counts[t.name] = Number(value);
      } catch (err: any) {
        counts[t.name] = { error: err.message ?? String(err) };
      }
    }

    // Auth linkage stats
    const [{ linked }] = await db
      .select({ linked: count() })
      .from(users)
      .where(isNotNull(users.supabaseUid));
    const [{ unlinked }] = await db
      .select({ unlinked: count() })
      .from(users)
      .where(and(isNull(users.supabaseUid), isNotNull(users.email)));
    const [{ totalUsers }] = await db.select({ totalUsers: count() }).from(users);
    const [{ adminCount }] = await db
      .select({ adminCount: count() })
      .from(users)
      .where(eq(users.isAdmin, true));

    // Sample user
    const sample = await db
      .select({
        id: users.id, email: users.email, role: users.role,
        supabaseUid: users.supabaseUid, firebaseUid: users.firebaseUid,
      })
      .from(users)
      .limit(3);

    return NextResponse.json({
      ok: true,
      checkedAt: new Date().toISOString(),
      tables: counts,
      authLinkage: {
        totalUsers: Number(totalUsers),
        linked:     Number(linked),
        unlinked:   Number(unlinked),
        admins:     Number(adminCount),
      },
      sampleUsers: sample,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message ?? String(err) }, { status: 500 });
  }
}
