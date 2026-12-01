# EliteLearnX — Phase 2 Database & RLS Specification (Institute Mode)

> **Non-Destructive Guarantee**: Phase 1 of Institute Mode operates on an isolated application layer (`src/institute/*` and `data/institute_db.json`) with zero destructive changes to existing Supabase tables (`users`, `notes`, `user_xp`, `weak_topics`, `revision_schedule`, etc.). Phase 2 provides the additive, zero-downtime PostgreSQL DDL and Row-Level Security (RLS) specification for dedicated Supabase persistence.

---

## 1. Phase 2 Relational Schema Overview

All Phase 2 tables are **strictly additive** (`CREATE TABLE IF NOT EXISTS`) and isolated under the `institute_*` namespace so existing B2C tables remain untouched.

### 1.1 `public.institutes`
Stores tenant configuration, branding, pricing, wallet balance, and B2C generation policy.

```sql
CREATE TABLE IF NOT EXISTS public.institutes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL CHECK (type IN ('school', 'coaching', 'college', 'tutor_academy')),
  owner_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  contact_email TEXT NOT NULL,
  contact_phone TEXT,
  city TEXT,
  state TEXT,
  logo_url TEXT,
  accent_color TEXT NOT NULL DEFAULT '#7C4DEF',
  banner_text TEXT,
  price_per_student_month_inr INTEGER NOT NULL DEFAULT 200 CHECK (price_per_student_month_inr >= 0),
  wallet_balance_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  subscription_status TEXT NOT NULL DEFAULT 'trial' CHECK (subscription_status IN ('active', 'trial', 'past_due', 'suspended')),
  billing_cycle_anchor TIMESTAMPTZ NOT NULL DEFAULT now(),
  seat_limit INTEGER NOT NULL DEFAULT 500 CHECK (seat_limit > 0),
  allow_student_b2c_generation BOOLEAN NOT NULL DEFAULT false,
  student_seq INTEGER NOT NULL DEFAULT 0,
  teacher_seq INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institutes_owner ON public.institutes(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_institutes_code ON public.institutes(code);
```

### 1.2 `public.institute_batches`
Stores classes/sections/batches inside an institute.

```sql
CREATE TABLE IF NOT EXISTS public.institute_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  grade_or_course TEXT NOT NULL,
  subject TEXT NOT NULL,
  academic_year TEXT NOT NULL DEFAULT '2026-27',
  schedule_summary TEXT,
  teacher_ids UUID[] NOT NULL DEFAULT '{}',
  student_count INTEGER NOT NULL DEFAULT 0,
  archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institute_batches_inst ON public.institute_batches(institute_id, archived);
```

### 1.3 `public.institute_members`
Maps users (`institute_admin`, `teacher`, `institute_student`) to an institute with unique institute login IDs (`ELX-<CODE>-STU-0001`).

```sql
CREATE TABLE IF NOT EXISTS public.institute_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('institute_admin', 'teacher', 'institute_student')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived')),
  login_id TEXT NOT NULL UNIQUE,
  roll_number TEXT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  parent_phone TEXT,
  batch_ids UUID[] NOT NULL DEFAULT '{}',
  subjects TEXT[] NOT NULL DEFAULT '{}',
  must_reset_password BOOLEAN NOT NULL DEFAULT false,
  created_by UUID NOT NULL REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (institute_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_institute_members_inst_role ON public.institute_members(institute_id, role, status);
CREATE INDEX IF NOT EXISTS idx_institute_members_user ON public.institute_members(user_id);
CREATE INDEX IF NOT EXISTS idx_institute_members_login_id ON public.institute_members(login_id);
```

### 1.4 `public.institute_folders`
Organizes canonical master content by subject/unit/batch.

```sql
CREATE TABLE IF NOT EXISTS public.institute_folders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  subject TEXT NOT NULL,
  parent_folder_id UUID REFERENCES public.institute_folders(id) ON DELETE SET NULL,
  batch_ids UUID[] NOT NULL DEFAULT '{}',
  created_by UUID NOT NULL REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institute_folders_inst ON public.institute_folders(institute_id);
```

