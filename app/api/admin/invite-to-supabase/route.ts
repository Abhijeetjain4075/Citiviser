// app/api/admin/invite-to-supabase/route.ts
//
// Remote-triggered user-invite to Supabase Auth. Runs on Vercel
// where SUPABASE_SERVICE_ROLE_KEY is set. Returns a JSON report.

import { NextRequest, NextResponse } from "next/server";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { and, eq, isNull } from "drizzle-orm";
import { createClient } from "@supabase/supabase-js";
import { users } from "@/db/schema";

export const runtime     = "nodejs";
export const maxDuration = 300;

function checkAuth(req: NextRequest) {
  const expected = process.env.CRON_SECRET;
  if (!expected) return { ok: false, status: 500, error: "CRON_SECRET not configured" };
  const provided = req.headers.get("x-cron-secret") ?? req.nextUrl.searchParams.get("secret");
  if (provided !== expected) return { ok: false, status: 401, error: "Unauthorized" };
  return { ok: true };
}

const THROTTLE_MS = 250;

export async function GET(req: NextRequest) {
  const auth = checkAuth(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const onlyEmail = req.nextUrl.searchParams.get("email");
  const t0 = Date.now();
  const report: any = { startedAt: new Date().toISOString(), users: [] };
  let ok = 0, failed = 0;

  try {
    const dbUrl = process.env.DATABASE_URL!;
    const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    if (!dbUrl || !sbUrl || !sbKey) throw new Error("Missing DATABASE_URL / NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");

    const sql = postgres(dbUrl, { max: 1 });
    const db  = drizzle(sql);
    const sb  = createClient(sbUrl, sbKey, { auth: { autoRefreshToken: false } });

    const where = onlyEmail
      ? and(eq(users.email, onlyEmail), isNull(users.supabaseUid))
      : isNull(users.supabaseUid);
    const rows = await db
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(where);

    // Always include the admin email
    const adminEmail = process.env.ADMIN_EMAIL;
    if (adminEmail && (!onlyEmail || adminEmail === onlyEmail)) {
      const adminRow = await db
        .select({ id: users.id, email: users.email, name: users.name })
        .from(users)
        .where(eq(users.email, adminEmail))
        .limit(1);
      if (adminRow[0] && !rows.find((r) => r.id === adminRow[0].id)) rows.push(adminRow[0]);
    }

    report.totalUsers = rows.length;

    for (const row of rows) {
      if (!row.email) {
        report.users.push({ oldId: row.id, status: "skipped", reason: "no email" });
        failed++;
        continue;
      }
      try {
        const { data, error } = await sb.auth.admin.inviteUserByEmail(row.email, {
          redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? "https://citiviser.com"}/auth/callback`,
          data: { firebase_uid: row.id, name: row.name ?? undefined },
        });
        if (error) {
          if (/already.*registered/i.test(error.message)) {
            const { data: listData } = await sb.auth.admin.listUsers({ perPage: 1000 });
            const existing = listData.users.find((u) => u.email?.toLowerCase() === row.email!.toLowerCase());
            if (existing) {
              await db.update(users).set({ supabaseUid: existing.id }).where(eq(users.id, row.id));
              report.users.push({ oldId: row.id, email: row.email, supabaseUid: existing.id, status: "linked" });
              ok++;
              continue;
            }
          }
          report.users.push({ oldId: row.id, email: row.email, status: "error", error: error.message });
          failed++;
        } else if (data.user) {
          await db.update(users).set({ supabaseUid: data.user.id }).where(eq(users.id, row.id));
          report.users.push({ oldId: row.id, email: row.email, supabaseUid: data.user.id, status: "invited" });
          ok++;
        }
      } catch (err: any) {
        report.users.push({ oldId: row.id, email: row.email, status: "error", error: err.message ?? String(err) });
        failed++;
      }
      await new Promise((r) => setTimeout(r, THROTTLE_MS));
    }

    report.finishedAt  = new Date().toISOString();
    report.durationMs  = Date.now() - t0;
    report.totalOk     = ok;
    report.totalFailed = failed;
    return NextResponse.json(report, { status: 200 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message ?? String(err), durationMs: Date.now() - t0 }, { status: 500 });
  }
}

export async function POST(req: NextRequest) { return GET(req); }
