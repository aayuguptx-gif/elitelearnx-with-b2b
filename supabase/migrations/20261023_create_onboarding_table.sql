-- ==============================================================================
-- EliteLearnX: Onboarding Dedicated Table Creation & Data Migration
-- ==============================================================================

-- 1. Create dedicated onboarding table
CREATE TABLE IF NOT EXISTS public.onboarding (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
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

-- Index for fast user_id lookups
CREATE INDEX IF NOT EXISTS idx_onboarding_user_id ON public.onboarding(user_id);

-- 2. Safely migrate any existing user onboarding data stored in metadata/columns
DO $$
BEGIN
    INSERT INTO public.onboarding (
        user_id,
        user_type,
        study_field,
        preferred_language,
        custom_language,
        preparation_goals,
        discovery_source,
        onboarding_completed
    )
    SELECT
        u.id AS user_id,
        COALESCE(u.metadata->>'userType', u.metadata->>'user_type') AS user_type,
        COALESCE(u.metadata->>'studyField', u.metadata->>'study_field') AS study_field,
        COALESCE(u.metadata->>'preferredLanguage', u.metadata->>'preferred_language') AS preferred_language,
        COALESCE(u.metadata->>'customLanguage', u.metadata->>'custom_language') AS custom_language,
        CASE 
            WHEN u.metadata->'preparationGoals' IS NOT NULL THEN u.metadata->'preparationGoals'
            WHEN u.metadata->'preparation_goals' IS NOT NULL THEN u.metadata->'preparation_goals'
            ELSE '[]'::jsonb
        END AS preparation_goals,
        COALESCE(u.metadata->>'discoverySource', u.metadata->>'discovery_source') AS discovery_source,
        COALESCE((u.metadata->>'onboardingCompleted')::boolean, true) AS onboarding_completed
    FROM public.users u
    WHERE u.id IS NOT NULL
      AND (u.metadata->>'onboardingCompleted' IS NOT NULL OR u.metadata->>'userType' IS NOT NULL)
    ON CONFLICT (user_id) DO NOTHING;
EXCEPTION
    WHEN OTHERS THEN
        RAISE NOTICE 'Data migration notice: %', SQLERRM;
END $$;

-- 3. Enable Row Level Security (RLS)
ALTER TABLE public.onboarding ENABLE ROW LEVEL SECURITY;

-- 4. Secure RLS Policies
DROP POLICY IF EXISTS "Users can view own onboarding record" ON public.onboarding;
CREATE POLICY "Users can view own onboarding record"
    ON public.onboarding FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own onboarding record" ON public.onboarding;
CREATE POLICY "Users can insert own onboarding record"
    ON public.onboarding FOR INSERT
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own onboarding record" ON public.onboarding;
CREATE POLICY "Users can update own onboarding record"
    ON public.onboarding FOR UPDATE
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own onboarding record" ON public.onboarding;
CREATE POLICY "Users can delete own onboarding record"
    ON public.onboarding FOR DELETE
    USING (auth.uid() = user_id);
