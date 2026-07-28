CREATE TYPE "public"."user_role" AS ENUM('customer', 'host', 'admin');--> statement-breakpoint
CREATE TYPE "public"."cancellation_policy" AS ENUM('Flexible', 'Moderate', 'Strict', 'Non-Refundable');--> statement-breakpoint
CREATE TYPE "public"."venue_category" AS ENUM('Banquet Hall', 'Farmhouse', 'Resort', 'Conference Room', 'Marriage Garden', 'Homestay', 'Rooftop', 'Lawn', 'Hotel', 'Other');--> statement-breakpoint
CREATE TYPE "public"."venue_rule_status" AS ENUM('Allowed', 'Not Allowed', 'With Permission', 'Paid Extra');--> statement-breakpoint
CREATE TYPE "public"."venue_status" AS ENUM('draft', 'pending', 'published', 'rejected', 'inactive', 'deleted', 'unclaimed');--> statement-breakpoint
CREATE TYPE "public"."booking_status" AS ENUM('slot_locked', 'utr_submitted', 'confirmed', 'completed', 'cancelled', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."lead_status" AS ENUM('new', 'pinged', 'quoted', 'pending_utr', 'accepted', 'rejected', 'expired', 'archived', 'cancelled', 'paid');--> statement-breakpoint
CREATE TYPE "public"."blog_category" AS ENUM('Venue Guide', 'Wedding Tips', 'Corporate Events', 'Travel & Stays', 'Host Guide', 'Platform Updates', 'City Spotlights');--> statement-breakpoint
CREATE TYPE "public"."blog_status" AS ENUM('draft', 'pending_review', 'pending', 'published', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."notification_type" AS ENUM('booking_created', 'booking_confirmed', 'booking_cancelled', 'utr_submitted', 'venue_approved', 'venue_rejected', 'kyc_approved', 'general');--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text,
	"email" text,
	"phone" text,
	"photo" text,
	"role" "user_role" DEFAULT 'customer' NOT NULL,
	"is_admin" boolean DEFAULT false NOT NULL,
	"is_host" boolean DEFAULT false NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"kyc_status" text DEFAULT 'not_submitted',
	"kyc_doc_url" text,
	"last_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"schema_version" integer DEFAULT 2 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "venue_reviews" (
	"id" text PRIMARY KEY NOT NULL,
	"venue_id" text NOT NULL,
	"author_uid" text,
	"author_name" text,
	"rating" integer NOT NULL,
	"text" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "venues" (
	"id" text PRIMARY KEY NOT NULL,
	"listing_type" text,
	"property_name" text NOT NULL,
	"property_type" "venue_category" NOT NULL,
	"slug" text NOT NULL,
	"address" text,
	"city" text,
	"state" text,
	"country" text DEFAULT 'India',
	"pincode" text,
	"lat" real,
	"lng" real,
	"price" numeric(12, 2) NOT NULL,
	"price_unit" text DEFAULT 'per_event',
	"min_guest_capacity" integer,
	"max_guest_capacity" integer,
	"description" text,
	"short_desc" text,
	"cover_image" text,
	"images" text[] DEFAULT '{}',
	"amenities" text[] DEFAULT '{}',
	"rules" text,
	"owner_uid" text,
	"owner_name" text,
	"owner_phone" text,
	"owner_email" text,
	"host_upi_id" text,
	"status" "venue_status" DEFAULT 'pending' NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"featured" boolean DEFAULT false NOT NULL,
	"cancellation_policy" "cancellation_policy" DEFAULT 'Moderate',
	"seo_title" text,
	"seo_description" text,
	"seo_keywords" text[] DEFAULT '{}',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"schema_version" integer DEFAULT 2 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" text PRIMARY KEY NOT NULL,
	"venue_id" text NOT NULL,
	"venue_slug" text,
	"venue_name" text NOT NULL,
	"venue_city" text,
	"venue_image" text,
	"lead_id" text,
	"owner_uid" text NOT NULL,
	"owner_email" text NOT NULL,
	"host_name" text,
	"host_phone" text,
	"host_upi_id" text NOT NULL,
	"guest_uid" text NOT NULL,
	"guest_name" text NOT NULL,
	"guest_email" text NOT NULL,
	"guest_phone" text NOT NULL,
	"guest_id_document_url" text,
	"event_date" text NOT NULL,
	"checkout_date" text,
	"time_slot" text NOT NULL,
	"guest_count" integer NOT NULL,
	"event_type" text NOT NULL,
	"special_requests" text,
	"total_amount" numeric(12, 2) NOT NULL,
	"advance_percentage" integer DEFAULT 20 NOT NULL,
	"advance_amount" numeric(12, 2) NOT NULL,
	"balance_amount" numeric(12, 2) NOT NULL,
	"platform_fee" integer DEFAULT 0 NOT NULL,
	"utr" text,
	"utr_submitted_at" timestamp with time zone,
	"utr_verified" boolean DEFAULT false NOT NULL,
	"utr_verified_at" timestamp with time zone,
	"utr_rejected_reason" text,
	"status" "booking_status" DEFAULT 'slot_locked' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"schema_version" integer DEFAULT 2 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" text PRIMARY KEY NOT NULL,
	"venue_id" text NOT NULL,
	"owner_uid" text,
	"guest_uid" text,
	"guest_name" text NOT NULL,
	"guest_email" text NOT NULL,
	"guest_phone" text NOT NULL,
	"event_date" text NOT NULL,
	"guest_count" integer NOT NULL,
	"event_type" text NOT NULL,
	"message" text,
	"time_slot" text,
	"host_quote" text,
	"host_quote_amount" numeric(12, 2),
	"host_viewed_at" timestamp with time zone,
	"read_by_host" boolean DEFAULT false NOT NULL,
	"status" "lead_status" DEFAULT 'new' NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"schema_version" integer DEFAULT 2 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "blogs" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"subtitle" text,
	"body" text NOT NULL,
	"cover_image" text,
	"excerpt" text,
	"status" "blog_status" DEFAULT 'draft' NOT NULL,
	"category" "blog_category",
	"seo_title" text,
	"seo_description" text,
	"seo_keywords" text[] DEFAULT '{}',
	"ai_generated" boolean DEFAULT false NOT NULL,
	"ai_prompt" text,
	"ai_model" text,
	"verified_by" text,
	"verified_at" timestamp with time zone,
	"author_uid" text,
	"author_name" text,
	"view_count" integer DEFAULT 0 NOT NULL,
	"read_time_min" integer,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	"schema_version" integer DEFAULT 2 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "error_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"message" text NOT NULL,
	"stack" text,
	"digest" text,
	"url" text,
	"category" text DEFAULT 'general',
	"user_agent" text,
	"ip" text,
	"user_id" text,
	"extra" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"uid" text NOT NULL,
	"type" "notification_type" DEFAULT 'general' NOT NULL,
	"title" text NOT NULL,
	"message" text NOT NULL,
	"link" text,
	"venue_id" text,
	"booking_id" text,
	"read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pipeline_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"leads_found" integer DEFAULT 0 NOT NULL,
	"leads_saved" integer DEFAULT 0 NOT NULL,
	"errors" integer DEFAULT 0 NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "pipeline_saves" (
	"key" text PRIMARY KEY NOT NULL,
	"name" text,
	"city" text,
	"phone" text,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"reset_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "venue_reviews" ADD CONSTRAINT "venue_reviews_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_reviews" ADD CONSTRAINT "venue_reviews_author_uid_users_id_fk" FOREIGN KEY ("author_uid") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venues" ADD CONSTRAINT "venues_owner_uid_users_id_fk" FOREIGN KEY ("owner_uid") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_owner_uid_users_id_fk" FOREIGN KEY ("owner_uid") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_guest_uid_users_id_fk" FOREIGN KEY ("guest_uid") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_owner_uid_users_id_fk" FOREIGN KEY ("owner_uid") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_guest_uid_users_id_fk" FOREIGN KEY ("guest_uid") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blogs" ADD CONSTRAINT "blogs_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blogs" ADD CONSTRAINT "blogs_author_uid_users_id_fk" FOREIGN KEY ("author_uid") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "error_logs" ADD CONSTRAINT "error_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_uid_users_id_fk" FOREIGN KEY ("uid") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_idx" ON "users" USING btree ("email") WHERE "users"."email" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "users_phone_idx" ON "users" USING btree ("phone") WHERE "users"."phone" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "users_role_idx" ON "users" USING btree ("role");--> statement-breakpoint
CREATE INDEX "users_created_at_idx" ON "users" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "venue_reviews_venue_idx" ON "venue_reviews" USING btree ("venue_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "venue_reviews_author_idx" ON "venue_reviews" USING btree ("author_uid");--> statement-breakpoint
CREATE UNIQUE INDEX "venues_slug_idx" ON "venues" USING btree ("slug") WHERE "venues"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "venues_status_idx" ON "venues" USING btree ("status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "venues_status_city_idx" ON "venues" USING btree ("status","city","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "venues_status_type_idx" ON "venues" USING btree ("status","property_type","city");--> statement-breakpoint
CREATE INDEX "venues_owner_idx" ON "venues" USING btree ("owner_uid","status","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "venues_featured_idx" ON "venues" USING btree ("featured") WHERE "venues"."featured" = true;--> statement-breakpoint
CREATE INDEX "bookings_owner_idx" ON "bookings" USING btree ("owner_uid","status","event_date");--> statement-breakpoint
CREATE INDEX "bookings_guest_idx" ON "bookings" USING btree ("guest_uid","status","event_date" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "bookings_conflict_idx" ON "bookings" USING btree ("venue_id","event_date","status");--> statement-breakpoint
CREATE INDEX "bookings_lead_idx" ON "bookings" USING btree ("lead_id") WHERE "bookings"."lead_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "leads_venue_idx" ON "leads" USING btree ("venue_id","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "leads_owner_idx" ON "leads" USING btree ("owner_uid","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "leads_guest_idx" ON "leads" USING btree ("guest_uid","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "leads_expires_idx" ON "leads" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "blogs_slug_idx" ON "blogs" USING btree ("slug") WHERE "blogs"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "blogs_status_idx" ON "blogs" USING btree ("status","published_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "blogs_category_idx" ON "blogs" USING btree ("category","published_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "error_logs_created_at_idx" ON "error_logs" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "error_logs_category_idx" ON "error_logs" USING btree ("category","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "notifications_uid_idx" ON "notifications" USING btree ("uid","read","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "notifications_uid_all_idx" ON "notifications" USING btree ("uid","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "pipeline_saves_expires_idx" ON "pipeline_saves" USING btree ("expires_at");