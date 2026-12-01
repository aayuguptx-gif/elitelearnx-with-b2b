-- ============================================================================
-- EliteLearnX: Weak Point Explanations Table Schema & RLS Policies
-- ============================================================================

-- 1. Create weak_point_explanations table if not exists
CREATE TABLE IF NOT EXISTS public.weak_point_explanations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  weak_topic_id UUID NOT NULL UNIQUE REFERENCES public.weak_topics(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  explanation JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Create indexes for performance optimization
CREATE INDEX IF NOT EXISTS weak_point_explanations_weak_topic_id_idx ON public.weak_point_explanations(weak_topic_id);
CREATE INDEX IF NOT EXISTS weak_point_explanations_user_id_idx ON public.weak_point_explanations(user_id);

-- 3. Enable Row Level Security (RLS)
ALTER TABLE public.weak_point_explanations ENABLE ROW LEVEL SECURITY;

-- 4. RLS Policies
DROP POLICY IF EXISTS "Users can select their own weak point explanations" ON public.weak_point_explanations;
CREATE POLICY "Users can select their own weak point explanations" 
ON public.weak_point_explanations 
FOR SELECT 
USING (auth.uid() = user_id OR user_id = auth.uid());

DROP POLICY IF EXISTS "Users can insert their own weak point explanations" ON public.weak_point_explanations;
CREATE POLICY "Users can insert their own weak point explanations" 
ON public.weak_point_explanations 
FOR INSERT 
WITH CHECK (auth.uid() = user_id OR user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update their own weak point explanations" ON public.weak_point_explanations;
CREATE POLICY "Users can update their own weak point explanations" 
ON public.weak_point_explanations 
FOR UPDATE 
USING (auth.uid() = user_id OR user_id = auth.uid());

DROP POLICY IF EXISTS "Users can delete their own weak point explanations" ON public.weak_point_explanations;
CREATE POLICY "Users can delete their own weak point explanations" 
ON public.weak_point_explanations 
FOR DELETE 
USING (auth.uid() = user_id OR user_id = auth.uid());

-- 5. Optional Migration from legacy weak_topics explanation column
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 
    FROM information_schema.columns 
    WHERE table_schema = 'public' 
      AND table_name = 'weak_topics' 
      AND column_name = 'explanation'
  ) THEN
    INSERT INTO public.weak_point_explanations (weak_topic_id, user_id, explanation, created_at, updated_at)
    SELECT id, user_id, explanation, COALESCE(updated_at, created_at, NOW()), COALESCE(updated_at, NOW())
    FROM public.weak_topics
    WHERE explanation IS NOT NULL AND explanation != 'null'::jsonb
    ON CONFLICT (weak_topic_id) DO UPDATE SET
      explanation = EXCLUDED.explanation,
      updated_at = EXCLUDED.updated_at;
  END IF;
EXCEPTION WHEN OTHERS THEN
  -- Ignore migration errors if weak_topics table or column structure differs
END $$;
