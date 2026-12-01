-- ==============================================================================
-- EliteLearnX: MVP Production Security Lockdown (Strict RLS & Tenant Isolation)
-- File: supabase/migrations/20261111_mvp_production_rls_lockdown.sql
-- ==============================================================================
-- Fixes Issue #2 (Supabase RLS Permissive Policies):
--   1. Drops ALL permissive USING (true) / WITH CHECK (true) policies across
--      every B2B, B2C, Master Quiz, and internal state table (system_configs).
--   2. Locks down `public.system_configs` (stores server_sessions, server_core_state,
--      server_notes_*) to `service_role` ONLY — zero `anon` or `authenticated` access.
--   3. Blocks unauthenticated (`anon`) reads/writes across all user & institute tables.
--   4. Enforces strict tenant-level isolation (`institute_id` JWT / verified membership)
--      on all `institute_*` tables via SECURITY DEFINER helpers (prevents 42P17 recursion).
--   5. Enforces strict owner-only isolation (`auth.uid()::text`) on B2C tables.
--
-- IMPORTANT: Run this entire script once in Supabase Dashboard -> SQL Editor.
-- ==============================================================================

-- 1. Enable RLS, drop all existing policies, and grant backend service_role bypass
DO $$
DECLARE
  tbl TEXT;
  pol RECORD;
  all_tables TEXT[] := ARRAY[
    -- Internal server state & config tables (backend service_role ONLY)
    'system_configs',
    'api_usage',
    'plans',
    'coupons',
    -- B2C user & study tables
    'users',
    'notes',
    'folders',
    'folder_items',
    'quizzes',
    'quiz_attempts',
    'mind_maps',
    'mindmaps',
    'flashcard_sets',
    'flashcard_decks',
    'flashcard_progress',
    'weak_topics',
    'weak_point_explanations',
    'canonical_weakpoint_explanations',
    'summary_audits',
    'subscriptions',
    'daily_checkins',
    'streak_restores',
    'learning_paths',
    'learning_path_courses',
    'learning_path_progress',
    'onboarding',
    'ai_teacher_chats',
    'bookmarks',
    'oral_test_sessions',
    'referrals',
    'revision_reminders',
    'revision_schedules',
    'user_xp',
    'xp_ledger',
    'credit_ledger',
    -- Master Quiz tables
    'master_quiz_rooms',
    'master_quiz_participants',
    'master_quiz_question_sets',
    -- B2B Multi-Tenant Institute tables
    'institutes',
    'institute_batches',
    'institute_members',
    'institute_folders',
    'institute_master_contents',
    'institute_assignments',
    'institute_student_progress',
    'institute_scheduled_exams',
    'institute_exam_attempts',
    'institute_notices',
    'institute_timetable',
    'institute_wallet_transactions'
  ];
