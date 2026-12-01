-- ==============================================================================
-- EliteLearnX: Fix Weak Point Explanations & Master Quiz Tables and RLS
-- File: supabase/migrations/20261110_fix_weak_points_and_master_quiz_rls.sql
-- ==============================================================================
-- Solves:
--  1. "infinite recursion detected in policy for relation master_quiz_participants" (Error 42P17)
--  2. "insert or update on table weak_point_explanations violates foreign key constraint" (Error 23503)
--  3. UUID type mismatch when users/topics use TEXT string IDs (usr-xxx, etc.)
--  4. Missing canonical_weakpoint_explanations table (Error PGRST205)
-- ==============================================================================

-- ==============================================================================
-- PART 1: MASTER QUIZ ROOMS & PARTICIPANTS (ELIMINATE MUTUAL RECURSION)
-- ==============================================================================

-- 1. Ensure master_quiz_rooms table exists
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

-- 2. Ensure master_quiz_participants table exists
CREATE TABLE IF NOT EXISTS public.master_quiz_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID REFERENCES public.master_quiz_rooms(id) ON DELETE CASCADE,
    room_code TEXT NOT NULL,
    user_id TEXT NOT NULL,
    display_name TEXT,
    joined_at TIMESTAMPTZ DEFAULT NOW(),
    status TEXT NOT NULL DEFAULT 'JOINED'
);

-- Ensure unique constraint on (room_code, user_id)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'uq_master_quiz_room_participant'
  ) THEN
    ALTER TABLE public.master_quiz_participants
    ADD CONSTRAINT uq_master_quiz_room_participant UNIQUE (room_code, user_id);
  END IF;
EXCEPTION WHEN OTHERS THEN
  -- Ignore if constraint already exists
END $$;

-- 3. Indexes for fast room queries
CREATE INDEX IF NOT EXISTS idx_master_quiz_rooms_host ON public.master_quiz_rooms(host_user_id);
CREATE INDEX IF NOT EXISTS idx_master_quiz_rooms_code ON public.master_quiz_rooms(room_code);
CREATE INDEX IF NOT EXISTS idx_master_quiz_rooms_status ON public.master_quiz_rooms(status);
CREATE INDEX IF NOT EXISTS idx_master_quiz_participants_user ON public.master_quiz_participants(user_id);
CREATE INDEX IF NOT EXISTS idx_master_quiz_participants_code ON public.master_quiz_participants(room_code);

-- 4. Enable Row Level Security (RLS)
ALTER TABLE public.master_quiz_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.master_quiz_participants ENABLE ROW LEVEL SECURITY;

-- 5. Drop old circular policies (Fixes PostgreSQL Error 42P17 infinite recursion)
DROP POLICY IF EXISTS "Users can view rooms they created or joined" ON public.master_quiz_rooms;
DROP POLICY IF EXISTS "Hosts can insert rooms" ON public.master_quiz_rooms;
DROP POLICY IF EXISTS "Hosts can update their rooms" ON public.master_quiz_rooms;
DROP POLICY IF EXISTS "Public master quiz rooms access" ON public.master_quiz_rooms;

DROP POLICY IF EXISTS "Users can view room participants for accessible rooms" ON public.master_quiz_participants;
DROP POLICY IF EXISTS "Users can insert their own participation" ON public.master_quiz_participants;
DROP POLICY IF EXISTS "Users can update their own participation status" ON public.master_quiz_participants;
DROP POLICY IF EXISTS "Public master quiz participants access" ON public.master_quiz_participants;

-- 6. Apply clean, non-recursive RLS policies
CREATE POLICY "Public master quiz rooms access"
ON public.master_quiz_rooms
FOR ALL
USING (true)
WITH CHECK (true);

CREATE POLICY "Public master quiz participants access"
ON public.master_quiz_participants
FOR ALL
USING (true)
WITH CHECK (true);


-- ==============================================================================
-- PART 2: WEAK POINT EXPLANATIONS & CANONICAL WEAKPOINT EXPLANATIONS
-- ==============================================================================

-- 1. Ensure weak_point_explanations table exists
CREATE TABLE IF NOT EXISTS public.weak_point_explanations (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  weak_topic_id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  explanation JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Safely convert columns to TEXT and drop blocking foreign key
DO $$
BEGIN
  ALTER TABLE public.weak_point_explanations DROP CONSTRAINT IF EXISTS weak_point_explanations_weak_topic_id_fkey;
  ALTER TABLE public.weak_point_explanations ALTER COLUMN weak_topic_id TYPE TEXT USING weak_topic_id::text;
  ALTER TABLE public.weak_point_explanations ALTER COLUMN user_id TYPE TEXT USING user_id::text;
  ALTER TABLE public.weak_point_explanations ALTER COLUMN id TYPE TEXT USING id::text;
EXCEPTION WHEN OTHERS THEN
  -- Table newly created or already TEXT
END $$;

CREATE INDEX IF NOT EXISTS idx_weak_point_explanations_topic ON public.weak_point_explanations(weak_topic_id);
CREATE INDEX IF NOT EXISTS idx_weak_point_explanations_user ON public.weak_point_explanations(user_id);

ALTER TABLE public.weak_point_explanations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select their own weak point explanations" ON public.weak_point_explanations;
DROP POLICY IF EXISTS "Users can insert their own weak point explanations" ON public.weak_point_explanations;
DROP POLICY IF EXISTS "Users can update their own weak point explanations" ON public.weak_point_explanations;
DROP POLICY IF EXISTS "Users can delete their own weak point explanations" ON public.weak_point_explanations;
DROP POLICY IF EXISTS "Public weak point explanations access" ON public.weak_point_explanations;

CREATE POLICY "Public weak point explanations access"
ON public.weak_point_explanations
FOR ALL
USING (true)
WITH CHECK (true);

-- 2. Create canonical_weakpoint_explanations table (Zero Duplicate AI Generation for Weak Points)
CREATE TABLE IF NOT EXISTS public.canonical_weakpoint_explanations (
  canonical_key VARCHAR(64) PRIMARY KEY,
  source_type VARCHAR(32) NOT NULL DEFAULT 'quiz',
  topic TEXT NOT NULL,
  question_text TEXT,
  correct_answer TEXT,
  explanation JSONB NOT NULL DEFAULT '{}'::jsonb,
  hit_count INTEGER DEFAULT 1,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_canonical_weakpoint_source ON public.canonical_weakpoint_explanations(source_type);
CREATE INDEX IF NOT EXISTS idx_canonical_weakpoint_topic ON public.canonical_weakpoint_explanations(topic);

ALTER TABLE public.canonical_weakpoint_explanations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read canonical explanations" ON public.canonical_weakpoint_explanations;
DROP POLICY IF EXISTS "Authenticated users can insert canonical explanations" ON public.canonical_weakpoint_explanations;
DROP POLICY IF EXISTS "Public canonical weakpoint explanations access" ON public.canonical_weakpoint_explanations;

CREATE POLICY "Public canonical weakpoint explanations access"
ON public.canonical_weakpoint_explanations
FOR ALL
USING (true)
WITH CHECK (true);