### 1.5 `public.institute_master_contents` (Shared AI Content Engine)
Stores canonical teacher-generated or imported study material (`version`, `version_history`, `payload` JSONB, and `ai_generation_count = 1`) so 1,000+ students read the exact same master record with **0 duplicate AI calls**.

```sql
CREATE TABLE IF NOT EXISTS public.institute_master_contents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  folder_id UUID REFERENCES public.institute_folders(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  topic TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'English',
  content_type TEXT NOT NULL CHECK (content_type IN ('notes', 'handwritten_notes', 'quiz', 'flashcards', 'mind_map', 'learning_path', 'study_bundle')),
  version INTEGER NOT NULL DEFAULT 1,
  version_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_note_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  visibility TEXT NOT NULL DEFAULT 'assigned_batches' CHECK (visibility IN ('draft', 'institute_teachers', 'assigned_batches')),
  ai_generation_count INTEGER NOT NULL DEFAULT 1,
  credits_charged INTEGER NOT NULL DEFAULT 1,
  created_by UUID NOT NULL REFERENCES public.users(id),
  created_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institute_master_contents_inst ON public.institute_master_contents(institute_id, content_type);
```

### 1.6 `public.institute_assignments`
Links a canonical `master_content_id` to target batches or individual students without duplicating the content payload.

```sql
CREATE TABLE IF NOT EXISTS public.institute_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  master_content_id UUID NOT NULL REFERENCES public.institute_master_contents(id) ON DELETE CASCADE,
  master_content_version INTEGER NOT NULL DEFAULT 1,
  batch_ids UUID[] NOT NULL DEFAULT '{}',
  student_user_ids UUID[] NOT NULL DEFAULT '{}',
  due_date TIMESTAMPTZ,
  instructions TEXT,
  published BOOLEAN NOT NULL DEFAULT true,
  assigned_by UUID NOT NULL REFERENCES public.users(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institute_assignments_inst ON public.institute_assignments(institute_id, published);
CREATE INDEX IF NOT EXISTS idx_institute_assignments_content ON public.institute_assignments(master_content_id);
```

### 1.7 `public.institute_student_progress`
Tracks per-student completion, personal notes, and workspace clones independently from the shared master content.

```sql
CREATE TABLE IF NOT EXISTS public.institute_student_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  assignment_id UUID NOT NULL REFERENCES public.institute_assignments(id) ON DELETE CASCADE,
  master_content_id UUID NOT NULL REFERENCES public.institute_master_contents(id) ON DELETE CASCADE,
  student_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'completed')),
  progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  personal_notes TEXT NOT NULL DEFAULT '',
  added_to_workspace_note_id TEXT,
  practice_quiz_score INTEGER,
  practice_quiz_total INTEGER,
  last_accessed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  UNIQUE (institute_id, assignment_id, student_user_id)
);

CREATE INDEX IF NOT EXISTS idx_institute_student_progress_student ON public.institute_student_progress(student_user_id, institute_id);
```

### 1.8 `public.institute_scheduled_exams` & `public.institute_exam_attempts`
Enforces the 25/50/75/100 MCQ test maker, strict 10-minute entry window (`entry_window_minutes = 10`), separate exam duration (`duration_minutes`), late-entry overrides (`late_entry_allowed_user_ids`), and deterministic per-student question/option shuffling.

