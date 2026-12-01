-- ==============================================================================
-- EliteLearnX: Issue #4 Remove Hardcoded Default Passwords from Schema & Data
-- File: supabase/migrations/20261112_drop_default_passwords.sql
-- ==============================================================================
-- Removes weak 'Student@123' / 'Teacher@123' column defaults and scrubs legacy
-- preset default passwords from existing institute rows.
-- ==============================================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'institutes' AND column_name = 'default_student_password'
  ) THEN
    ALTER TABLE public.institutes ALTER COLUMN default_student_password SET DEFAULT '';
    UPDATE public.institutes
      SET default_student_password = ''
      WHERE LOWER(TRIM(default_student_password)) IN ('student@123', 'student@12345');
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'institutes' AND column_name = 'default_teacher_password'
  ) THEN
    ALTER TABLE public.institutes ALTER COLUMN default_teacher_password SET DEFAULT '';
    UPDATE public.institutes
      SET default_teacher_password = ''
      WHERE LOWER(TRIM(default_teacher_password)) IN ('teacher@123', 'admin@123');
  END IF;
END $$;
