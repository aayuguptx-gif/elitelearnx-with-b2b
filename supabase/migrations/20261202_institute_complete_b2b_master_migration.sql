-- ============================================================================
-- ELITELEARNX — COMPLETE UNIFIED B2B INSTITUTE MASTER SQL MIGRATION
-- Safe & Idempotent: Run this ONCE in Supabase Dashboard -> SQL Editor.
-- Covers:
--   1. Attendance Sessions, Attendance Records (Calendar), & Face Profiles Tables
--   2. Batch Classroom Posts & Doubt Comments Tables
--   3. Classroom Private Storage Bucket (institute-classroom-files)
--   4. Schema Upgrades for Members (CRM + Telemetry), Notices, Timetable,
--      Student Progress, Master Contents, Scheduled Exams, & Batch Thresholds
--   5. Strict service_role RLS Policies on all new tables
-- ============================================================================

-- ============================================================================
-- 1. DEDICATED ATTENDANCE & CALENDAR TABLES (Replaces JSON blob bottlenecks)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.institute_attendance_sessions (
  id TEXT PRIMARY KEY,
  institute_id TEXT NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  teacher_id TEXT NOT NULL,
  teacher_name TEXT NOT NULL DEFAULT '',
  batch_id TEXT NOT NULL,
  batch_name TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
  institute_lat DOUBLE PRECISION NOT NULL DEFAULT 0,
  institute_lng DOUBLE PRECISION NOT NULL DEFAULT 0,
  allowed_radius_meters INTEGER NOT NULL DEFAULT 100,
  qr_rotation_interval_seconds INTEGER NOT NULL DEFAULT 60,
  secret_token TEXT NOT NULL DEFAULT '',
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_att_sessions_inst_batch_created
  ON public.institute_attendance_sessions(institute_id, batch_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_att_sessions_inst_status
  ON public.institute_attendance_sessions(institute_id, status);

CREATE TABLE IF NOT EXISTS public.institute_attendance_records (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES public.institute_attendance_sessions(id) ON DELETE CASCADE,
  institute_id TEXT NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  batch_id TEXT NOT NULL,
  batch_name TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  teacher_id TEXT NOT NULL DEFAULT '',
  teacher_name TEXT NOT NULL DEFAULT '',
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL DEFAULT '',
  student_login_id TEXT NOT NULL DEFAULT '',
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'present' CHECK (status IN ('present', 'flagged', 'absent')),
  verification_method TEXT NOT NULL DEFAULT 'sequential_camera',
  student_lat DOUBLE PRECISION NOT NULL DEFAULT 0,
  student_lng DOUBLE PRECISION NOT NULL DEFAULT 0,
  distance_meters DOUBLE PRECISION NOT NULL DEFAULT 0,
  face_verified BOOLEAN NOT NULL DEFAULT false,
  face_confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  captured_face_photo_url TEXT NOT NULL DEFAULT '',
  device_info TEXT NOT NULL DEFAULT '',
  ip_address TEXT NOT NULL DEFAULT '',
  CONSTRAINT uq_att_records_session_student UNIQUE (session_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_att_records_inst_student_time
  ON public.institute_attendance_records(institute_id, student_id, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_att_records_inst_batch_time
  ON public.institute_attendance_records(institute_id, batch_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS public.institute_face_profiles (
  member_id TEXT PRIMARY KEY,
  institute_id TEXT NOT NULL REFERENCES public.institutes(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  registered_face_photo TEXT NOT NULL,
  face_enrolled BOOLEAN NOT NULL DEFAULT true,
  face_enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_face_profiles_inst_user
  ON public.institute_face_profiles(institute_id, user_id);

-- ============================================================================
-- 2. BATCH CLASSROOM TABLES (Subject Materials, Assignments & Doubt Comments)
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

-- ============================================================================
-- 3. EXISTING TABLE SCHEMA UPGRADES (CRM, Notices, Timetable, Exams, Progress)
-- ============================================================================

-- 3a. Members: 360° CRM Fields & Portal Usage Telemetry
ALTER TABLE public.institute_members
  ADD COLUMN IF NOT EXISTS parent_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS parent_email TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS crm_notes TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS specialization TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_portal_heartbeat_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS total_portal_minutes INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS active_portal_days TEXT[] NOT NULL DEFAULT '{}';

-- 3b. Notices: Full Batch Scope, Category, Pinning & Read Receipts
ALTER TABLE public.institute_notices
  ADD COLUMN IF NOT EXISTS target_scope TEXT NOT NULL DEFAULT 'institute',
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS attachment_link TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS read_by_user_ids TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS created_by_user_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_by_role TEXT NOT NULL DEFAULT '';

-- 3c. Timetable: Batch Name, Topic Title & Teacher User ID
ALTER TABLE public.institute_timetable
  ADD COLUMN IF NOT EXISTS batch_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS topic_title TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS teacher_user_id TEXT NOT NULL DEFAULT '';

-- 3d. Student Progress: Workspace Bridge & Timestamps
ALTER TABLE public.institute_student_progress
  ADD COLUMN IF NOT EXISTS workspace_note_id TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- 3e. Master Contents: Allow 'published' status in CHECK constraint
DO $$
BEGIN
  ALTER TABLE public.institute_master_contents
    DROP CONSTRAINT IF EXISTS institute_master_contents_status_check;
  ALTER TABLE public.institute_master_contents
    ADD CONSTRAINT institute_master_contents_status_check
    CHECK (status IN ('active', 'published', 'archived', 'draft'));
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 3f. Scheduled Exams: Rich Metadata for Student Exam Hall & Reports
ALTER TABLE public.institute_scheduled_exams
  ADD COLUMN IF NOT EXISTS topic TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS instructions TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS room_type TEXT NOT NULL DEFAULT 'scheduled',
  ADD COLUMN IF NOT EXISTS room_code TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS scheduled_start_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS entry_window_minutes INTEGER NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS marks_per_question NUMERIC NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS negative_marks_per_question NUMERIC NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS results_released BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS result_release_mode TEXT NOT NULL DEFAULT 'immediate',
  ADD COLUMN IF NOT EXISTS created_by_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- 3g. Batch Activation Threshold Inheritance Fix
ALTER TABLE public.institute_batches
  ALTER COLUMN min_students_to_activate DROP NOT NULL;

ALTER TABLE public.institute_batches
  ALTER COLUMN min_students_to_activate SET DEFAULT NULL;

UPDATE public.institute_batches
SET min_students_to_activate = NULL
WHERE min_students_to_activate = 20 OR min_students_to_activate <= 0;

-- ============================================================================
-- 4. STRICT RLS POLICIES FOR NEW TABLES (service_role backend only)
-- ============================================================================

ALTER TABLE public.institute_attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_face_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_classroom_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_classroom_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Backend service_role full access" ON public.institute_attendance_sessions;
CREATE POLICY "Backend service_role full access"
  ON public.institute_attendance_sessions
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Backend service_role full access" ON public.institute_attendance_records;
CREATE POLICY "Backend service_role full access"
  ON public.institute_attendance_records
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Backend service_role full access" ON public.institute_face_profiles;
CREATE POLICY "Backend service_role full access"
  ON public.institute_face_profiles
  FOR ALL TO service_role
  USING (true) WITH CHECK (true);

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

-- ============================================================================
-- 5. SUPABASE STORAGE BUCKET FOR CLASSROOM DOCUMENTS (25 MB limit, private)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('institute-classroom-files', 'institute-classroom-files', false, 26214400)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 26214400;

-- ============================================================================
-- 6. ONE-TIME SAFE CARRY-OVER FROM system_configs BLOBS -> DEDICATED TABLES
-- Preserves any previously enrolled student Face IDs & past Attendance records.
-- ============================================================================

DO $$
DECLARE
  v_att_raw TEXT;
  v_att_json JSONB;
  v_face_raw TEXT;
  v_face_json JSONB;
  v_sess JSONB;
  v_rec JSONB;
  v_member_id TEXT;
  v_face_obj JSONB;
  v_inst_id TEXT;
BEGIN
  -- A. Carry over attendance sessions & records from system_configs['institute_attendance_state']
  SELECT value::text INTO v_att_raw
    FROM public.system_configs
   WHERE key = 'institute_attendance_state'
   LIMIT 1;

  IF v_att_raw IS NOT NULL AND length(trim(v_att_raw)) > 0 THEN
    BEGIN
      v_att_json := v_att_raw::jsonb;

      FOR v_sess IN
        SELECT * FROM jsonb_array_elements(COALESCE(v_att_json -> 'attendanceSessions', '[]'::jsonb))
      LOOP
        IF EXISTS (SELECT 1 FROM public.institutes i WHERE i.id = (v_sess ->> 'instituteId')) THEN
          INSERT INTO public.institute_attendance_sessions (
            id, institute_id, teacher_id, teacher_name, batch_id, batch_name, subject,
            status, institute_lat, institute_lng, allowed_radius_meters,
            qr_rotation_interval_seconds, secret_token, expires_at, created_at, updated_at
          ) VALUES (
            v_sess ->> 'id',
            v_sess ->> 'instituteId',
            COALESCE(v_sess ->> 'teacherId', ''),
            COALESCE(v_sess ->> 'teacherName', ''),
            COALESCE(v_sess ->> 'batchId', ''),
            COALESCE(v_sess ->> 'batchName', ''),
            COALESCE(v_sess ->> 'subject', ''),
            CASE WHEN (v_sess ->> 'status') = 'ended' THEN 'ended' ELSE 'active' END,
            COALESCE(NULLIF(v_sess ->> 'instituteLat', '')::double precision, 0),
            COALESCE(NULLIF(v_sess ->> 'instituteLng', '')::double precision, 0),
            COALESCE(NULLIF(v_sess ->> 'allowedRadiusMeters', '')::integer, 100),
            COALESCE(NULLIF(v_sess ->> 'qrRotationIntervalSeconds', '')::integer, 60),
            COALESCE(v_sess ->> 'secretToken', ''),
            NULLIF(v_sess ->> 'expiresAt', '')::timestamptz,
            COALESCE(NULLIF(v_sess ->> 'createdAt', '')::timestamptz, now()),
            COALESCE(NULLIF(v_sess ->> 'updatedAt', '')::timestamptz, now())
          )
          ON CONFLICT (id) DO NOTHING;
        END IF;
      END LOOP;

      FOR v_rec IN
        SELECT * FROM jsonb_array_elements(COALESCE(v_att_json -> 'attendanceRecords', '[]'::jsonb))
      LOOP
        IF EXISTS (SELECT 1 FROM public.institute_attendance_sessions s WHERE s.id = (v_rec ->> 'sessionId')) THEN
          INSERT INTO public.institute_attendance_records (
            id, session_id, institute_id, batch_id, batch_name, subject,
            teacher_id, teacher_name, student_id, student_name, student_login_id,
            recorded_at, status, verification_method, student_lat, student_lng,
            distance_meters, face_verified, face_confidence_score,
            captured_face_photo_url, device_info, ip_address
          ) VALUES (
            v_rec ->> 'id',
            v_rec ->> 'sessionId',
            v_rec ->> 'instituteId',
            COALESCE(v_rec ->> 'batchId', ''),
            COALESCE(v_rec ->> 'batchName', ''),
            COALESCE(v_rec ->> 'subject', ''),
            COALESCE(v_rec ->> 'teacherId', ''),
            COALESCE(v_rec ->> 'teacherName', ''),
            COALESCE(v_rec ->> 'studentId', ''),
            COALESCE(v_rec ->> 'studentName', ''),
            COALESCE(v_rec ->> 'studentLoginId', ''),
            COALESCE(NULLIF(v_rec ->> 'timestamp', '')::timestamptz, now()),
            CASE
              WHEN (v_rec ->> 'status') IN ('present', 'flagged', 'absent') THEN (v_rec ->> 'status')
              ELSE 'present'
            END,
            COALESCE(v_rec ->> 'verificationMethod', 'sequential_camera'),
            COALESCE(NULLIF(v_rec ->> 'studentLat', '')::double precision, 0),
            COALESCE(NULLIF(v_rec ->> 'studentLng', '')::double precision, 0),
            COALESCE(NULLIF(v_rec ->> 'distanceMeters', '')::double precision, 0),
            COALESCE(NULLIF(v_rec ->> 'faceVerified', '')::boolean, false),
            COALESCE(NULLIF(v_rec ->> 'faceConfidenceScore', '')::double precision, 0),
            COALESCE(v_rec ->> 'capturedFacePhotoUrl', ''),
            COALESCE(v_rec ->> 'deviceInfo', ''),
            COALESCE(v_rec ->> 'ipAddress', '')
          )
          ON CONFLICT DO NOTHING;
        END IF;
      END LOOP;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  -- B. Carry over previously registered Face IDs from system_configs['institute_face_profiles']
  SELECT value::text INTO v_face_raw
    FROM public.system_configs
   WHERE key = 'institute_face_profiles'
   LIMIT 1;

  IF v_face_raw IS NOT NULL AND length(trim(v_face_raw)) > 0 THEN
    BEGIN
      v_face_json := v_face_raw::jsonb;
      FOR v_member_id, v_face_obj IN
        SELECT key, value FROM jsonb_each(v_face_json)
      LOOP
        IF COALESCE(v_face_obj ->> 'registeredFacePhoto', '') <> '' THEN
          SELECT m.institute_id INTO v_inst_id
            FROM public.institute_members m
           WHERE m.id = v_member_id AND m.status <> 'deleted'
           LIMIT 1;

          IF v_inst_id IS NOT NULL THEN
            INSERT INTO public.institute_face_profiles (
              member_id, institute_id, user_id, registered_face_photo, face_enrolled, face_enrolled_at, updated_at
            ) VALUES (
              v_member_id,
              v_inst_id,
              COALESCE(v_face_obj ->> 'userId', ''),
              v_face_obj ->> 'registeredFacePhoto',
              true,
              COALESCE(NULLIF(v_face_obj ->> 'faceEnrolledAt', '')::timestamptz, now()),
              now()
            )
            ON CONFLICT (member_id) DO NOTHING;
          END IF;
        END IF;
      END LOOP;
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
END $$;
