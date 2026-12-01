-- ============================================================================
-- Fix batch activation threshold inheritance in institute_batches
-- Allows NULL (and treats <= 0 as inherit) so batches without a custom override
-- dynamically inherit their institute or platform-default threshold instead of
-- persisting a hardcoded default of 20.
-- ============================================================================

ALTER TABLE public.institute_batches
  ALTER COLUMN min_students_to_activate DROP NOT NULL;

ALTER TABLE public.institute_batches
  ALTER COLUMN min_students_to_activate SET DEFAULT NULL;

-- Clear legacy default-20 values that were written when no batch-level override existed
UPDATE public.institute_batches
SET min_students_to_activate = NULL
WHERE min_students_to_activate = 20 OR min_students_to_activate <= 0;
