// db/repo/users.ts — Users data access
import { and, eq, isNull, type SQL } from "drizzle-orm";
import { getDb } from "../client";
import { users } from "../schema";

export async function getUserById(id: string) {
  const db = getDb();
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function getUserByEmail(email: string) {
  const db = getDb();
  const rows = await db
    .select()
    .from(users)
    .where(and(eq(users.email, email), isNull(users.deletedAt)))
    .limit(1);
  return rows[0] ?? null;
}

export async function upsertUser(p: {
  id:           string;
  email?:       string;
  phone?:       string;
  name?:        string;
  photo?:       string;
  role?:        "customer" | "host" | "admin";
  isAdmin?:     boolean;
  isHost?:      boolean;
  emailVerified?: boolean;
}) {
  const db = getDb();
  const existing = await getUserById(p.id);
  const now = new Date();

  if (!existing) {
    await db.insert(users).values({
      id:            p.id,
      email:         p.email ?? null,
      phone:         p.phone ?? null,
      name:          p.name ?? null,
      photo:         p.photo ?? null,
      role:          p.role ?? "customer",
      isAdmin:       p.isAdmin ?? false,
      isHost:        p.isHost ?? false,
      emailVerified: p.emailVerified ?? false,
      lastSeenAt:    now,
    });
    return getUserById(p.id);
  }

  const patch: Partial<typeof users.$inferInsert> = { updatedAt: now, lastSeenAt: now };
  if (p.email !== undefined)  patch.email  = p.email;
  if (p.phone !== undefined)  patch.phone  = p.phone;
  if (p.name  !== undefined)  patch.name   = p.name;
  if (p.photo !== undefined)  patch.photo  = p.photo;
  if (p.isAdmin !== undefined && p.isAdmin !== existing.isAdmin) patch.isAdmin = p.isAdmin;
  if (p.isHost  !== undefined && p.isHost  !== existing.isHost)  patch.isHost  = p.isHost;
  if (p.emailVerified !== undefined) patch.emailVerified = p.emailVerified;
  if (p.role !== undefined && p.role !== existing.role) patch.role = p.role;

  if (Object.keys(patch).length > 1) {
    await db.update(users).set(patch).where(eq(users.id, p.id));
  }
  return getUserById(p.id);
}

export async function setUserRole(id: string, role: "customer" | "host" | "admin", isAdmin: boolean) {
  const db = getDb();
  await db
    .update(users)
    .set({ role, isAdmin, isHost: role !== "customer" || isAdmin, updatedAt: new Date() })
    .where(eq(users.id, id));
}

export async function listUsers(filter: { role?: "customer" | "host" | "admin"; limit?: number } = {}) {
  const db = getDb();
  const conds: SQL[] = [isNull(users.deletedAt)];
  if (filter.role) conds.push(eq(users.role, filter.role));
  return db
    .select()
    .from(users)
    .where(and(...conds))
    .orderBy(users.createdAt)
    .limit(filter.limit ?? 100);
}
