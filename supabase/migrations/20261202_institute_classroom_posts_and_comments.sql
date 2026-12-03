-- ============================================================================
-- ELITELEARNX — INSTITUTE BATCH CLASSROOM POSTS & DOUBT COMMENTS
-- Google Classroom-style subject-wise materials, assignments & class comments.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.institute_classroom_posts (
  id TEXT PRIMARY KEY,
  institute_id TEXT NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  batch_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  post_type TEXT NOT NULL DEFAULT 'material' CHECK (post_type IN ('material', 'assignment', 'announcement')),
  title TEXT NOT NULL,
  body_text TEXT NOT NULL DEFAULT '',
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  links JSONB NOT NULL DEFAULT '[]'::jsonb,
  due_date TIMESTAMPTZ,
  is_pinned BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'draft', 'archived')),
  created_by_user_id TEXT NOT NULL,
  created_by_name TEXT NOT NULL DEFAULT '',
  created_by_role TEXT NOT NULL DEFAULT 'teacher',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_classroom_posts_inst_batch_status
  ON public.institute_classroom_posts(institute_id, batch_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_classroom_posts_inst_subject
  ON public.institute_classroom_posts(institute_id, subject);

CREATE TABLE IF NOT EXISTS public.institute_classroom_comments (
  id TEXT PRIMARY KEY,
  institute_id TEXT NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  post_id TEXT NOT NULL REFERENCES public.institute_classroom_posts(id) ON DELETE CASCADE,
  batch_id TEXT NOT NULL,
  author_user_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_classroom_comments_post_created
  ON public.institute_classroom_comments(post_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_classroom_comments_inst_batch
  ON public.institute_classroom_comments(institute_id, batch_id);

-- Lock down direct anon access; backend service_role handles authorized requests
ALTER TABLE public.institute_classroom_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_classroom_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Backend service_role full access" ON public.institute_classroom_posts;
CREATE POLICY "Backend service_role full access"
  ON public.institute_classroom_posts
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Backend service_role full access" ON public.institute_classroom_comments;
CREATE POLICY "Backend service_role full access"
  ON public.institute_classroom_comments
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);
