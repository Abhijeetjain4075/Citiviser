import {
  pgSchema,
  pgTable,
  text,
  timestamp,
  bigint,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "./users";
import { venues } from "./venues";

const citiviserPrivate = pgSchema("citiviser_private");

export const venueAuthorityUploads = citiviserPrivate.table(
  "venue_authority_uploads",
  {
    id: text("id").primaryKey(),
    venueId: text("venue_id").notNull().references(() => venues.id, { onDelete: "restrict" }),
    ownerUid: text("owner_uid").notNull().references(() => users.id, { onDelete: "restrict" }),
    method: text("method").notNull(),
    objectPath: text("object_path").notNull(),
    contentType: text("content_type").notNull(),
    expectedSize: bigint("expected_size", { mode: "number" }).notNull(),
    createdBy: text("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => ({
    objectPathUnique: uniqueIndex("venue_authority_uploads_object_path_idx").on(t.objectPath),
    expiryIdx: index("venue_authority_uploads_expiry_idx").on(t.status, t.expiresAt),
    completedTimestamp: check(
      "venue_authority_uploads_completed_timestamp_check",
      sql`(${t.status} = 'completed' AND ${t.completedAt} IS NOT NULL) OR (${t.status} <> 'completed' AND ${t.completedAt} IS NULL)`,
    ),
  }),
);

export const venueAuthorityEvidence = citiviserPrivate.table(
  "venue_authority_evidence",
  {
    id: text("id").primaryKey(),
    uploadId: text("upload_id").notNull().references(() => venueAuthorityUploads.id, { onDelete: "restrict" }),
    venueId: text("venue_id").notNull().references(() => venues.id, { onDelete: "restrict" }),
    ownerUid: text("owner_uid").notNull().references(() => users.id, { onDelete: "restrict" }),
    method: text("method").notNull(),
    objectPath: text("object_path").notNull(),
    contentType: text("content_type").notNull(),
    fileSize: bigint("file_size", { mode: "number" }).notNull(),
    sha256: text("sha256").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by").notNull().references(() => users.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("pending_review"),
    reviewedBy: text("reviewed_by").references(() => users.id, { onDelete: "restrict" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: text("revoked_by").references(() => users.id, { onDelete: "restrict" }),
    revocationReason: text("revocation_reason"),
  },
  (t) => ({
    statusCheck: check(
      "venue_authority_evidence_status_check",
      sql`${t.status} IN ('pending_review', 'approved', 'rejected', 'revoked')`,
    ),
    reviewStateCheck: check(
      "venue_authority_evidence_review_state_check",
      sql`(
        ${t.status} = 'pending_review'
        AND ${t.reviewedBy} IS NULL AND ${t.reviewedAt} IS NULL
        AND ${t.revokedAt} IS NULL AND ${t.revokedBy} IS NULL AND ${t.revocationReason} IS NULL
      ) OR (
        ${t.status} IN ('approved', 'rejected')
        AND ${t.reviewedBy} IS NOT NULL AND ${t.reviewedAt} IS NOT NULL
        AND ${t.revokedAt} IS NULL AND ${t.revokedBy} IS NULL AND ${t.revocationReason} IS NULL
      ) OR (
        ${t.status} = 'revoked'
        AND ${t.reviewedBy} IS NOT NULL AND ${t.reviewedAt} IS NOT NULL
        AND ${t.revokedAt} IS NOT NULL AND ${t.revokedBy} IS NOT NULL AND ${t.revocationReason} IS NOT NULL
      )`,
    ),
    uploadUnique: uniqueIndex("venue_authority_evidence_upload_idx").on(t.uploadId),
    objectPathUnique: uniqueIndex("venue_authority_evidence_object_path_idx").on(t.objectPath),
    oneActivePerVenue: uniqueIndex("venue_authority_evidence_one_active_idx")
      .on(t.venueId)
      .where(sql`${t.status} IN ('pending_review', 'approved')`),
    ownerIdx: index("venue_authority_evidence_owner_idx").on(t.ownerUid, t.createdBy, t.status),
    reviewerIdx: index("venue_authority_evidence_reviewed_by_idx")
      .on(t.reviewedBy, t.reviewedAt.desc())
      .where(sql`${t.reviewedBy} IS NOT NULL`),
  }),
);

export type VenueAuthorityUpload = typeof venueAuthorityUploads.$inferSelect;
export type NewVenueAuthorityUpload = typeof venueAuthorityUploads.$inferInsert;
export type VenueAuthorityEvidence = typeof venueAuthorityEvidence.$inferSelect;
export type NewVenueAuthorityEvidence = typeof venueAuthorityEvidence.$inferInsert;
