-- Migration: Admin & Sensitive Operations Audit Log Table (Tamper-Evident)
-- Strictly additive migration. Safe to run repeatedly with IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_id text NOT NULL,
  actor_email text,
  actor_role text NOT NULL DEFAULT 'super_admin',
  action text NOT NULL,
  method text NOT NULL,
  path text NOT NULL,
  target_type text,
  target_id text,
  institute_id text,
  status_code integer NOT NULL DEFAULT 200,
  request_id text,
  ip_address text,
  user_agent text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at
  ON public.admin_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_actor_created
  ON public.admin_audit_logs (actor_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_action_created
  ON public.admin_audit_logs (action, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_institute_created
  ON public.admin_audit_logs (institute_id, created_at DESC)
  WHERE institute_id IS NOT NULL;

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.admin_audit_logs FROM anon, authenticated;
GRANT ALL ON public.admin_audit_logs TO service_role;
