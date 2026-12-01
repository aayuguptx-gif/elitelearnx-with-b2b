-- ==============================================================================
-- EliteLearnX: Separate Schema Migration — XP Ledger Concurrency Idempotency
-- Migration: 20261029_xp_ledger_idempotency.sql
-- Description: Extends public.xp_ledger with an idempotency_key column and
-- a partial unique index on (user_id, idempotency_key) to provide strict
-- database-level concurrency protection against duplicate XP rewards.
-- Forward-only, non-destructive, with zero impact on existing rows.
-- ==============================================================================

-- 1. Safely add idempotency_key column if not already present
ALTER TABLE public.xp_ledger ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

-- 2. Create partial unique index on non-null idempotency_key per user
-- Allows multiple historical records with NULL keys while strictly preventing concurrent duplicate rewards
CREATE UNIQUE INDEX IF NOT EXISTS idx_xp_ledger_idempotency 
ON public.xp_ledger (user_id, idempotency_key) 
WHERE idempotency_key IS NOT NULL;

-- 3. Post-migration verification query
/*
SELECT 
    schemaname, tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public' 
  AND tablename = 'xp_ledger' 
  AND indexname = 'idx_xp_ledger_idempotency';
*/
