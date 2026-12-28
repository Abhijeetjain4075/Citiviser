// db/schema/misc.ts — Blogs + notifications + error logs + ops tables

import {
  pgTable,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  index,
  uniqueIndex,
  pgEnum,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "./users";
import { venues } from "./venues";
import { bookings, leads } from "./leads";

export const blogStatusEnum = pgEnum("blog_status", [
  "draft", "pending_review", "pending", "published", "rejected",
]);

export const blogCategoryEnum = pgEnum("blog_category", [
  "Venue Guide", "Wedding Tips", "Corporate Events", "Travel & Stays",
  "Host Guide", "Platform Updates", "City Spotlights",
]);

export const blogs = pgTable(
  "blogs",
  {
    id:          text("id").primaryKey(),
    slug:        text("slug").notNull(),
    title:       text("title").notNull(),
    subtitle:    text("subtitle"),
    body:        text("body").notNull(),

    // Media
    coverImage:  text("cover_image"),
    excerpt:     text("excerpt"),

    // Categorisation
    status:      blogStatusEnum("status").notNull().default("draft"),
    category:    blogCategoryEnum("category"),

    // SEO
    seoTitle:       text("seo_title"),
    seoDescription: text("seo_description"),
    seoKeywords:    text("seo_keywords").array().default([]),

    // AI provenance
    aiGenerated:    boolean("ai_generated").notNull().default(false),
    aiPrompt:       text("ai_prompt"),
    aiModel:        text("ai_model"),
    verifiedBy:     text("verified_by").references(() => users.id, { onDelete: "set null" }),
    verifiedAt:     timestamp("verified_at", { withTimezone: true }),

    // Authorship
    authorUid:   text("author_uid").references(() => users.id, { onDelete: "set null" }),
    authorName:  text("author_name"),

    // Engagement
    viewCount:   integer("view_count").notNull().default(0),
    readTimeMin: integer("read_time_min"),

    // Audit
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt:   timestamp("created_at",   { withTimezone: true }).notNull().defaultNow(),
    updatedAt:   timestamp("updated_at",   { withTimezone: true }).notNull().defaultNow(),
    deletedAt:   timestamp("deleted_at",   { withTimezone: true }),
    schemaVersion: integer("schema_version").notNull().default(2),
  },
  (t) => ({
    slugIdx:     index("blogs_slug_idx").on(t.slug).where(sql`${t.deletedAt} IS NULL`),
    statusIdx:   index("blogs_status_idx").on(t.status, t.publishedAt.desc()),
    categoryIdx: index("blogs_category_idx").on(t.category, t.publishedAt.desc()),
    verifiedByIdx: index("blogs_verified_by_idx").on(t.verifiedBy),
    authorUidIdx: index("blogs_author_uid_idx").on(t.authorUid),
  })
);

export const notificationTypeEnum = pgEnum("notification_type", [
  "booking_created", "booking_confirmed", "booking_cancelled",
  "utr_submitted", "venue_approved", "venue_rejected",
  "kyc_approved", "general",
]);

export const notifications = pgTable(
  "notifications",
  {
    id:      text("id").primaryKey(),
    uid:     text("uid").notNull().references(() => users.id, { onDelete: "cascade" }),
    type:    notificationTypeEnum("type").notNull().default("general"),
    title:   text("title").notNull(),
    message: text("message").notNull(),
    link:    text("link"),
    venueId: text("venue_id").references(() => venues.id, { onDelete: "set null" }),
    bookingId: text("booking_id").references(() => bookings.id, { onDelete: "set null" }),
    read:    boolean("read").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    uidIdx:     index("notifications_uid_idx").on(t.uid, t.read, t.createdAt.desc()),
    uidAllIdx:  index("notifications_uid_all_idx").on(t.uid, t.createdAt.desc()),
    venueIdx: index("notifications_venue_id_idx").on(t.venueId),
    bookingIdx: index("notifications_booking_id_idx").on(t.bookingId),
  })
);

