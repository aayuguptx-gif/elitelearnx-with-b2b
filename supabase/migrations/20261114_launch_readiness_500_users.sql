-- =====================================================================
-- ELITELEARNX STAGE 3 — NOVEMBER 14, 2026 (500-USER LAUNCH READINESS)
-- Non-Destructive Performance Indexes, Atomic Credit Deduction RPC,
-- and Multi-Instance Payment Transaction State Table
-- =====================================================================

-- 1. Composite Performance Indexes for High-Concurrency Browsing & AI Generation
CREATE INDEX IF NOT EXISTS idx_notes_user_deleted_created
  ON public.notes (user_id, is_deleted, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_credit_ledger_user_created
  ON public.credit_ledger (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_credit_ledger_request_id
  ON public.credit_ledger (request_id)
  WHERE request_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_xp_active_streak
  ON public.user_xp (is_streak_broken, streak DESC, total_xp DESC);

CREATE INDEX IF NOT EXISTS idx_quizzes_user_created
  ON public.quizzes (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_flashcard_sets_user_created
  ON public.flashcard_sets (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mindmaps_user_created
  ON public.mindmaps (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_weak_topics_user_note
  ON public.weak_topics (user_id, note_id);

-- 2. Multi-Instance Pending & Processed Payment Transactions Table
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  txn_id TEXT PRIMARY KEY,
  user_id UUID NOT NULL,
  plan_id TEXT,
  coupon_code TEXT,
  institute_id TEXT,
  amount_inr NUMERIC,
  amount_in_paise BIGINT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'plan_upgrade',
  env TEXT NOT NULL DEFAULT 'sandbox',
  status TEXT NOT NULL DEFAULT 'pending', -- pending | completed | failed | expired
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_payment_txns_user_status
  ON public.payment_transactions (user_id, status, created_at DESC);

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'payment_transactions'
      AND policyname = 'Users can view own payment_transactions'
  ) THEN
    CREATE POLICY "Users can view own payment_transactions"
      ON public.payment_transactions
      FOR SELECT
      USING (auth.uid() = user_id);
  END IF;
END $$;

-- 3. Universal Atomic Credit Deduction RPC (Quiz, Flashcards, MindMap, Summary, Notes)
-- Uses row-level FOR UPDATE locking on public.users and request_id idempotency on public.credit_ledger
CREATE OR REPLACE FUNCTION public.deduct_user_credits_atomic(
  p_user_id UUID,
  p_required_credits INTEGER DEFAULT 1,
  p_request_id TEXT DEFAULT NULL,
  p_description TEXT DEFAULT 'Credit deducted for AI generation',
  p_feature_type TEXT DEFAULT NULL,
  p_source_type TEXT DEFAULT NULL,
  p_resource_id TEXT DEFAULT NULL,
  p_resource_title TEXT DEFAULT NULL,
  p_generation_mode TEXT DEFAULT NULL,
  p_video_duration_minutes NUMERIC DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_credits INTEGER;
  v_new_credits INTEGER;
  v_existing_ledger_id UUID;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_USER_ID');
  END IF;

  -- Lock the user row to serialize concurrent credit deductions for this user
  SELECT credits_remaining
    INTO v_current_credits
    FROM public.users
   WHERE id = p_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'USER_NOT_FOUND');
  END IF;

  v_current_credits := COALESCE(v_current_credits, 0);

  -- Idempotency check: if request_id already has a deduction ledger entry, return current balance without double-charging
  IF p_request_id IS NOT NULL AND length(trim(p_request_id)) > 0 THEN
    SELECT id
      INTO v_existing_ledger_id
      FROM public.credit_ledger
     WHERE user_id = p_user_id
       AND request_id = p_request_id
       AND type = 'deduction'
     LIMIT 1;

    IF v_existing_ledger_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'success', true,
        'already_deducted', true,
        'new_credits_remaining', v_current_credits
      );
    END IF;
  END IF;

  IF v_current_credits < GREATEST(0, COALESCE(p_required_credits, 1)) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'INSUFFICIENT_CREDITS',
      'credits_remaining', v_current_credits
    );
  END IF;

  v_new_credits := GREATEST(0, v_current_credits - GREATEST(0, COALESCE(p_required_credits, 1)));

  UPDATE public.users
     SET credits_remaining = v_new_credits
   WHERE id = p_user_id;

  INSERT INTO public.credit_ledger (
    user_id,
    amount,
    type,
    description,
    created_at,
    feature_type,
    source_type,
    resource_id,
    resource_title,
    generation_mode,
    video_duration_minutes,
    request_id
  ) VALUES (
    p_user_id,
    -GREATEST(0, COALESCE(p_required_credits, 1)),
    'deduction',
    COALESCE(p_description, 'Credit deducted for AI generation'),
    NOW(),
    p_feature_type,
    p_source_type,
    p_resource_id,
    p_resource_title,
    p_generation_mode,
    p_video_duration_minutes,
    p_request_id
  );

  RETURN jsonb_build_object(
    'success', true,
    'already_deducted', false,
    'new_credits_remaining', v_new_credits
  );
END;
$$;

-- =====================================================================
-- ROLLBACK SQL (If needed, run manually in Supabase SQL Editor):
-- DROP FUNCTION IF EXISTS public.deduct_user_credits_atomic(UUID, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC);
-- DROP TABLE IF EXISTS public.payment_transactions;
-- DROP INDEX IF EXISTS public.idx_notes_user_deleted_created;
-- DROP INDEX IF EXISTS public.idx_credit_ledger_user_created;
-- DROP INDEX IF EXISTS public.idx_credit_ledger_request_id;
-- DROP INDEX IF EXISTS public.idx_user_xp_active_streak;
-- DROP INDEX IF EXISTS public.idx_quizzes_user_created;
-- DROP INDEX IF EXISTS public.idx_flashcard_sets_user_created;
-- DROP INDEX IF EXISTS public.idx_mindmaps_user_created;
-- DROP INDEX IF EXISTS public.idx_weak_topics_user_note;
-- =====================================================================
