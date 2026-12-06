-- Phase 1 Scale Indexes (Additive Only — Zero Destructive Statements)
-- Safe to run multiple times; never drops or alters existing data.

CREATE INDEX IF NOT EXISTS idx_institute_folders_inst_created
  ON public.institute_folders(institute_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_institute_master_contents_inst_updated
  ON public.institute_master_contents(institute_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_institute_assignments_inst_created
  ON public.institute_assignments(institute_id, published, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_institute_assignments_batch_gin
  ON public.institute_assignments USING GIN(batch_ids);

CREATE INDEX IF NOT EXISTS idx_institute_student_progress_inst_asg
  ON public.institute_student_progress(institute_id, assignment_id, student_user_id);

CREATE INDEX IF NOT EXISTS idx_institute_student_progress_last_accessed
  ON public.institute_student_progress(institute_id, last_accessed_at DESC);

CREATE INDEX IF NOT EXISTS idx_institute_exam_attempts_inst_created
  ON public.institute_exam_attempts(institute_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_institute_notices_inst_created
  ON public.institute_notices(institute_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_institute_timetable_inst_day
  ON public.institute_timetable(institute_id, batch_id, day_of_week);

CREATE INDEX IF NOT EXISTS idx_institute_wallet_tx_inst_created
  ON public.institute_wallet_transactions(institute_id, created_at DESC);
