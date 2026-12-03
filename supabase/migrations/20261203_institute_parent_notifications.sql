-- ============================================================================
-- EliteLearnX B2B Parent Notifications & Automated Monthly PDF Reports
-- Creates dedicated notification delivery logs + idempotency index + private
-- Supabase Storage bucket for cached Monthly Report PDFs.
-- Safe to re-run (idempotent).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.institute_notification_logs (
  id TEXT PRIMARY KEY,
  institute_id TEXT NOT NULL,
  student_member_id TEXT NOT NULL,
  student_name TEXT NOT NULL DEFAULT 'Student',
  channel TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp')),
  event_type TEXT NOT NULL CHECK (event_type IN ('daily_digest', 'instant_absent', 'test_report', 'monthly_pdf', 'test_preview')),
  reference_key TEXT NOT NULL DEFAULT '',
  recipient TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('sent', 'simulated', 'failed', 'skipped')),
  subject_or_summary TEXT NOT NULL DEFAULT '',
  attachment_file_name TEXT,
  pdf_storage_path TEXT,
  provider_message_id TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inst_notif_logs_inst_created
  ON public.institute_notification_logs (institute_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_inst_notif_logs_lookup
  ON public.institute_notification_logs (institute_id, student_member_id, event_type, reference_key);

-- Prevent duplicate real deliveries of the same event/period on the same channel
CREATE UNIQUE INDEX IF NOT EXISTS idx_inst_notif_logs_sent_unique
  ON public.institute_notification_logs (institute_id, student_member_id, event_type, reference_key, channel)
  WHERE status = 'sent';

ALTER TABLE public.institute_notification_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_role_full_access_institute_notification_logs" ON public.institute_notification_logs;
CREATE POLICY "service_role_full_access_institute_notification_logs"
  ON public.institute_notification_logs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Private Storage bucket for cached Student Monthly Report PDFs (served via signed URLs)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'institute-monthly-reports',
  'institute-monthly-reports',
  false,
  15728640,
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO NOTHING;
