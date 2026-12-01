-- ==============================================================================
-- EliteLearnX: Master Quiz Supabase Persistence Migration
-- File: supabase/migrations/20261030143826_master_quiz_supabase_persistence.sql
-- ==============================================================================
-- Description: Creates production-grade, additive PostgreSQL tables for Master Quiz
-- room metadata and participant memberships in Supabase. Strictly enforces tenant isolation
-- via Row Level Security (RLS) while adhering to privacy mandates: ZERO participant
-- answers, question responses, scores, or accuracy metrics are stored permanently.
-- ==============================================================================

-- 1. Create master_quiz_rooms Table
CREATE TABLE IF NOT EXISTS public.master_quiz_rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_code TEXT UNIQUE NOT NULL,
    host_user_id TEXT NOT NULL,
    host_name TEXT,
    title TEXT NOT NULL,
    room_type TEXT NOT NULL DEFAULT 'instant',
    question_count INTEGER NOT NULL DEFAULT 25,
    scheduled_start_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'WAITING',
    note_ids JSONB DEFAULT '[]'::jsonb,
    source_note_titles JSONB DEFAULT '[]'::jsonb,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Create master_quiz_participants Table
CREATE TABLE IF NOT EXISTS public.master_quiz_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID REFERENCES public.master_quiz_rooms(id) ON DELETE CASCADE,
    room_code TEXT NOT NULL,
    user_id TEXT NOT NULL,
    display_name TEXT,
    joined_at TIMESTAMPTZ DEFAULT NOW(),
    status TEXT NOT NULL DEFAULT 'JOINED',
    CONSTRAINT uq_master_quiz_room_participant UNIQUE (room_code, user_id)
);

-- 3. Production Indexes for High-Performance Tenant Isolation & Queries
CREATE INDEX IF NOT EXISTS idx_master_quiz_rooms_host ON public.master_quiz_rooms(host_user_id);
CREATE INDEX IF NOT EXISTS idx_master_quiz_rooms_code ON public.master_quiz_rooms(room_code);
CREATE INDEX IF NOT EXISTS idx_master_quiz_rooms_created ON public.master_quiz_rooms(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_master_quiz_participants_user ON public.master_quiz_participants(user_id);
CREATE INDEX IF NOT EXISTS idx_master_quiz_participants_code ON public.master_quiz_participants(room_code);

-- 4. Enable Row Level Security (RLS)
ALTER TABLE public.master_quiz_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.master_quiz_participants ENABLE ROW LEVEL SECURITY;

-- 5. Row Level Security Policies for master_quiz_rooms
DROP POLICY IF EXISTS "Users can view rooms they created or joined" ON public.master_quiz_rooms;
CREATE POLICY "Users can view rooms they created or joined" ON public.master_quiz_rooms
    FOR SELECT
    USING (
        auth.uid()::text = host_user_id 
        OR room_code IN (
            SELECT room_code FROM public.master_quiz_participants 
            WHERE user_id = auth.uid()::text
        )
    );

DROP POLICY IF EXISTS "Hosts can insert rooms" ON public.master_quiz_rooms;
CREATE POLICY "Hosts can insert rooms" ON public.master_quiz_rooms
    FOR INSERT
    WITH CHECK (auth.uid()::text = host_user_id);

DROP POLICY IF EXISTS "Hosts can update their rooms" ON public.master_quiz_rooms;
CREATE POLICY "Hosts can update their rooms" ON public.master_quiz_rooms
    FOR UPDATE
    USING (auth.uid()::text = host_user_id);

-- 6. Row Level Security Policies for master_quiz_participants
DROP POLICY IF EXISTS "Users can view room participants for accessible rooms" ON public.master_quiz_participants;
CREATE POLICY "Users can view room participants for accessible rooms" ON public.master_quiz_participants
    FOR SELECT
    USING (
        auth.uid()::text = user_id
        OR room_code IN (
            SELECT room_code FROM public.master_quiz_rooms 
            WHERE host_user_id = auth.uid()::text
        )
    );

DROP POLICY IF EXISTS "Users can insert their own participation" ON public.master_quiz_participants;
CREATE POLICY "Users can insert their own participation" ON public.master_quiz_participants
    FOR INSERT
    WITH CHECK (auth.uid()::text = user_id);

DROP POLICY IF EXISTS "Users can update their own participation status" ON public.master_quiz_participants;
CREATE POLICY "Users can update their own participation status" ON public.master_quiz_participants
    FOR UPDATE
    USING (auth.uid()::text = user_id);