BEGIN
  FOREACH tbl IN ARRAY all_tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) THEN
      -- Enable RLS strictly (denies anon & authenticated unless explicitly permitted)
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

      -- Drop ALL old permissive / conflicting policies on this table
      FOR pol IN
        SELECT policyname FROM pg_policies
        WHERE schemaname = 'public' AND tablename = tbl
      LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', pol.policyname, tbl);
      END LOOP;

      -- Backend Node.js server (supabaseAdmin / service_role) retains full access
      EXECUTE format(
        'CREATE POLICY "Backend service_role full access" ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);',
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- 2. Tenant Isolation Helpers (SECURITY DEFINER avoids infinite 42P17 RLS recursion)
CREATE OR REPLACE FUNCTION public.jwt_institute_id()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(
    COALESCE(
      auth.jwt() ->> 'institute_id',
      auth.jwt() -> 'app_metadata' ->> 'institute_id',
      auth.jwt() -> 'user_metadata' ->> 'institute_id',
      ''
    ),
    ''
  );
$$;

CREATE OR REPLACE FUNCTION public.is_institute_member(target_institute_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    auth.uid() IS NOT NULL
    AND target_institute_id IS NOT NULL
    AND (
      target_institute_id = public.jwt_institute_id()
      OR EXISTS (
        SELECT 1
        FROM public.institute_members m
        WHERE m.institute_id::text = target_institute_id
          AND m.user_id::text = auth.uid()::text
          AND m.status <> 'deleted'
      )
      OR EXISTS (
        SELECT 1
        FROM public.institutes i
        WHERE i.id::text = target_institute_id
          AND i.owner_user_id::text = auth.uid()::text
      )
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_institute_owner(target_institute_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (
    auth.uid() IS NOT NULL
    AND target_institute_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.institutes i
      WHERE i.id::text = target_institute_id
        AND i.owner_user_id::text = auth.uid()::text
    )
  );
$$;

REVOKE ALL ON FUNCTION public.jwt_institute_id() FROM anon;
GRANT EXECUTE ON FUNCTION public.jwt_institute_id() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_institute_member(TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_institute_member(TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_institute_owner(TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_institute_owner(TEXT) TO authenticated, service_role;

-- 3. Strict Tenant-Level Isolation on B2B Institute Tables (NO anon access)
DO $$
DECLARE
  tenant_tbl TEXT;
  tenant_shared_read_tables TEXT[] := ARRAY[
    'institute_batches',
    'institute_folders',
    'institute_master_contents',
    'institute_assignments',
    'institute_notices',
    'institute_timetable'
  ];
BEGIN
  -- Institutes: only owner or active member of that specific institute can SELECT
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'institutes') THEN
    CREATE POLICY "Tenant read own institute" ON public.institutes
      FOR SELECT TO authenticated
      USING (
        owner_user_id::text = auth.uid()::text
        OR public.is_institute_member(id::text)
      );
  END IF;

  -- Institute Members: read only own membership row or rows matching JWT institute_id (zero recursion)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'institute_members') THEN
    CREATE POLICY "Tenant read own institute members" ON public.institute_members
      FOR SELECT TO authenticated
      USING (
        user_id::text = auth.uid()::text
        OR (public.jwt_institute_id() IS NOT NULL AND institute_id::text = public.jwt_institute_id())
        OR public.is_institute_owner(institute_id::text)
      );
  END IF;

  -- Shared tenant curriculum/schedule tables: strictly scoped to matching institute_id
  FOREACH tenant_tbl IN ARRAY tenant_shared_read_tables LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = tenant_tbl) THEN
      EXECUTE format(
        'CREATE POLICY "Tenant strict read" ON public.%I FOR SELECT TO authenticated USING (public.is_institute_member(institute_id::text));',
        tenant_tbl
      );
    END IF;
  END LOOP;

  -- Student personal progress & exam attempts: student owns their row within their institute
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'institute_student_progress') THEN
    CREATE POLICY "Student own progress in tenant" ON public.institute_student_progress
      FOR SELECT TO authenticated
      USING (
        student_user_id::text = auth.uid()::text
        AND public.is_institute_member(institute_id::text)
      );
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'institute_exam_attempts') THEN
    CREATE POLICY "Student own exam attempts in tenant" ON public.institute_exam_attempts
      FOR SELECT TO authenticated
      USING (
        student_user_id::text = auth.uid()::text
        AND public.is_institute_member(institute_id::text)
      );
  END IF;

  -- Scheduled exams (contains question answers JSONB) & Prepaid wallet ledger:
  -- Only institute owner (plus backend service_role) can inspect directly; students get sanitized payloads via Express API
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'institute_scheduled_exams') THEN
    CREATE POLICY "Institute owner read scheduled exams" ON public.institute_scheduled_exams
      FOR SELECT TO authenticated
      USING (public.is_institute_owner(institute_id::text));
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'institute_wallet_transactions') THEN
    CREATE POLICY "Institute owner read wallet transactions" ON public.institute_wallet_transactions
      FOR SELECT TO authenticated
      USING (public.is_institute_owner(institute_id::text));
  END IF;
END $$;

-- 4. Strict Owner-Only Isolation for Authenticated B2C Users (NO anon access)
DO $$
DECLARE
  b2c_tbl TEXT;
  b2c_user_owned_tables TEXT[] := ARRAY[
    'notes',
    'folders',
    'quizzes',
    'quiz_attempts',
    'mind_maps',
    'mindmaps',
    'flashcard_sets',
    'flashcard_decks',
    'flashcard_progress',
    'weak_topics',
    'weak_point_explanations',
    'summary_audits',
    'subscriptions',
    'daily_checkins',
    'streak_restores',
    'learning_paths',
    'learning_path_progress',
    'onboarding',
    'ai_teacher_chats',
    'bookmarks',
    'oral_test_sessions',
    'revision_reminders',
    'revision_schedules',
    'user_xp',
    'xp_ledger',
    'credit_ledger'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'users') THEN
    CREATE POLICY "Users read own profile" ON public.users
      FOR SELECT TO authenticated
      USING (auth.uid()::text = id::text);
  END IF;

  FOREACH b2c_tbl IN ARRAY b2c_user_owned_tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = b2c_tbl AND column_name = 'user_id'
    ) THEN
      EXECUTE format(
        'CREATE POLICY "Users read own rows" ON public.%I FOR SELECT TO authenticated USING (auth.uid()::text = user_id::text);',
        b2c_tbl
      );
    END IF;
  END LOOP;

  -- Folder items inherit ownership from folders table (or user_id if present)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'folder_items') THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'folder_items' AND column_name = 'user_id') THEN
      CREATE POLICY "Users read own folder items" ON public.folder_items
        FOR SELECT TO authenticated
        USING (auth.uid()::text = user_id::text);
    ELSIF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'folder_items' AND column_name = 'folder_id')
      AND EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'folders') THEN
      CREATE POLICY "Users read own folder items via folder" ON public.folder_items
        FOR SELECT TO authenticated
        USING (
          EXISTS (
            SELECT 1 FROM public.folders f
            WHERE f.id::text = folder_items.folder_id::text
              AND f.user_id::text = auth.uid()::text
          )
        );
    END IF;
  END IF;

  -- Shared read-only catalog / canonical cache for authenticated users only (no anon)
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'canonical_weakpoint_explanations') THEN
    CREATE POLICY "Authenticated read canonical explanations" ON public.canonical_weakpoint_explanations
      FOR SELECT TO authenticated
      USING (true);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'learning_path_courses') THEN
    CREATE POLICY "Authenticated read learning path courses" ON public.learning_path_courses
      FOR SELECT TO authenticated
      USING (true);
  END IF;
END $$;
