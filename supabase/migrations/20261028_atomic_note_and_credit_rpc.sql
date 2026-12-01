-- ==============================================================================
-- EliteLearnX: Atomic Note Persistence & Credit Deduction RPC Migration
-- Migration: 20261028_atomic_note_and_credit_rpc.sql
-- Description: Creates the atomic save_note_and_deduct_credit RPC function.
-- Guarantees atomic note insertion, user credit deduction, and credit_ledger logging
-- within a single PostgreSQL database transaction block.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.save_note_and_deduct_credit(
    p_user_id UUID,
    p_note_id UUID,
    p_required_credits INTEGER DEFAULT 1,
    p_note_payload JSONB DEFAULT NULL,
    p_ledger_payload JSONB DEFAULT NULL,
    p_title TEXT DEFAULT NULL,
    p_youtube_url TEXT DEFAULT NULL,
    p_transcript TEXT DEFAULT NULL,
    p_pass1_content TEXT DEFAULT NULL,
    p_pass2_content TEXT DEFAULT NULL,
    p_language TEXT DEFAULT 'English',
    p_is_deleted BOOLEAN DEFAULT FALSE,
    p_is_public BOOLEAN DEFAULT FALSE,
    p_share_id TEXT DEFAULT NULL,
    p_description TEXT DEFAULT 'Credit deducted for study note',
    p_feature_type TEXT DEFAULT 'Study Notes',
    p_source_type TEXT DEFAULT 'text',
    p_generation_mode TEXT DEFAULT 'PREMIUM_AI',
    p_video_duration_minutes INTEGER DEFAULT NULL,
    p_request_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_calling_uid UUID;
    v_calling_role TEXT;
    v_is_service_role BOOLEAN := FALSE;
    
    v_current_credits INTEGER;
    v_new_credits INTEGER;
    v_existing_owner_id UUID;
    v_existing_note_id TEXT;
    v_existing_note_uuid UUID;
    v_existing_ledger_id UUID;
    v_ledger_id UUID;
    
    -- Extracted fields for note
    v_title TEXT;
    v_youtube_url TEXT;
    v_transcript TEXT;
    v_pass1_content TEXT;
    v_pass2_content TEXT;
    v_language TEXT;
    v_is_deleted BOOLEAN;
    v_is_public BOOLEAN;
    v_share_id TEXT;
    
    -- Extracted fields for credit ledger
    v_description TEXT;
    v_feature_type TEXT;
    v_source_type TEXT;
    v_generation_mode TEXT;
    v_video_duration_minutes INTEGER;
    v_request_id TEXT;
BEGIN
    -- 0. Input Validation
    IF p_user_id IS NULL OR p_user_id = '00000000-0000-4000-a000-000000000000'::UUID THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_USER_ID',
            'message', 'User ID must not be null or nil UUID'
        );
    END IF;

    IF p_note_id IS NULL OR p_note_id = '00000000-0000-4000-a000-000000000000'::UUID THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_NOTE_ID',
            'message', 'Note ID must not be null or nil UUID'
        );
    END IF;

    IF p_required_credits IS NULL OR p_required_credits <= 0 OR p_required_credits > 100 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INVALID_CREDIT_AMOUNT',
            'message', 'Required credit cost must be between 1 and 100'
        );
    END IF;

    -- 1. Security Authorization Checks (Fail-Closed)
    v_calling_uid := auth.uid();
    
    -- Check if executing under service_role
    BEGIN
        v_calling_role := COALESCE(
            NULLIF(current_setting('request.jwt.claim.role', true), ''),
            auth.role(),
            ''
        );
    EXCEPTION WHEN OTHERS THEN
        v_calling_role := '';
    END;

    IF v_calling_role = 'service_role' THEN
        v_is_service_role := TRUE;
    END IF;

    -- If not legitimate service_role, strictly require matching authenticated user identity
    IF NOT v_is_service_role THEN
        IF v_calling_uid IS NULL THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'UNAUTHORIZED',
                'message', 'Authentication required to invoke note transaction'
            );
        END IF;

        IF v_calling_uid != p_user_id THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'FORBIDDEN',
                'message', 'Cannot deduct credits or create notes for another user identity'
            );
        END IF;
    END IF;

    -- Extract values from JSONB payloads if provided, else use scalar parameters
    IF p_note_payload IS NOT NULL THEN
        v_title := COALESCE(p_note_payload->>'title', p_title, 'Study Notes');
        v_youtube_url := COALESCE(p_note_payload->>'youtube_url', p_youtube_url);
        v_transcript := COALESCE(p_note_payload->>'transcript', p_transcript);
        v_pass1_content := COALESCE(p_note_payload->>'pass1_content', p_pass1_content);
        v_pass2_content := COALESCE(p_note_payload->>'pass2_content', p_pass2_content);
        v_language := COALESCE(p_note_payload->>'language', p_language, 'English');
        v_is_deleted := COALESCE((p_note_payload->>'is_deleted')::boolean, p_is_deleted, FALSE);
        v_is_public := COALESCE((p_note_payload->>'is_public')::boolean, p_is_public, FALSE);
        v_share_id := COALESCE(p_note_payload->>'share_id', p_share_id);
    ELSE
        v_title := COALESCE(p_title, 'Study Notes');
        v_youtube_url := p_youtube_url;
        v_transcript := p_transcript;
        v_pass1_content := p_pass1_content;
        v_pass2_content := p_pass2_content;
        v_language := COALESCE(p_language, 'English');
        v_is_deleted := COALESCE(p_is_deleted, FALSE);
        v_is_public := COALESCE(p_is_public, FALSE);
        v_share_id := p_share_id;
    END IF;

    IF p_ledger_payload IS NOT NULL THEN
        v_description := COALESCE(p_ledger_payload->>'description', p_description, 'Credit deducted for study note');
        v_feature_type := COALESCE(p_ledger_payload->>'feature_type', p_feature_type, 'Study Notes');
        v_source_type := COALESCE(p_ledger_payload->>'source_type', p_source_type, 'text');
        v_generation_mode := COALESCE(p_ledger_payload->>'generation_mode', p_generation_mode, 'PREMIUM_AI');
        v_video_duration_minutes := COALESCE((p_ledger_payload->>'video_duration_minutes')::integer, p_video_duration_minutes);
        v_request_id := COALESCE(p_ledger_payload->>'request_id', p_request_id);
        v_ledger_id := COALESCE((p_ledger_payload->>'id')::UUID, gen_random_uuid());
    ELSE
        v_description := COALESCE(p_description, 'Credit deducted for study note');
        v_feature_type := COALESCE(p_feature_type, 'Study Notes');
        v_source_type := COALESCE(p_source_type, 'text');
        v_generation_mode := COALESCE(p_generation_mode, 'PREMIUM_AI');
        v_video_duration_minutes := p_video_duration_minutes;
        v_request_id := p_request_id;
        v_ledger_id := gen_random_uuid();
    END IF;

    -- 2. Concurrency Control: Acquire transaction-scoped advisory lock for (user, request) if request_id is present
    IF v_request_id IS NOT NULL AND TRIM(v_request_id) != '' THEN
        PERFORM pg_advisory_xact_lock(hashtext('user:' || p_user_id::text), hashtext('req:' || v_request_id));
    END IF;

    -- 3. Row-level lock FOR UPDATE on user record to serialize credit operations for this user
    SELECT credits_remaining INTO v_current_credits
    FROM public.users
    WHERE id = p_user_id
    FOR UPDATE;

    IF v_current_credits IS NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'USER_NOT_FOUND',
            'message', 'User profile not found in database'
        );
    END IF;

    -- 4A. Request Idempotency: Protect against retries using different note IDs for the same background job
    IF v_request_id IS NOT NULL AND TRIM(v_request_id) != '' THEN
        SELECT resource_id INTO v_existing_note_id
        FROM public.credit_ledger
        WHERE user_id = p_user_id AND request_id = v_request_id AND type = 'deduction'
        ORDER BY created_at DESC
        LIMIT 1;

        IF v_existing_note_id IS NOT NULL THEN
            -- Safely parse historical resource_id to UUID
            BEGIN
                v_existing_note_uuid := v_existing_note_id::UUID;
            EXCEPTION WHEN OTHERS THEN
                v_existing_note_uuid := NULL;
            END;

            IF v_existing_note_uuid IS NOT NULL THEN
                -- Validate note existence and ownership in public.notes
                SELECT user_id INTO v_existing_owner_id
                FROM public.notes
                WHERE id = v_existing_note_uuid;

                IF v_existing_owner_id IS NOT NULL THEN
                    IF v_existing_owner_id = p_user_id THEN
                        -- Note exists, is owned by this user, and deduction is confirmed in credit_ledger
                        RETURN jsonb_build_object(
                            'success', true,
                            'already_exists', true,
                            'note_id', v_existing_note_uuid,
                            'new_credits_remaining', COALESCE(v_current_credits, 0)
                        );
                    ELSE
                        -- Referenced note belongs to another user identity
                        RETURN jsonb_build_object(
                            'success', false,
                            'error', 'FORBIDDEN',
                            'message', 'Referenced note ID belongs to another user identity'
                        );
                    END IF;
                ELSE
                    -- Deduction exists for this request, but referenced note record is missing from database
                    -- Preserve idempotency: do NOT deduct again, return explicit recoverable error
                    RETURN jsonb_build_object(
                        'success', false,
                        'error', 'EXISTING_REQUEST_MISSING_NOTE',
                        'message', 'Credit deduction exists for this request but referenced note record is missing from database',
                        'note_id', v_existing_note_id,
                        'available_credits', COALESCE(v_current_credits, 0)
                    );
                END IF;
            ELSE
                -- Legacy non-UUID resource_id in historical credit_ledger record
                RETURN jsonb_build_object(
                    'success', false,
                    'error', 'MALFORMED_HISTORICAL_RESOURCE_ID',
                    'message', 'Credit deduction exists for this request but references an invalid historical non-UUID identifier',
                    'note_id', v_existing_note_id,
                    'available_credits', COALESCE(v_current_credits, 0)
                );
            END IF;
        END IF;
    END IF;

    -- 4B. Note Idempotency: Check note ownership and handle retries for existing note ID
    SELECT user_id INTO v_existing_owner_id
    FROM public.notes
    WHERE id = p_note_id;

    IF v_existing_owner_id IS NOT NULL THEN
        -- Verify note ownership: if note belongs to another user, reject safely
        IF v_existing_owner_id != p_user_id THEN
            RETURN jsonb_build_object(
                'success', false,
                'error', 'FORBIDDEN',
                'message', 'Note ID belongs to another user identity'
            );
        END IF;

        -- Check whether expected credit_ledger deduction entry exists
        SELECT id INTO v_existing_ledger_id
        FROM public.credit_ledger
        WHERE user_id = p_user_id 
          AND (resource_id = p_note_id::text OR (v_request_id IS NOT NULL AND TRIM(v_request_id) != '' AND request_id = v_request_id))
          AND type = 'deduction'
        ORDER BY created_at DESC
        LIMIT 1;

        IF v_existing_ledger_id IS NOT NULL THEN
            -- Consistent state: note exists and required ledger entry is verified. Return idempotent success.
            RETURN jsonb_build_object(
                'success', true,
                'already_exists', true,
                'note_id', p_note_id,
                'new_credits_remaining', COALESCE(v_current_credits, 0)
            );
        ELSE
            -- Inconsistent state: note exists but matching credit transaction record is missing.
            -- Fail-closed with an explicit, recoverable error; do NOT deduct again, do NOT fabricate records.
            RETURN jsonb_build_object(
                'success', false,
                'error', 'EXISTING_NOTE_MISSING_LEDGER',
                'message', 'Note exists in database but corresponding credit transaction record is missing or inconsistent',
                'note_id', p_note_id,
                'available_credits', COALESCE(v_current_credits, 0)
            );
        END IF;
    END IF;

    -- 5. Verify sufficient credit balance
    IF v_current_credits < p_required_credits THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'INSUFFICIENT_CREDITS',
            'message', 'Insufficient credit balance',
            'available_credits', v_current_credits,
            'required_credits', p_required_credits
        );
    END IF;

    -- 6. Calculate updated balance
    v_new_credits := v_current_credits - p_required_credits;

    -- 7. Deduct credits from user
    UPDATE public.users
    SET credits_remaining = v_new_credits
    WHERE id = p_user_id;

    -- 8. Insert note record (with conflict handling against concurrent identical note insertion)
    INSERT INTO public.notes (
        id, user_id, youtube_url, title, transcript, pass1_content, pass2_content, language, is_deleted, is_public, share_id, created_at
    ) VALUES (
        p_note_id, p_user_id, v_youtube_url, v_title, v_transcript, v_pass1_content, v_pass2_content, v_language, COALESCE(v_is_deleted, FALSE), COALESCE(v_is_public, FALSE), v_share_id, NOW()
    )
    ON CONFLICT (id) DO NOTHING;

    -- If another concurrent process inserted this note in parallel
    IF NOT FOUND THEN
        SELECT user_id INTO v_existing_owner_id
        FROM public.notes
        WHERE id = p_note_id;

        IF v_existing_owner_id = p_user_id THEN
            -- Revert balance deduction since note already existed
            UPDATE public.users
            SET credits_remaining = v_current_credits
            WHERE id = p_user_id;

            RETURN jsonb_build_object(
                'success', true,
                'already_exists', true,
                'note_id', p_note_id,
                'new_credits_remaining', v_current_credits
            );
        ELSE
            RAISE EXCEPTION 'Note ID collision with another user identity';
        END IF;
    END IF;

    -- 9. Insert matching credit ledger entry (supplying explicit v_ledger_id to guarantee compatibility regardless of default)
    INSERT INTO public.credit_ledger (
        id, user_id, amount, type, description, feature_type, source_type, resource_id, resource_title, generation_mode, video_duration_minutes, request_id, created_at
    ) VALUES (
        v_ledger_id, p_user_id, -p_required_credits, 'deduction', v_description, v_feature_type, v_source_type, p_note_id, v_title, v_generation_mode, v_video_duration_minutes, v_request_id, NOW()
    );

    -- 10. Return success response
    RETURN jsonb_build_object(
        'success', true,
        'already_exists', false,
        'note_id', p_note_id,
        'new_credits_remaining', v_new_credits
    );
