-- ==============================================================================
-- Migration: Canonical Weak Point Explanations Cache for Quizzes & Flashcards
-- Date: 2026-11-08
-- Purpose: Deduplicates AI "Explain with AI" generation calls across all students
--          in an Institute (or globally) for identical Quiz & Flashcard items.
--          First student triggers generation; all subsequent students receive
--          the cached canonical explanation instantly with 0 additional AI calls.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.canonical_weakpoint_explanations (
    canonical_key VARCHAR(64) PRIMARY KEY,
    source_type VARCHAR(32) NOT NULL, -- 'quiz' or 'flashcard'
    topic TEXT NOT NULL,
    question_text TEXT,
    correct_answer TEXT,
    explanation JSONB NOT NULL,
    hit_count INTEGER DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for source type queries and monitoring
CREATE INDEX IF NOT EXISTS idx_canonical_weakpoint_source 
ON public.canonical_weakpoint_explanations(source_type);

CREATE INDEX IF NOT EXISTS idx_canonical_weakpoint_topic 
ON public.canonical_weakpoint_explanations(topic);

-- Enable RLS
ALTER TABLE public.canonical_weakpoint_explanations ENABLE ROW LEVEL SECURITY;

-- Read policy: All active authenticated students and staff can read canonical explanations
DROP POLICY IF EXISTS "Anyone can read canonical explanations" ON public.canonical_weakpoint_explanations;
CREATE POLICY "Anyone can read canonical explanations" 
ON public.canonical_weakpoint_explanations 
FOR SELECT 
USING (true);

-- Insert/Update policy: Authenticated service / users can populate canonical items
DROP POLICY IF EXISTS "Authenticated users can insert canonical explanations" ON public.canonical_weakpoint_explanations;
CREATE POLICY "Authenticated users can insert canonical explanations" 
ON public.canonical_weakpoint_explanations 
FOR ALL 
USING (true)
WITH CHECK (true);

COMMENT ON TABLE public.canonical_weakpoint_explanations IS 'Shared canonical AI explanations for Quiz Assessments and Flashcards across students';
COMMENT ON COLUMN public.canonical_weakpoint_explanations.canonical_key IS 'SHA-256 hash of normalized source_type + question_text + correct_answer';
COMMENT ON COLUMN public.canonical_weakpoint_explanations.hit_count IS 'Total number of students served by this single AI explanation';
