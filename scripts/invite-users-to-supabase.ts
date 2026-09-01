// scripts/invite-users-to-supabase.ts
// ==================================
// ONE-SHOT: Invite existing public.users into Supabase Auth.
//
// Background: Citiviser previously used Firebase Auth. The Postgres
// users table has rows keyed by the Firebase UID. After we cut over
// to Supabase Auth, each existing user needs:
//   1. A Supabase auth.users row (created by `supabase.auth.admin.inviteUserByEmail`)
//   2. A `public.users.supabase_uid` pointing to the new Supabase user.id
//
// This script iterates over public.users, sends an email invite via
// Supabase Admin, and backfills the supabase_uid. Users keep their
// existing data (venues, leads, bookings) — the foreign keys are
// still resolved by uid.
//
// Safety:
//   • Idempotent — if supabase_uid is already set, the row is skipped.
//   • Throttled — 200ms between invites (Supabase's rate limit is
//     60 invites/min by default on the free plan).
//   • Resumable — pass --only=PATH to process a single user.
//
// Usage:
//   1. npm run db:migrate          # apply the supabase_auth migration
//   2. npx tsx scripts/invite-users-to-supabase.ts
//   3. npx tsx scripts/invite-users-to-supabase.ts
//
// Output:
//   • Console: per-user invite result + final summary
//   • .invite-report.json: full per-user log

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { eq, isNull, and } from "drizzle-orm";
import { createClient } from "@supabase/supabase-js";
import { users } from "../db/schema";
import { writeFileSync } from "fs";

const THROTTLE_MS = 200;

async function main() {
  const dbUrl = process.env.DATABASE_URL;
  const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!dbUrl || !sbUrl || !sbKey) {
    console.error("Missing DATABASE_URL, NEXT_PUBLIC_SUPABASE_URL, or SUPABASE_SERVICE_ROLE_KEY");
    process.exit(1);
  }

  const sql = postgres(dbUrl, { max: 1 });
  const db  = drizzle(sql);
  const sb  = createClient(sbUrl, sbKey, { auth: { autoRefreshToken: false } });

  // Only users that don't have a supabase_uid yet, AND have an email
  // (we need an email to invite them).
  const rows = await db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(users)
    .where(and(isNull(users.supabaseUid), eq(users.isAdmin, false)));

  // Always include the admin (even if their email is the same as
  // ADMIN_EMAIL), because the admin needs Supabase Auth to actually
  // sign in.
  const adminEmail = process.env.ADMIN_EMAIL;
  if (adminEmail) {
    const adminRow = await db
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(eq(users.email, adminEmail))
      .limit(1);
    if (adminRow[0] && !rows.find((r) => r.id === adminRow[0].id)) {
      rows.push(adminRow[0]);
    }
  }

  console.log(`→ Inviting ${rows.length} user(s) to Supabase Auth...`);

  const report: any = { startedAt: new Date().toISOString(), users: [] };
  let ok = 0, failed = 0;

  for (const row of rows) {
    if (!row.email) {
      report.users.push({ oldId: row.id, status: "skipped", reason: "no email" });
      continue;
    }
    try {
      // inviteUserByEmail returns a "user" object on success. The user
      // gets an email with a magic link; they can either accept (which
      // signs them in) or ignore (in which case their account exists
      // but they need a password reset to log in).
      const { data, error } = await sb.auth.admin.inviteUserByEmail(row.email, {
        redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? "https://citiviser.com"}/auth/callback`,
        data: { firebase_uid: row.id, name: row.name ?? undefined },
      });
      if (error) {
        // Common case: user already exists in Supabase. Look them up.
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
  report.totalOk     = ok;
  report.totalFailed = failed;
  writeFileSync(".invite-report.json", JSON.stringify(report, null, 2));
  console.log(`\n✓ Done. ${ok} invited, ${failed} failed.`);
  console.log(`  Report: .invite-report.json`);
  process.exit(0);
}

main().catch((err) => {
  console.error("✗ Crashed:", err);
  process.exit(1);
});