END;
$$;

-- Revoke default execution from PUBLIC and anon roles using exact parameter signature
REVOKE EXECUTE ON FUNCTION public.save_note_and_deduct_credit(UUID, UUID, INTEGER, JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT) FROM PUBLIC, anon;

-- Grant execution strictly to authenticated users and service_role using exact parameter signature
GRANT EXECUTE ON FUNCTION public.save_note_and_deduct_credit(UUID, UUID, INTEGER, JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_note_and_deduct_credit(UUID, UUID, INTEGER, JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT) TO service_role;

-- Request immediate PostgREST schema cache reload
NOTIFY pgrst, 'reload schema';

-- ==============================================================================
-- VERIFICATION QUERY BLOCK (Run immediately following migration execution)
-- ==============================================================================
/*
-- 1. Verify function existence, volatility, and SECURITY DEFINER status in pg_proc:
SELECT 
    p.proname AS function_name,
    pg_get_function_identity_arguments(p.oid) AS argument_types,
    p.prosecdef AS is_security_definer,
    p.provolatile AS volatility_code,
    n.nspname AS schema_name
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'save_note_and_deduct_credit';

-- 2. Verify execute privileges (authenticated and service_role should be TRUE, anon and public should be FALSE):
SELECT 
    'authenticated' AS grantee,
    has_function_privilege('authenticated', 'public.save_note_and_deduct_credit(UUID, UUID, INTEGER, JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT)', 'EXECUTE') AS has_execute
UNION ALL
SELECT 
    'service_role' AS grantee,
    has_function_privilege('service_role', 'public.save_note_and_deduct_credit(UUID, UUID, INTEGER, JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT)', 'EXECUTE') AS has_execute
UNION ALL
SELECT 
    'anon' AS grantee,
    has_function_privilege('anon', 'public.save_note_and_deduct_credit(UUID, UUID, INTEGER, JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT)', 'EXECUTE') AS has_execute;
*/

-- ==============================================================================
-- SAFE ROLLBACK & RECOVERY STRATEGY (Execute only if migration must be reverted)
-- ==============================================================================
/*
-- CRITICAL OPERATIONAL NOTE:
-- DO NOT blindly run DROP FUNCTION on a live production database while active application
-- instances or background jobs depend on this RPC. A sudden DROP causes immediate PostgREST
-- PGRST202 ('Function not found in schema cache') errors for all in-flight user requests!

-- OPTION A: SAFE LIVE COMPATIBILITY RECOVERY (RECOMMENDED FOR PRODUCTION)
-- Replaces the function with a safe, fail-closed maintenance stub. This allows active backend
-- callers to receive a structured, recoverable error response and back off gracefully without crashing:
CREATE OR REPLACE FUNCTION public.save_note_and_deduct_credit(
    p_user_id UUID, p_note_id UUID, p_required_credits INTEGER DEFAULT 1,
    p_note_payload JSONB DEFAULT NULL, p_ledger_payload JSONB DEFAULT NULL,
    p_title TEXT DEFAULT NULL, p_youtube_url TEXT DEFAULT NULL, p_transcript TEXT DEFAULT NULL,
    p_pass1_content TEXT DEFAULT NULL, p_pass2_content TEXT DEFAULT NULL,
    p_language TEXT DEFAULT 'English', p_is_deleted BOOLEAN DEFAULT FALSE,
    p_is_public BOOLEAN DEFAULT FALSE, p_share_id TEXT DEFAULT NULL,
    p_description TEXT DEFAULT 'Credit deducted for study note',
    p_feature_type TEXT DEFAULT 'Study Notes', p_source_type TEXT DEFAULT 'text',
    p_generation_mode TEXT DEFAULT 'PREMIUM_AI', p_video_duration_minutes INTEGER DEFAULT NULL,
    p_request_id TEXT DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
    RETURN jsonb_build_object(
        'success', false,
        'error', 'RPC_UNDER_MAINTENANCE',
        'message', 'Atomic note persistence is temporarily under maintenance. Please retry shortly.'
    );
END;
$$;
NOTIFY pgrst, 'reload schema';

-- OPTION B: COMPLETE FUNCTION REMOVAL (ONLY AFTER APPLICATION CALLERS ARE SAFELY RETIRED)
-- Step 1: Drop function signature once backend callers no longer invoke client.rpc("save_note_and_deduct_credit"):
-- DROP FUNCTION IF EXISTS public.save_note_and_deduct_credit(UUID, UUID, INTEGER, JSONB, JSONB, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT);
-- Step 2: Notify PostgREST to reload schema cache:
-- NOTIFY pgrst, 'reload schema';

-- DATA SAFETY GUARANTEE:
-- Neither rollback option drops tables or alters records in public.users, public.notes, public.credit_ledger, or public.xp_ledger.
*/
