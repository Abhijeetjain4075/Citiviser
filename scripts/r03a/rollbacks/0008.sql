-- Rollback for 0008_admin_lead_queue_index.sql
DROP INDEX IF EXISTS public.leads_admin_queue_idx;
