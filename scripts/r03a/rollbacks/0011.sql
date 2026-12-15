-- Rollback for 0011_public_directory_index.sql
-- Non-transactional: must run outside a transaction block.
-- migrate:non-transactional
DROP INDEX CONCURRENTLY IF EXISTS public.venues_public_directory_idx;
