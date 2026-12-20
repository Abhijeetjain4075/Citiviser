// lib/supabase/identity.integration.test.ts — real PostgreSQL identity tests.
//
// These tests run only when BOTH guards are set:
//   IDENTITY_DB_TESTS=1
//   DATABASE_URL=postgres://...@127.0.0.1:<port>/<disposable-db>
//
// The URL host must be loopback. This suite inserts and deletes rows, so it
// refuses to run against any remote or production database. Apply migrations
// first (npm run db:migrate) so the 0019 unique indexes exist.
//
// Run:
//   IDENTITY_DB_TESTS=1 DATABASE_URL=postgres://postgres@127.0.0.1:55432/citiviser_identity \
//     npx vitest run lib/supabase/identity.integration.test.ts

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.DATABASE_URL ?? "";
const loopback = (() => {
  try {
    const host = new URL(databaseUrl).hostname;
    return host === "127.0.0.1" || host === "localhost" || host === "[::1]" || host === "::1";
  } catch {
    return false;
  }
})();
const enabled = process.env.IDENTITY_DB_TESTS === "1" && loopback;

const RUN = `idt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const createdIds: string[] = [];

type MirrorModule = typeof import("./mirror");
type Sql = ReturnType<typeof import("@/db/client").getSql>;

let mirror: MirrorModule;
let sql: Sql;

function uid(label: string): string {
  const id = `${RUN}-${label}`;
  createdIds.push(id);
  return id;
}

function claimsFor(id: string, overrides: Partial<import("./mirror").MirrorClaims> = {}) {
  return {
    uid: id,
    email: `${id}@example.test`,
    phone: null,
    name: "Identity Test",
    emailVerified: true,
    role: "customer" as const,
    isAdmin: false,
    isHost: false,
    ...overrides,
  };
}

async function insertProfile(row: {
  id: string;
  email?: string | null;
  supabaseUid?: string | null;
  emailVerified?: boolean;
  deletedAt?: Date | null;
}) {
  createdIds.push(row.id);
  await sql`
    INSERT INTO public.users (id, email, supabase_uid, role, is_admin, is_host, email_verified, deleted_at)
    VALUES (
      ${row.id},
      ${row.email ?? null},
      ${row.supabaseUid ?? null},
      'customer',
      false,
      false,
      ${row.emailVerified ?? false},
      ${row.deletedAt ? row.deletedAt.toISOString() : null}::timestamptz
    )
  `;
}

describe("identity mapping against PostgreSQL", () => {
  beforeAll(async () => {
    if (!enabled) return;
    process.env.DATABASE_URL = databaseUrl;
    mirror = await import("./mirror");
    const client = await import("@/db/client");
    sql = client.getSql();
  });

  afterAll(async () => {
    if (!enabled || !sql) return;
    if (createdIds.length > 0) {
      await sql`DELETE FROM public.users WHERE id = ANY(${createdIds})`;
    }
    await sql.end({ timeout: 5 });
  });

  it.skipIf(!enabled)("rejects a second profile that claims the same Supabase UID", async () => {
    const shared = uid("shared-uid");
    const first = uid("first");
    const second = uid("second");
    await insertProfile({ id: first, supabaseUid: shared });

    await expect(insertProfile({ id: second, supabaseUid: shared })).rejects.toMatchObject({
      code: "23505",
      constraint_name: "users_supabase_uid_unique_idx",
    });
  });

  it.skipIf(!enabled)("rejects whitespace and case variants of one email", async () => {
    const first = uid("email-a");
    const second = uid("email-b");
    await insertProfile({ id: first, email: "Person@Example.test" });

    await expect(
      insertProfile({ id: second, email: "  person@example.test " }),
    ).rejects.toMatchObject({
      code: "23505",
      constraint_name: "users_email_normalized_unique_idx",
    });
  });

  it.skipIf(!enabled)("concurrent first sign-ins for one UID create exactly one profile", async () => {
    const id = uid("concurrent-same");
    const results = await Promise.all(
      Array.from({ length: 8 }, () => mirror.ensureUserRow(claimsFor(id))),
    );
    expect(results).toHaveLength(8);

    const rows = await sql<{ id: string; supabase_uid: string | null; email_verified: boolean }[]>`
      SELECT id, supabase_uid, email_verified FROM public.users WHERE id = ${id}
    `;
    expect(rows).toHaveLength(1);
    expect(rows[0]?.supabase_uid).toBe(id);
    expect(rows[0]?.email_verified).toBe(true);
  });

  it.skipIf(!enabled)("concurrent sign-ins with one email never share the email", async () => {
    const a = uid("race-email-a");
    const b = uid("race-email-b");
    const sharedEmail = `${RUN}-shared@example.test`;

    await Promise.all([
      mirror.ensureUserRow(claimsFor(a, { email: sharedEmail })),
      mirror.ensureUserRow(claimsFor(b, { email: sharedEmail })),
    ]);

    const rows = await sql<{ id: string; email: string | null }[]>`
      SELECT id, email FROM public.users WHERE id IN (${a}, ${b}) ORDER BY id
    `;
    expect(rows).toHaveLength(2);
    const withEmail = rows.filter((row) => row.email !== null);
    expect(withEmail).toHaveLength(1);
    expect(withEmail[0]?.email).toBe(sharedEmail);
  });

  it.skipIf(!enabled)("fails closed when a legacy profile already claims the UID", async () => {
    const authUid = uid("legacy-claim-auth");
    const legacy = uid("legacy-claim-profile");
    await insertProfile({ id: legacy, supabaseUid: authUid });

    await expect(mirror.ensureUserRow(claimsFor(authUid))).rejects.toMatchObject({
      name: "IdentityMappingConflictError",
      reason: "ambiguous_uid",
    });

    const rows = await sql`SELECT id FROM public.users WHERE id = ${authUid}`;
    expect(rows).toHaveLength(0);
  });

  it.skipIf(!enabled)("fails closed when the canonical row stores another UID", async () => {
    const id = uid("canonical-mismatch");
    await insertProfile({ id, supabaseUid: uid("other-uid") });

    await expect(mirror.ensureUserRow(claimsFor(id))).rejects.toMatchObject({
      name: "IdentityMappingConflictError",
      reason: "canonical_mismatch",
    });

    const rows = await sql<{ supabase_uid: string | null }[]>`
      SELECT supabase_uid FROM public.users WHERE id = ${id}
    `;
    expect(rows[0]?.supabase_uid).not.toBe(id);
  });

  it.skipIf(!enabled)("does not resurrect a soft-deleted profile", async () => {
    const id = uid("deleted");
    const deletedAt = new Date("2026-01-01T00:00:00.000Z");
    await insertProfile({ id, supabaseUid: id, deletedAt });

    await expect(mirror.ensureUserRow(claimsFor(id))).rejects.toMatchObject({
      name: "AccountDeletedError",
    });

    const rows = await sql<{ deleted_at: Date | null; email_verified: boolean }[]>`
      SELECT deleted_at, email_verified FROM public.users WHERE id = ${id}
    `;
    expect(rows[0]?.deleted_at).not.toBeNull();
    expect(rows[0]?.email_verified).toBe(false);
  });

  it.skipIf(!enabled)("drops a stale verified flag and adopts a verified email change", async () => {
    const id = uid("stale");
    await insertProfile({
      id,
      supabaseUid: id,
      email: `${id}-old@example.test`,
      emailVerified: true,
    });

    await mirror.ensureUserRow(claimsFor(id, { emailVerified: false }));
    let rows = await sql<{ email: string | null; email_verified: boolean }[]>`
      SELECT email, email_verified FROM public.users WHERE id = ${id}
    `;
    expect(rows[0]?.email_verified).toBe(false);
    expect(rows[0]?.email).toBe(`${id}-old@example.test`);

    await mirror.ensureUserRow(claimsFor(id, { email: `${id}-new@example.test` }));
    rows = await sql<{ email: string | null; email_verified: boolean }[]>`
      SELECT email, email_verified FROM public.users WHERE id = ${id}
    `;
    expect(rows[0]?.email_verified).toBe(true);
    expect(rows[0]?.email).toBe(`${id}-new@example.test`);
  });

  it.skipIf(!enabled)("keeps a changed email detached when another profile owns it", async () => {
    const owner = uid("owner");
    const id = uid("collides");
    const sharedEmail = `${RUN}-owned@example.test`;
    await insertProfile({ id: owner, email: sharedEmail });
    await insertProfile({
      id,
      supabaseUid: id,
      email: `${id}-old@example.test`,
      emailVerified: true,
    });
    const warnSpy = (await import("vitest")).vi.spyOn(console, "warn").mockImplementation(() => {});

    await mirror.ensureUserRow(claimsFor(id, { email: sharedEmail }));

    const rows = await sql<{ email: string | null; email_verified: boolean }[]>`
      SELECT email, email_verified FROM public.users WHERE id = ${id}
    `;
    expect(rows[0]?.email).toBe(`${id}-old@example.test`);
    expect(rows[0]?.email_verified).toBe(false);
    warnSpy.mockRestore();
  });
});
