-- ==============================================================================
-- EliteLearnX: Fix weak_point_explanations Table to Support String IDs
-- File: supabase/migrations/20261111_fix_weak_points_table.sql
-- ==============================================================================

DROP TABLE IF EXISTS public.weak_point_explanations CASCADE;

CREATE TABLE public.weak_point_explanations (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    weak_topic_id TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL,
    explanation JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_weak_point_explanations_topic ON public.weak_point_explanations(weak_topic_id);
CREATE INDEX IF NOT EXISTS idx_weak_point_explanations_user ON public.weak_point_explanations(user_id);

ALTER TABLE public.weak_point_explanations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public weak point explanations access"
ON public.weak_point_explanations
FOR ALL
USING (true)
WITH CHECK (true);
