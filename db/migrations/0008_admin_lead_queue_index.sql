-- 0008_admin_lead_queue_index
--
-- Supports GET /api/admin/leads keyset pagination:
--   WHERE deleted_at IS NULL
--   ORDER BY created_at DESC, id DESC
--
-- Partial index keeps deleted history out of the active admin queue path.

CREATE INDEX IF NOT EXISTS leads_admin_queue_idx
  ON public.leads USING btree (created_at DESC, id DESC)
  WHERE deleted_at IS NULL;
