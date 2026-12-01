-- ==============================================================================
-- EliteLearnX: Master Quiz Question Sets Supabase Persistence & 15-Day Auto-Deletion
-- Migration: supabase/migrations/20261030150018_master_quiz_question_sets.sql
-- ==============================================================================
-- Final Production SQL Hardening
-- Description: Creates master_quiz_question_sets table for canonical generated
-- question set JSON persistence across Individual, Instant Room, and Scheduled Room modes.
-- Enforces:
-- 1. Immutable server-clock created_at and strict 15-day expires_at on INSERT and UPDATE.
-- 2. Revocation of cleanup function execution from PUBLIC, anon, and authenticated.
-- 3. Robust pg_cron installation verification before scheduling.
-- 4. Idempotent, rerunnable schema creation, indexes, policies, and triggers.
-- 5. Strict RLS anti-recursion policies enforcing immediate expiration denial.
-- 6. Independent storage without cascading deletes from room metadata.
-- ==============================================================================

-- 1. Create master_quiz_question_sets Table (Independent of room deletion cascades)
CREATE TABLE IF NOT EXISTS public.master_quiz_question_sets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id TEXT NOT NULL,
    room_code TEXT UNIQUE,
    quiz_mode TEXT NOT NULL DEFAULT 'individual', -- 'individual', 'instant_room', 'scheduled_room'
    questions_json JSONB NOT NULL,
    question_count INTEGER NOT NULL DEFAULT 25,
    source_note_ids JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '15 days')
);

-- 2. Production Indexes for High Performance & Expired Set Purging
CREATE INDEX IF NOT EXISTS idx_mq_qs_owner ON public.master_quiz_question_sets(owner_id);
CREATE INDEX IF NOT EXISTS idx_mq_qs_room_code ON public.master_quiz_question_sets(room_code);
CREATE INDEX IF NOT EXISTS idx_mq_qs_expires ON public.master_quiz_question_sets(expires_at);

-- 3. Immutable Expiry & Server-Clock Enforcement Trigger Function
CREATE OR REPLACE FUNCTION public.enforce_master_quiz_question_set_expiry()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        -- ALWAYS enforce database server clock for created_at and 15-day expiry
        NEW.created_at := NOW();
        NEW.expires_at := NOW() + INTERVAL '15 days';
    ELSIF TG_OP = 'UPDATE' THEN
        -- Preserve original created_at and strictly lock expires_at to 15 days from creation
        NEW.created_at := OLD.created_at;
        NEW.expires_at := OLD.created_at + INTERVAL '15 days';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_mq_qs_expiry ON public.master_quiz_question_sets;
CREATE TRIGGER trg_enforce_mq_qs_expiry
    BEFORE INSERT OR UPDATE ON public.master_quiz_question_sets
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_master_quiz_question_set_expiry();

-- 4. Enable Row Level Security (RLS)
ALTER TABLE public.master_quiz_question_sets ENABLE ROW LEVEL SECURITY;

-- 5. Hardened RLS Security Policies (Immediate expiration denial & recursion prevention)
DROP POLICY IF EXISTS "Users can view accessible question sets" ON public.master_quiz_question_sets;
CREATE POLICY "Users can view accessible question sets" ON public.master_quiz_question_sets
    FOR SELECT
    USING (
        expires_at > NOW() AND (
            auth.uid()::text = owner_id
            OR (
                room_code IS NOT NULL AND (
                    EXISTS (
                        SELECT 1 FROM public.master_quiz_rooms r 
                        WHERE r.room_code = master_quiz_question_sets.room_code 
                        AND r.host_user_id = auth.uid()::text
                    )
                    OR EXISTS (
                        SELECT 1 FROM public.master_quiz_participants p 
                        WHERE p.room_code = master_quiz_question_sets.room_code 
                        AND p.user_id = auth.uid()::text
                    )
                )
            )
        )
    );

DROP POLICY IF EXISTS "Users can insert their own question sets" ON public.master_quiz_question_sets;
CREATE POLICY "Users can insert their own question sets" ON public.master_quiz_question_sets
    FOR INSERT
    WITH CHECK (auth.uid()::text = owner_id);

DROP POLICY IF EXISTS "Owner can update question set" ON public.master_quiz_question_sets;
CREATE POLICY "Owner can update question set" ON public.master_quiz_question_sets
    FOR UPDATE
    USING (auth.uid()::text = owner_id)
    WITH CHECK (auth.uid()::text = owner_id);

DROP POLICY IF EXISTS "Owner can delete question set" ON public.master_quiz_question_sets;
CREATE POLICY "Owner can delete question set" ON public.master_quiz_question_sets
    FOR DELETE
    USING (auth.uid()::text = owner_id);

-- 6. Hardened SECURITY DEFINER Cleanup Function with Restricted Permissions
CREATE OR REPLACE FUNCTION public.clean_expired_master_quiz_question_sets()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    deleted_rows INTEGER;
BEGIN
    DELETE FROM public.master_quiz_question_sets
    WHERE expires_at <= NOW();
    
    GET DIAGNOSTICS deleted_rows = ROW_COUNT;
    RETURN deleted_rows;
END;
$$;

-- Revoke execute from public, anon, and authenticated
REVOKE EXECUTE ON FUNCTION public.clean_expired_master_quiz_question_sets() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.clean_expired_master_quiz_question_sets() FROM anon;
REVOKE EXECUTE ON FUNCTION public.clean_expired_master_quiz_question_sets() FROM authenticated;

-- Grant execution strictly to postgres and service_role
GRANT EXECUTE ON FUNCTION public.clean_expired_master_quiz_question_sets() TO postgres, service_role;

-- 7. Verified pg_cron Installation Check & Idempotent Registration
DO $$
DECLARE
    cron_installed BOOLEAN := FALSE;
BEGIN
    -- Check if pg_cron extension is actively installed in the database
    SELECT EXISTS (
        SELECT 1 FROM pg_extension WHERE extname = 'pg_cron'
    ) INTO cron_installed;

    IF cron_installed THEN
        -- Safely unschedule existing job if present to avoid duplication
        BEGIN
            PERFORM cron.unschedule('clean-expired-master-quiz-question-sets');
        EXCEPTION WHEN OTHERS THEN
            -- Ignore if job was not scheduled
        END;

        -- Register daily cron job at 03:00 AM UTC
        PERFORM cron.schedule(
            'clean-expired-master-quiz-question-sets',
            '0 3 * * *',
            'SELECT public.clean_expired_master_quiz_question_sets();'
        );
        RAISE NOTICE 'SUCCESS: pg_cron extension is installed. Job "clean-expired-master-quiz-question-sets" scheduled successfully.';
    ELSE
        RAISE NOTICE 'NOTICE: pg_cron extension is NOT installed on this Supabase database. Automated cron job registration was skipped. Note: Database records are protected by RLS immediate expiry filtering (expires_at > NOW()), and expired sets can be purged via the application cron endpoint /api/master-quiz/cron/clean-expired-question-sets or by installing pg_cron in Supabase Dashboard > Database > Extensions.';
    END IF;
END $$;
