-- ============================================================================
-- ELITELEARNX — PHASE 2 B2B INSTITUTE MODE DATABASE SCHEMA & RLS MIGRATION
-- Compatible with all ID formats (String prefixes: inst-, mem-, bat-, mc-, etc.)
-- Complete support for:
--  1. Canonical Master Content (1 Note = 0 duplicate AI calls for 1,000s of students)
--  2. Full Test Maker / Exam Attempt Reports & Weakpoint Analytics
--  3. Institute Onboarding, Custom Branding, & Super Admin Approve / Reject Lifecycle
--  4. Cascading Deletions and Unassign Operations
-- ============================================================================

-- 1. Institutes Tenant Configuration Table
CREATE TABLE IF NOT EXISTS public.institutes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL DEFAULT 'coaching',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'suspended')),
  is_verified BOOLEAN NOT NULL DEFAULT false,
  owner_user_id TEXT NOT NULL,
  owner_name TEXT,
  contact_email TEXT NOT NULL,
  contact_phone TEXT,
  city TEXT,
  state TEXT,
  branding JSONB NOT NULL DEFAULT '{"primaryColor": "#7C4DEF", "secondaryColor": "#6337D6", "logoUrl": "", "tagline": ""}'::jsonb,
  pricing JSONB NOT NULL DEFAULT '{"billingBasis": "active_enrolled", "pricePerStudentPerMonthInr": 200, "allowStudentB2cGeneration": false}'::jsonb,
  onboarding JSONB NOT NULL DEFAULT '{}'::jsonb,
  onboarding_completed BOOLEAN NOT NULL DEFAULT false,
  feature_flags JSONB NOT NULL DEFAULT '{"enableAiNotes": true, "enableHandwrittenNotes": true, "enableTestMaker": true, "enableMasterQuiz": true, "enableMindMaps": true, "enableFlashcards": true}'::jsonb,
  default_student_password TEXT NOT NULL DEFAULT '',
  default_teacher_password TEXT NOT NULL DEFAULT '',
  wallet_balance_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  seat_limit INTEGER NOT NULL DEFAULT 500 CHECK (seat_limit > 0),
  allow_student_b2c_generation BOOLEAN NOT NULL DEFAULT false,
  rejection_reason TEXT,
  approved_at TIMESTAMPTZ,
  approved_by TEXT,
  rejected_at TIMESTAMPTZ,
  rejected_by TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institutes_owner ON public.institutes(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_institutes_code ON public.institutes(code);
CREATE INDEX IF NOT EXISTS idx_institutes_status ON public.institutes(status);

-- 2. Institute Batches / Classes
CREATE TABLE IF NOT EXISTS public.institute_batches (
  id TEXT PRIMARY KEY,
  institute_id TEXT NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT,
  grade_or_course TEXT,
  subject TEXT,
  academic_year TEXT NOT NULL DEFAULT '2026-27',
  schedule_summary TEXT,
  teacher_ids TEXT[] NOT NULL DEFAULT '{}',
  student_count INTEGER NOT NULL DEFAULT 0,
  min_students_to_activate INTEGER NOT NULL DEFAULT 20,
  archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institute_batches_inst ON public.institute_batches(institute_id, archived);

-- 3. Institute Members (Admin, Teacher, Institute Student)
CREATE TABLE IF NOT EXISTS public.institute_members (
  id TEXT PRIMARY KEY,
  institute_id TEXT NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('institute_admin', 'teacher', 'institute_student')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived', 'deleted')),
  login_id TEXT NOT NULL,
  roll_number TEXT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  parent_phone TEXT,
  batch_ids TEXT[] NOT NULL DEFAULT '{}',
  folder_ids TEXT[] NOT NULL DEFAULT '{}',
  plan_duration_months INTEGER,
  must_reset_password BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institute_members_inst_role ON public.institute_members(institute_id, role, status);
CREATE INDEX IF NOT EXISTS idx_institute_members_user ON public.institute_members(user_id);
CREATE INDEX IF NOT EXISTS idx_institute_members_login_id ON public.institute_members(login_id);

-- 4. Institute Subject & Chapter Folders
CREATE TABLE IF NOT EXISTS public.institute_folders (
  id TEXT PRIMARY KEY,
  institute_id TEXT NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  subject TEXT,
  parent_folder_id TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institute_folders_inst ON public.institute_folders(institute_id);

-- 5. Institute Master Contents (Canonical Shared AI Material Engine)
CREATE TABLE IF NOT EXISTS public.institute_master_contents (
  id TEXT PRIMARY KEY,
  institute_id TEXT NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  folder_id TEXT,
  title TEXT NOT NULL,
  subject TEXT,
  topic TEXT,
  language TEXT NOT NULL DEFAULT 'English',
  content_type TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  version_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_note_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'draft')),
  ai_generation_count INTEGER NOT NULL DEFAULT 1,
  credits_charged INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institute_master_contents_inst ON public.institute_master_contents(institute_id, content_type, status);

-- 6. Institute Batch Content Assignments (Links canonical notes to batches)
CREATE TABLE IF NOT EXISTS public.institute_assignments (
  id TEXT PRIMARY KEY,
  institute_id TEXT NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  master_content_id TEXT NOT NULL,
  master_content_version INTEGER NOT NULL DEFAULT 1,
  batch_ids TEXT[] NOT NULL DEFAULT '{}',
  student_user_ids TEXT[] NOT NULL DEFAULT '{}',
  due_date TIMESTAMPTZ,
  instructions TEXT,
  published BOOLEAN NOT NULL DEFAULT true,
  assigned_by TEXT,
  assigned_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institute_assignments_inst ON public.institute_assignments(institute_id, published);
CREATE INDEX IF NOT EXISTS idx_institute_assignments_content ON public.institute_assignments(master_content_id);

-- 7. Institute Student Progress & Private Annotations
CREATE TABLE IF NOT EXISTS public.institute_student_progress (
  id TEXT PRIMARY KEY,
  institute_id TEXT NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  assignment_id TEXT NOT NULL,
  master_content_id TEXT NOT NULL,
  student_user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'completed')),
  progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  personal_notes TEXT NOT NULL DEFAULT '',
  added_to_workspace BOOLEAN NOT NULL DEFAULT false,
  last_accessed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_institute_student_progress_student ON public.institute_student_progress(student_user_id, institute_id);

-- 8. Scheduled Exams & Question Papers
CREATE TABLE IF NOT EXISTS public.institute_scheduled_exams (
  id TEXT PRIMARY KEY,
  institute_id TEXT NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  subject TEXT,
  total_marks INTEGER NOT NULL DEFAULT 100,
  duration_minutes INTEGER NOT NULL DEFAULT 60,
  deadline_at TIMESTAMPTZ,
  questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  batch_ids TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'scheduled',
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institute_scheduled_exams_inst ON public.institute_scheduled_exams(institute_id, status);

-- 9. Student Exam Attempts & Full Test Reports
CREATE TABLE IF NOT EXISTS public.institute_exam_attempts (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL REFERENCES public.institute_scheduled_exams(id) ON DELETE CASCADE,
  institute_id TEXT NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  student_user_id TEXT NOT NULL,
  student_name TEXT,
  login_id TEXT,
  score INTEGER DEFAULT 0,
  total_marks INTEGER NOT NULL DEFAULT 100,
  accuracy_percent INTEGER DEFAULT 0,
  correct_count INTEGER DEFAULT 0,
  wrong_count INTEGER DEFAULT 0,
  unanswered_count INTEGER DEFAULT 0,
  answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  weak_topics TEXT[] NOT NULL DEFAULT '{}',
  xp_awarded INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'auto_submitted')),
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institute_exam_attempts_exam ON public.institute_exam_attempts(exam_id, status);
CREATE INDEX IF NOT EXISTS idx_institute_exam_attempts_student ON public.institute_exam_attempts(student_user_id, institute_id);

-- 10. Notices & Announcements
CREATE TABLE IF NOT EXISTS public.institute_notices (
  id TEXT PRIMARY KEY,
  institute_id TEXT NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  target_role TEXT NOT NULL DEFAULT 'all',
  target_batch_ids TEXT[] NOT NULL DEFAULT '{}',
  priority TEXT NOT NULL DEFAULT 'normal',
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institute_notices_inst ON public.institute_notices(institute_id);

-- 11. Class Timetable Entries
CREATE TABLE IF NOT EXISTS public.institute_timetable (
  id TEXT PRIMARY KEY,
  institute_id TEXT NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  batch_id TEXT,
  day_of_week TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  subject TEXT NOT NULL,
  teacher_name TEXT NOT NULL,
  room TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institute_timetable_inst ON public.institute_timetable(institute_id);

-- 12. Prepaid Wallet Billing Transactions
CREATE TABLE IF NOT EXISTS public.institute_wallet_transactions (
  id TEXT PRIMARY KEY,
  institute_id TEXT NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  amount_inr NUMERIC(12, 2) NOT NULL,
  balance_after_inr NUMERIC(12, 2) NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institute_wallet_tx_inst ON public.institute_wallet_transactions(institute_id);

-- Enable Row Level Security (RLS) on all tables with permissive defaults for authenticated service role
ALTER TABLE public.institutes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_master_contents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_student_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_scheduled_exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_exam_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_timetable ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_wallet_transactions ENABLE ROW LEVEL SECURITY;

-- Allow unrestricted access for authenticated application clients
DROP POLICY IF EXISTS "Public institutes access" ON public.institutes;
CREATE POLICY "Public institutes access" ON public.institutes FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public batches access" ON public.institute_batches;
CREATE POLICY "Public batches access" ON public.institute_batches FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public members access" ON public.institute_members;
CREATE POLICY "Public members access" ON public.institute_members FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public folders access" ON public.institute_folders;
CREATE POLICY "Public folders access" ON public.institute_folders FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public master contents access" ON public.institute_master_contents;
CREATE POLICY "Public master contents access" ON public.institute_master_contents FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public assignments access" ON public.institute_assignments;
CREATE POLICY "Public assignments access" ON public.institute_assignments FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public student progress access" ON public.institute_student_progress;
CREATE POLICY "Public student progress access" ON public.institute_student_progress FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public exams access" ON public.institute_scheduled_exams;
CREATE POLICY "Public exams access" ON public.institute_scheduled_exams FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public exam attempts access" ON public.institute_exam_attempts;
CREATE POLICY "Public exam attempts access" ON public.institute_exam_attempts FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public notices access" ON public.institute_notices;
CREATE POLICY "Public notices access" ON public.institute_notices FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public timetable access" ON public.institute_timetable;
CREATE POLICY "Public timetable access" ON public.institute_timetable FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public wallet access" ON public.institute_wallet_transactions;
CREATE POLICY "Public wallet access" ON public.institute_wallet_transactions FOR ALL USING (true) WITH CHECK (true);