export const errorLogs = pgTable(
  "error_logs",
  {
    id:         text("id").primaryKey(),
    message:    text("message").notNull(),
    stack:      text("stack"),
    digest:     text("digest"),
    url:        text("url"),
    category:   text("category").default("general"),
    userAgent:  text("user_agent"),
    ip:         text("ip"),
    // Legacy operational log identity snapshots are retained until the existing orphan values expire/reconcile.
    userId:     text("user_id"),
    extra:      jsonb("extra"),
    createdAt:  timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    createdAtIdx: index("error_logs_created_at_idx").on(t.createdAt.desc()),
    categoryIdx:  index("error_logs_category_idx").on(t.category, t.createdAt.desc()),
  })
);

export const rateLimits = pgTable("rate_limits", {
  key:       text("key").primaryKey(),
  count:     integer("count").notNull().default(0),
  resetAt:   timestamp("reset_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Owner-managed client allowlist used by the Supabase Custom Access Token Hook.
 * Only enabled OAuth clients receive the Citiviser MCP resource audience.
 * Keep this table inaccessible to browser roles and the Edge service role.
 */
export const citiviserMcpOauthResourceClients = pgTable(
  "citiviser_mcp_oauth_resource_clients",
  {
    clientId: text("client_id").primaryKey(),
    enabled: boolean("enabled").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    clientIdValid: check(
      "citiviser_mcp_oauth_resource_client_id_valid",
      sql`${t.clientId} = btrim(${t.clientId})
        AND char_length(${t.clientId}) BETWEEN 1 AND 2048
        AND ${t.clientId} !~ '[[:cntrl:]]'`,
    ),
  }),
);


export const pipelineSaves = pgTable(
  "pipeline_saves",
  {
    key:       text("key").primaryKey(),    // base64url(name|city|phone)
    name:      text("name"),
    city:      text("city"),
    phone:     text("phone"),
    savedAt:   timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => ({
    expiresIdx: index("pipeline_saves_expires_idx").on(t.expiresAt),
  })
);

export const pipelineRuns = pgTable("pipeline_runs", {
  id:           text("id").primaryKey(),
  startedAt:    timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt:   timestamp("finished_at", { withTimezone: true }),
  leadsFound:   integer("leads_found").notNull().default(0),
  leadsSaved:   integer("leads_saved").notNull().default(0),
  errors:       integer("errors").notNull().default(0),
  notes:        text("notes"),
});

// UTR Ledger — used by submitUTR to prevent double-spend of a UTR across bookings.
// One row per UTR, with the booking it locked. Rows are NEVER deleted: a
// submitted UTR is burned forever. `status` tracks the lifecycle:
//   held     — attached to an active booking (awaiting host verification)
//   rejected — host refused the payment / booking cancelled; the UTR can
//              never be reused by any guest on any booking.
export const utrLedger = pgTable("utr_ledger", {
  utr:         text("utr").primaryKey(),
  bookingId:   text("booking_id").notNull().references(() => bookings.id, { onDelete: "restrict" }),
  leadId:      text("lead_id").references(() => leads.id, { onDelete: "set null" }),
  guestUid:    text("guest_uid").notNull().references(() => users.id, { onDelete: "restrict" }),
  status:      text("status").notNull().default("held"),   // "held" | "rejected"
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:   timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  bookingIdx: index("utr_ledger_booking_id_idx").on(t.bookingId),
  leadIdx: index("utr_ledger_lead_id_idx").on(t.leadId),
  guestIdx: index("utr_ledger_guest_uid_idx").on(t.guestUid),
}));

// Moderation logs — append-only audit trail for blog/venue/review decisions
export const moderationLogs = pgTable("moderation_logs", {
  id:         text("id").primaryKey(),
  type:       text("type").notNull(),     // "blog_submission" | "venue_review" | etc
  docId:      text("doc_id").notNull(),
  authorUid:  text("author_uid"),
  decision:   text("decision").notNull(),
  reason:     text("reason"),
  scores:     jsonb("scores"),
  createdAt:  timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Venue verification decisions. One row per fact. Evidence documents are not
// stored: only the evidence type and an internal case reference are kept.
export const venueVerifications = pgTable(
  "venue_verifications",
  {
    id:                text("id").primaryKey(),
    venueId:           text("venue_id").notNull().references(() => venues.id, { onDelete: "cascade" }),
    fact:              text("fact").notNull(),
    status:            text("status").notNull(),
    evidenceType:      text("evidence_type"),
    caseReference:     text("case_reference"),
    reviewerUid:       text("reviewer_uid").references(() => users.id, { onDelete: "set null" }),
    reviewerEmail:     text("reviewer_email"),
    reviewedAt:        timestamp("reviewed_at", { withTimezone: true }),
    decisionReason:    text("decision_reason"),
    recheckAt:         timestamp("recheck_at", { withTimezone: true }),
    secondReviewerUid: text("second_reviewer_uid").references(() => users.id, { onDelete: "set null" }),
    secondReviewedAt:  timestamp("second_reviewed_at", { withTimezone: true }),
    evidencePurgedAt:  timestamp("evidence_purged_at", { withTimezone: true }),
    createdAt:         timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:         timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    venueIdx: index("venue_verifications_venue_idx").on(t.venueId, t.createdAt.desc()),
    currentIdx: uniqueIndex("venue_verifications_one_current_idx")
      .on(t.venueId, t.fact)
      .where(sql`${t.status} = 'approved'`),
    recheckIdx: index("venue_verifications_recheck_idx")
      .on(t.recheckAt)
      .where(sql`${t.status} = 'approved'`),
  })
);

// Appeal, dispute and suspension cases. Suspension keeps every verification
// row and moderation event; only public visibility changes.
export const venueTrustCases = pgTable(
  "venue_trust_cases",
  {
    id:                  text("id").primaryKey(),
    venueId:             text("venue_id").notNull().references(() => venues.id, { onDelete: "cascade" }),
    kind:                text("kind").notNull(),
    status:              text("status").notNull().default("open"),
    openedByUid:         text("opened_by_uid").references(() => users.id, { onDelete: "set null" }),
    summary:             text("summary").notNull(),
    assignedReviewerUid: text("assigned_reviewer_uid").references(() => users.id, { onDelete: "set null" }),
    resolutionReason:    text("resolution_reason"),
    openedAt:            timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt:          timestamp("resolved_at", { withTimezone: true }),
    createdAt:           timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:           timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    venueIdx: index("venue_trust_cases_venue_idx").on(t.venueId, t.createdAt.desc()),
    openIdx: index("venue_trust_cases_open_idx")
      .on(t.status, t.createdAt)
      .where(sql`${t.status} IN ('open', 'under_review')`),
  })
);

export type VenueVerification = typeof venueVerifications.$inferSelect;
export type NewVenueVerification = typeof venueVerifications.$inferInsert;
export type VenueTrustCase = typeof venueTrustCases.$inferSelect;
export type NewVenueTrustCase = typeof venueTrustCases.$inferInsert;

// Audit log — append-only record of every privileged action.
// Unlike moderation_logs (which is content-focused), this tracks
// who did what to which record, with the actor's UID and IP. Required
// for SOC2 / ISO27001 / GDPR data-access accounting.
export const auditLog = pgTable(
  "audit_log",
  {
    id:         text("id").primaryKey(),
    actorUid:   text("actor_uid"),
    actorEmail: text("actor_email"),
    action:     text("action").notNull(),               // "venue.approve" | "booking.confirm" | etc
    targetType: text("target_type").notNull(),          // "venue" | "booking" | "lead" | "user"
    targetId:   text("target_id").notNull(),
    ip:         text("ip"),
    userAgent:  text("user_agent"),
    metadata:   jsonb("metadata"),
    createdAt:  timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    actorIdx:   index("audit_log_actor_idx").on(t.actorUid, t.createdAt.desc()),
    actionIdx:  index("audit_log_action_idx").on(t.action, t.createdAt.desc()),
    targetIdx:  index("audit_log_target_idx").on(t.targetType, t.targetId),
  })
);

export type Blog = typeof blogs.$inferSelect;
export type NewBlog = typeof blogs.$inferInsert;
export type AuditLog = typeof auditLog.$inferSelect;
export type NewAuditLog = typeof auditLog.$inferInsert;
export type Notification = typeof notifications.$inferSelect;
export type NewNotification = typeof notifications.$inferInsert;
export type ErrorLog = typeof errorLogs.$inferSelect;
export type NewErrorLog = typeof errorLogs.$inferInsert;
export type RateLimit = typeof rateLimits.$inferSelect;
export type PipelineSave = typeof pipelineSaves.$inferSelect;
export type PipelineRun = typeof pipelineRuns.$inferSelect;
export type UtrLedger = typeof utrLedger.$inferSelect;