```sql
CREATE TABLE IF NOT EXISTS public.institute_scheduled_exams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  batch_ids UUID[] NOT NULL DEFAULT '{}',
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  instructions TEXT,
  question_count INTEGER NOT NULL CHECK (question_count IN (25, 50, 75, 100)),
  questions JSONB NOT NULL,
  scheduled_start_at TIMESTAMPTZ NOT NULL,
  entry_window_minutes INTEGER NOT NULL DEFAULT 10,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 5 AND 300),
  shuffle_questions BOOLEAN NOT NULL DEFAULT true,
  shuffle_options BOOLEAN NOT NULL DEFAULT true,
  late_entry_allowed_user_ids UUID[] NOT NULL DEFAULT '{}',
  show_results_immediately BOOLEAN NOT NULL DEFAULT true,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'live', 'completed', 'cancelled')),
  master_content_id UUID REFERENCES public.institute_master_contents(id) ON DELETE SET NULL,
  created_by UUID NOT NULL REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.institute_exam_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES public.institute_scheduled_exams(id) ON DELETE CASCADE,
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  student_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  student_name TEXT NOT NULL,
  login_id TEXT NOT NULL,
  batch_id UUID,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'auto_submitted')),
  entered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  submitted_at TIMESTAMPTZ,
  question_order TEXT[] NOT NULL,
  option_order_by_question JSONB NOT NULL,
  selected_shuffled_option_by_question JSONB NOT NULL DEFAULT '{}'::jsonb,
  score INTEGER,
  total_marks INTEGER NOT NULL,
  correct_count INTEGER,
  wrong_count INTEGER,
  unanswered_count INTEGER,
  accuracy_percent INTEGER,
  weak_topics TEXT[] NOT NULL DEFAULT '{}',
  xp_awarded INTEGER NOT NULL DEFAULT 0,
  UNIQUE (exam_id, student_user_id)
);

CREATE INDEX IF NOT EXISTS idx_institute_exam_attempts_exam ON public.institute_exam_attempts(exam_id, status);
CREATE INDEX IF NOT EXISTS idx_institute_exam_attempts_student ON public.institute_exam_attempts(student_user_id, institute_id);
```

### 1.9 `public.institute_notices`, `public.institute_timetable`, and `public.institute_wallet_transactions`

```sql
CREATE TABLE IF NOT EXISTS public.institute_notices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  batch_ids UUID[] NOT NULL DEFAULT '{}',
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'important', 'urgent')),
  created_by UUID NOT NULL REFERENCES public.users(id),
  created_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.institute_timetable (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL REFERENCES public.institute_batches(id) ON DELETE CASCADE,
  day_of_week TEXT NOT NULL CHECK (day_of_week IN ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  subject TEXT NOT NULL,
  teacher_name TEXT NOT NULL,
  room_or_link TEXT,
  topic_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.institute_wallet_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('topup', 'seat_billing_deduction', 'refund', 'adjustment')),
  amount_inr NUMERIC(12, 2) NOT NULL,
  balance_after_inr NUMERIC(12, 2) NOT NULL,
  description TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (institute_id, idempotency_key)
);
```

---

## 2. Row-Level Security (RLS) Policies

1. **Tenant Membership Helper Function**:
   ```sql
   CREATE OR REPLACE FUNCTION public.is_active_institute_member(target_institute_id UUID, allowed_roles TEXT[])
   RETURNS BOOLEAN
   LANGUAGE sql
   SECURITY DEFINER
   STABLE
   AS $$
     SELECT EXISTS (
       SELECT 1
       FROM public.institute_members m
       WHERE m.institute_id = target_institute_id
         AND m.user_id = auth.uid()
         AND m.status = 'active'
         AND m.role = ANY(allowed_roles)
     );
   $$;
   ```
2. **Strict Answer-Key Isolation**:
   - Students never query `public.institute_scheduled_exams.questions` directly via client-side PostgREST; exam questions are served exclusively via the backend `/api/institute/:instituteId/exams/:examId/enter` endpoint (which strips `correctAnswer` and `explanation` until `status IN ('submitted', 'auto_submitted')`).
3. **Cross-Institute Isolation**:
   - Every `SELECT`, `INSERT`, `UPDATE`, and `DELETE` policy checks `public.is_active_institute_member(institute_id, ...)` so an admin, teacher, or student in Institute A can never read or mutate records in Institute B.
