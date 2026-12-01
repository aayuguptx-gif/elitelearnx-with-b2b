-- ==============================================================================
-- Migration: Add Dynamic Role, Affiliation & Access Level Columns to public.users
-- Date: 2026-11-08
-- Purpose: Permanently enables dynamic role switching, institute affiliation,
--          and read-only/full-access permissions across Supabase public.users.
-- ==============================================================================

-- 1. Safely add columns if they do not exist
ALTER TABLE public.users 
  ADD COLUMN IF NOT EXISTS role_type VARCHAR(50) DEFAULT 'normal_user';

ALTER TABLE public.users 
  ADD COLUMN IF NOT EXISTS affiliation VARCHAR(100) DEFAULT 'B2C';

ALTER TABLE public.users 
  ADD COLUMN IF NOT EXISTS access_level VARCHAR(50) DEFAULT 'full_access';

-- 2. Backfill existing rows with defaults
UPDATE public.users 
SET role_type = 'normal_user' 
WHERE role_type IS NULL;

UPDATE public.users 
SET affiliation = 'B2C' 
WHERE affiliation IS NULL;

UPDATE public.users 
SET access_level = 'full_access' 
WHERE access_level IS NULL;

-- 3. Automatically promote default Super Admin email if present
UPDATE public.users 
SET 
  role_type = 'super_admin',
  affiliation = 'B2C',
  access_level = 'full_access'
WHERE email ILIKE 'ayusheditz63@gmail.com';

-- 4. Create performance indexes for querying by role and affiliation
CREATE INDEX IF NOT EXISTS idx_users_role_type ON public.users(role_type);
CREATE INDEX IF NOT EXISTS idx_users_affiliation ON public.users(affiliation);

-- 5. Add helpful documentation comments on columns
COMMENT ON COLUMN public.users.role_type IS 'System role: super_admin, institute_admin, teacher, institute_student, normal_user';
COMMENT ON COLUMN public.users.affiliation IS 'Institutional affiliation: B2C for regular users, or the Institute Name for institute members';
COMMENT ON COLUMN public.users.access_level IS 'Administrative scope: full_access (Edit/Delete) or read_only (Audit mode)';
