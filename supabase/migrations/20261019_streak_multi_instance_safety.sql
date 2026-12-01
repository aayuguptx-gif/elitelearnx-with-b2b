-- ==============================================================================
-- EliteLearnX: Multi-Instance Streak, Restore & Daily Check-in Safety Migration
-- ==============================================================================

-- 1. Create daily_checkins Table with unique constraint on (user_id, checkin_date)
CREATE TABLE IF NOT EXISTS public.daily_checkins (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    checkin_date DATE NOT NULL,
    xp_awarded INTEGER NOT NULL DEFAULT 10,
    idempotency_key TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_user_daily_checkin UNIQUE (user_id, checkin_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_checkins_user_date ON public.daily_checkins(user_id, checkin_date);

-- 2. Create streak_restores Table for atomic monthly allowance tracking
CREATE TABLE IF NOT EXISTS public.streak_restores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    month_key TEXT NOT NULL,
    restored_streak INTEGER NOT NULL,
    idempotency_key TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_streak_restores_user_month ON public.streak_restores(user_id, month_key);

-- 3. Extend user_xp table to persist broken streak metadata and monthly restore counts
ALTER TABLE public.user_xp ADD COLUMN IF NOT EXISTS longest_streak INTEGER DEFAULT 1;
ALTER TABLE public.user_xp ADD COLUMN IF NOT EXISTS is_streak_broken BOOLEAN DEFAULT false;
ALTER TABLE public.user_xp ADD COLUMN IF NOT EXISTS broken_streak_count INTEGER DEFAULT 0;
ALTER TABLE public.user_xp ADD COLUMN IF NOT EXISTS restores_used_this_month INTEGER DEFAULT 0;
ALTER TABLE public.user_xp ADD COLUMN IF NOT EXISTS restore_month_key TEXT;
ALTER TABLE public.user_xp ADD COLUMN IF NOT EXISTS last_checkin_date DATE;

-- 4. Extend xp_ledger with unique idempotency support
ALTER TABLE public.xp_ledger ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_xp_ledger_idempotency ON public.xp_ledger(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

-- 5. Atomic PostgreSQL Function: perform_daily_checkin
-- Guarantees atomic insertion into daily_checkins, user_xp increment, and xp_ledger log within a single transaction
CREATE OR REPLACE FUNCTION public.perform_daily_checkin(
    p_user_id UUID,
    p_checkin_date DATE,
    p_xp_amount INTEGER DEFAULT 10,
    p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_existing_id UUID;
    v_new_total_xp INTEGER;
    v_new_today_xp INTEGER;
    v_current_streak INTEGER;
    v_longest_streak INTEGER;
BEGIN
    -- Check if already checked in
    SELECT id INTO v_existing_id
    FROM public.daily_checkins
    WHERE user_id = p_user_id AND checkin_date = p_checkin_date;

    IF v_existing_id IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', false,
            'already_checked_in', true,
            'message', 'Already checked in today'
        );
    END IF;

    -- Atomic insert into daily_checkins with unique violation trap
    BEGIN
        INSERT INTO public.daily_checkins (user_id, checkin_date, xp_awarded, idempotency_key)
        VALUES (p_user_id, p_checkin_date, p_xp_amount, p_idempotency_key);
    EXCEPTION WHEN unique_violation THEN
        RETURN jsonb_build_object(
            'success', false,
            'already_checked_in', true,
            'message', 'Already checked in today'
        );
    END;

    -- Atomically update or create user_xp row
    INSERT INTO public.user_xp (user_id, total_xp, today_xp, last_active_date, last_checkin_date, streak, longest_streak)
    VALUES (p_user_id, p_xp_amount, p_xp_amount, p_checkin_date, p_checkin_date, 1, 1)
    ON CONFLICT (user_id) DO UPDATE SET
        total_xp = public.user_xp.total_xp + p_xp_amount,
        today_xp = CASE 
            WHEN public.user_xp.last_active_date = p_checkin_date THEN public.user_xp.today_xp + p_xp_amount
            ELSE p_xp_amount
        END,
        last_checkin_date = p_checkin_date,
        last_active_date = p_checkin_date,
        updated_at = NOW()
    RETURNING total_xp, today_xp, streak, longest_streak INTO v_new_total_xp, v_new_today_xp, v_current_streak, v_longest_streak;

    -- Atomically record into xp_ledger
    INSERT INTO public.xp_ledger (user_id, amount, reason, source_type, idempotency_key)
    VALUES (p_user_id, p_xp_amount, 'Daily Study Check-in: ' || p_checkin_date::text, 'daily_checkin', p_idempotency_key);

    RETURN jsonb_build_object(
        'success', true,
        'xp_awarded', p_xp_amount,
        'total_xp', v_new_total_xp,
        'today_xp', v_new_today_xp,
        'streak', v_current_streak,
        'longest_streak', v_longest_streak
    );
END;
$$;
