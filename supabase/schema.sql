-- ====================================================
-- SUPABASE COMPLETE SCHEMA - ELITELEARNX (ALL TABLES)
-- ====================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. users Table
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    name TEXT,
    tier TEXT DEFAULT 'Free',
    credits_remaining INTEGER DEFAULT 0,
    is_suspended BOOLEAN DEFAULT FALSE,
    is_disabled BOOLEAN DEFAULT FALSE,
    role_type VARCHAR(50) DEFAULT 'normal_user',
    affiliation VARCHAR(100) DEFAULT 'B2C',
    access_level VARCHAR(50) DEFAULT 'full_access',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 1b. onboarding Table
CREATE TABLE IF NOT EXISTS onboarding (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    user_type TEXT,
    study_field TEXT,
    preferred_language TEXT,
    custom_language TEXT,
    preparation_goals JSONB DEFAULT '[]'::jsonb,
    discovery_source TEXT,
    onboarding_completed BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- 2. notes Table
CREATE TABLE IF NOT EXISTS notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    youtube_url TEXT,
    title TEXT,
    transcript TEXT,
    pass1_content TEXT,
    pass2_content TEXT,
    language TEXT,
    is_deleted BOOLEAN DEFAULT FALSE,
    is_public BOOLEAN DEFAULT FALSE,
    share_id TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. quizzes Table
CREATE TABLE IF NOT EXISTS quizzes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    note_id UUID REFERENCES notes(id) ON DELETE SET NULL,
    title TEXT,
    questions_json JSONB,
    score INTEGER,
    accuracy INTEGER,
    last_attempted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. quiz_attempts Table
CREATE TABLE IF NOT EXISTS quiz_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    quiz_id UUID REFERENCES quizzes(id) ON DELETE CASCADE,
    note_id UUID REFERENCES notes(id) ON DELETE SET NULL,
    score INTEGER NOT NULL,
    total_questions INTEGER NOT NULL,
    accuracy INTEGER,
    answers_json JSONB DEFAULT '[]'::jsonb,
    completed_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. mindmaps Table
CREATE TABLE IF NOT EXISTS mindmaps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    note_id UUID REFERENCES notes(id) ON DELETE SET NULL,
    title TEXT,
    mindmap_json JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. flashcard_sets Table
CREATE TABLE IF NOT EXISTS flashcard_sets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    note_id UUID REFERENCES notes(id) ON DELETE SET NULL,
    title TEXT,
    cards_json JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. flashcard_progress Table
CREATE TABLE IF NOT EXISTS flashcard_progress (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    set_id UUID REFERENCES flashcard_sets(id) ON DELETE CASCADE,
    card_index INTEGER NOT NULL,
    status TEXT DEFAULT 'learning', -- 'learning', 'mastered', 'review'
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. credit_ledger Table
CREATE TABLE IF NOT EXISTS credit_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    amount INTEGER,
    type TEXT,
    description TEXT,
    feature_type TEXT,
    source_type TEXT,
    resource_id UUID,
    resource_title TEXT,
    generation_mode TEXT,
    video_duration_minutes INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 9. subscriptions Table
CREATE TABLE IF NOT EXISTS subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    plan TEXT,
    status TEXT,
    start_date TIMESTAMPTZ,
    end_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. api_usage Table
CREATE TABLE IF NOT EXISTS api_usage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    feature TEXT,
    provider TEXT,
    model TEXT,
    input_tokens INTEGER,
    output_tokens INTEGER,
    estimated_cost NUMERIC(12,6),
    status TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 11. referrals Table
CREATE TABLE IF NOT EXISTS referrals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    referrer_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    referred_user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    reward_credits INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 12. summary_audits Table
CREATE TABLE IF NOT EXISTS summary_audits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    note_id TEXT,
    note_title TEXT,
    summary_text TEXT NOT NULL,
    input_method TEXT DEFAULT 'text',
    overall_score INTEGER NOT NULL,
    concept_accuracy INTEGER,
    coverage INTEGER,
    memory_recall INTEGER,
    explanation_quality INTEGER,
    terminology_usage INTEGER,
    mastered_concepts JSONB DEFAULT '[]'::jsonb,
    missing_topics JSONB DEFAULT '[]'::jsonb,
    wrong_topics JSONB DEFAULT '[]'::jsonb,
    strengths JSONB DEFAULT '[]'::jsonb,
    weaknesses JSONB DEFAULT '[]'::jsonb,
    opportunities JSONB DEFAULT '[]'::jsonb,
    threats JSONB DEFAULT '[]'::jsonb,
    remediation_explanations JSONB DEFAULT '[]'::jsonb,
    exam_readiness TEXT,
    revision_plan JSONB DEFAULT '{}'::jsonb,
    memory_retention TEXT,
    recommended_practice JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 13. oral_test_sessions Table
CREATE TABLE IF NOT EXISTS oral_test_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    note_ids JSONB DEFAULT '[]'::jsonb,
    difficulty TEXT,
    language TEXT,
    score INTEGER,
    total_questions INTEGER,
    accuracy NUMERIC,
    report JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 14. user_xp Table
CREATE TABLE IF NOT EXISTS user_xp (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    total_xp INTEGER DEFAULT 0,
    today_xp INTEGER DEFAULT 0,
    level INTEGER DEFAULT 1,
    streak INTEGER DEFAULT 1,
    longest_streak INTEGER DEFAULT 1,
    last_active_date DATE DEFAULT CURRENT_DATE,
    is_streak_broken BOOLEAN DEFAULT false,
    broken_streak_count INTEGER DEFAULT 0,
    restores_used_this_month INTEGER DEFAULT 0,
    restore_month_key TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 15. xp_ledger Table
CREATE TABLE IF NOT EXISTS xp_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    amount INTEGER NOT NULL,
    reason TEXT,
    source_type TEXT,
    source_id UUID,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 16. revision_reminders Table
CREATE TABLE IF NOT EXISTS revision_reminders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    note_id UUID NOT NULL,
    note_title TEXT NOT NULL,
    due_date TIMESTAMPTZ NOT NULL,
    schedule_day INTEGER NOT NULL,
    status TEXT DEFAULT 'pending',
    completed_at TIMESTAMPTZ,
    xp_awarded INTEGER DEFAULT 0,
    is_test_reminder BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_reminder_note_day UNIQUE (note_id, schedule_day)
);

-- 17. weak_topics Table
CREATE TABLE IF NOT EXISTS weak_topics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    note_id UUID,
    note_title TEXT,
    source_type TEXT NOT NULL,
    source_id UUID,
    topic TEXT NOT NULL,
    parent_concept TEXT,
    question_or_card_text TEXT,
    correct_answer TEXT,
    user_answer TEXT,
    weakness_reason TEXT,
    difficulty TEXT DEFAULT 'medium',
    attempt_count INTEGER DEFAULT 0,
    wrong_count INTEGER DEFAULT 1,
    correct_count INTEGER DEFAULT 0,
    consecutive_correct INTEGER DEFAULT 0,
    mastery_score INTEGER DEFAULT 50,
    status TEXT DEFAULT 'at_risk',
    mastered BOOLEAN DEFAULT false,
    free_practice_used BOOLEAN DEFAULT false,
    last_wrong_at TIMESTAMPTZ DEFAULT NOW(),
    last_practiced_at TIMESTAMPTZ,
    last_attempt_id TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 18. ai_teacher_chats Table
CREATE TABLE IF NOT EXISTS ai_teacher_chats (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    session_id TEXT,
    title TEXT,
    mode TEXT DEFAULT 'general',
    language TEXT DEFAULT 'English',
    messages_json JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 19. bookmarks Table
CREATE TABLE IF NOT EXISTS bookmarks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    resource_type TEXT NOT NULL,
    resource_id UUID NOT NULL,
    title TEXT NOT NULL,
    thumbnail TEXT,
    source_type TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_user_resource UNIQUE (user_id, resource_type, resource_id)
);

-- 20. daily_checkins Table (Multi-instance safe with DB unique constraint)
CREATE TABLE IF NOT EXISTS daily_checkins (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    checkin_date DATE NOT NULL,
    xp_awarded INTEGER DEFAULT 10,
    idempotency_key TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_user_daily_checkin UNIQUE (user_id, checkin_date)
);

-- 21. canonical_weakpoint_explanations Table (Shared AI Explanations for Quizzes & Flashcards)
CREATE TABLE IF NOT EXISTS canonical_weakpoint_explanations (
    canonical_key VARCHAR(64) PRIMARY KEY,
    source_type VARCHAR(32) NOT NULL,
    topic TEXT NOT NULL,
    question_text TEXT,
    correct_answer TEXT,
    explanation JSONB NOT NULL,
    hit_count INTEGER DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_user_daily_checkin UNIQUE (user_id, checkin_date)
);

-- 21. streak_restores Table (Authoritative monthly restores)
CREATE TABLE IF NOT EXISTS streak_restores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    month_key TEXT NOT NULL,
    restored_streak INTEGER NOT NULL,
    idempotency_key TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- RPC for Atomic Daily Check-in
CREATE OR REPLACE FUNCTION fn_atomic_daily_checkin(
    p_user_id UUID,
    p_checkin_date DATE,
    p_idempotency_key TEXT
) RETURNS TABLE (success BOOLEAN, message TEXT) AS $$
BEGIN
    INSERT INTO daily_checkins (user_id, checkin_date, xp_awarded, idempotency_key)
    VALUES (p_user_id, p_checkin_date, 10, p_idempotency_key)
    ON CONFLICT (user_id, checkin_date) DO NOTHING;

    IF NOT FOUND THEN
        RETURN QUERY SELECT FALSE, 'Already checked in';
        RETURN;
    END IF;

    UPDATE user_xp 
    SET total_xp = total_xp + 10,
        today_xp = today_xp + 10
    WHERE user_id = p_user_id;

    INSERT INTO xp_ledger (user_id, amount, reason, source_type, created_at)
    VALUES (p_user_id, 10, 'Daily Study Check-in: ' || p_checkin_date::TEXT, 'daily_checkin', NOW());

    RETURN QUERY SELECT TRUE, 'Check-in successful';
END;
$$ LANGUAGE plpgsql;

-- RPC for Atomic Streak Restore
CREATE OR REPLACE FUNCTION fn_atomic_restore_streak(
    p_user_id UUID,
    p_month_key TEXT,
    p_idempotency_key TEXT
) RETURNS TABLE (success BOOLEAN, message TEXT) AS $$
DECLARE
    v_used INTEGER;
    v_current_month TEXT;
    v_is_broken BOOLEAN;
    v_broken_count INTEGER;
BEGIN
    SELECT restores_used_this_month, restore_month_key, is_streak_broken, broken_streak_count
    INTO v_used, v_current_month, v_is_broken, v_broken_count
    FROM user_xp WHERE user_id = p_user_id FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY SELECT FALSE, 'User XP record not found';
        RETURN;
    END IF;

    IF NOT COALESCE(v_is_broken, FALSE) THEN
        RETURN QUERY SELECT FALSE, 'No broken streak to restore.';
        RETURN;
    END IF;

    IF p_idempotency_key IS NOT NULL AND p_idempotency_key != '' AND p_idempotency_key != 'default' THEN
        IF EXISTS (SELECT 1 FROM streak_restores WHERE user_id = p_user_id AND idempotency_key = p_idempotency_key) THEN
            RETURN QUERY SELECT TRUE, 'Streak already restored with this idempotency key';
            RETURN;
        END IF;
    END IF;

    -- Handle month rollover correctly
    IF v_current_month IS NULL OR v_current_month != p_month_key THEN
        v_used := 0;
        v_current_month := p_month_key;
    END IF;

    IF v_used >= 2 THEN
        RETURN QUERY SELECT FALSE, 'Monthly restore limit reached';
        RETURN;
    END IF;

    UPDATE user_xp 
    SET restores_used_this_month = v_used + 1,
        restore_month_key = p_month_key,
        streak = GREATEST(COALESCE(v_broken_count, streak + 1), 1),
        is_streak_broken = FALSE
    WHERE user_id = p_user_id;

    INSERT INTO streak_restores (user_id, month_key, restored_streak, idempotency_key)
    VALUES (p_user_id, p_month_key, GREATEST(COALESCE(v_broken_count, 1), 1), p_idempotency_key);

    RETURN QUERY SELECT TRUE, 'Restore successful';
END;
$$ LANGUAGE plpgsql;

-- Enable RLS and Least-Privilege Policies
ALTER TABLE user_xp ENABLE ROW LEVEL SECURITY;
ALTER TABLE xp_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE streak_restores ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own user_xp" ON user_xp FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can read own xp_ledger" ON xp_ledger FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can read own daily_checkins" ON daily_checkins FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can read own streak_restores" ON streak_restores FOR SELECT USING (auth.uid() = user_id);
