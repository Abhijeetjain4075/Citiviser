-- Rollback for 0009_restore_relational_integrity_constraints.sql
-- Drops only the constraints and supporting indexes added by 0009.
-- Does not delete or modify table rows. Referential integrity is lost.
ALTER TABLE public.venue_reviews DROP CONSTRAINT IF EXISTS venue_reviews_venue_id_venues_id_fk;
ALTER TABLE public.venue_reviews DROP CONSTRAINT IF EXISTS venue_reviews_author_uid_users_id_fk;
ALTER TABLE public.venues DROP CONSTRAINT IF EXISTS venues_owner_uid_users_id_fk;
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_venue_id_venues_id_fk;
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_lead_id_leads_id_fk;
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_owner_uid_users_id_fk;
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_guest_uid_users_id_fk;
ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_venue_id_venues_id_fk;
ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_owner_uid_users_id_fk;
ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_guest_uid_users_id_fk;
ALTER TABLE public.blogs DROP CONSTRAINT IF EXISTS blogs_verified_by_users_id_fk;
ALTER TABLE public.blogs DROP CONSTRAINT IF EXISTS blogs_author_uid_users_id_fk;
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_uid_users_id_fk;
ALTER TABLE public.utr_ledger DROP CONSTRAINT IF EXISTS utr_ledger_booking_id_bookings_id_fk;
ALTER TABLE public.utr_ledger DROP CONSTRAINT IF EXISTS utr_ledger_lead_id_leads_id_fk;
ALTER TABLE public.utr_ledger DROP CONSTRAINT IF EXISTS utr_ledger_guest_uid_users_id_fk;
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_venue_id_venues_id_fk;
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_booking_id_bookings_id_fk;

DROP INDEX IF EXISTS public.venue_reviews_venue_idx;
DROP INDEX IF EXISTS public.venue_reviews_author_idx;
DROP INDEX IF EXISTS public.bookings_lead_idx;
DROP INDEX IF EXISTS public.blogs_verified_by_idx;
DROP INDEX IF EXISTS public.blogs_author_uid_idx;
DROP INDEX IF EXISTS public.notifications_venue_id_idx;
DROP INDEX IF EXISTS public.notifications_booking_id_idx;
DROP INDEX IF EXISTS public.utr_ledger_booking_id_idx;
DROP INDEX IF EXISTS public.utr_ledger_lead_id_idx;
DROP INDEX IF EXISTS public.utr_ledger_guest_uid_idx;
