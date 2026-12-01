-- ============================================================================
-- P0 Security Hardening: Lock down SECURITY DEFINER RLS helper RPC execution
-- Prevents anonymous/public callers from invoking tenant-membership predicates
-- directly via PostgREST `/rest/v1/rpc/...` to probe institute UUIDs.
-- ============================================================================

REVOKE ALL ON FUNCTION public.jwt_institute_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.jwt_institute_id() FROM anon;
GRANT EXECUTE ON FUNCTION public.jwt_institute_id() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_institute_member(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_institute_member(TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_institute_member(TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_institute_owner(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_institute_owner(TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_institute_owner(TEXT) TO authenticated, service_role;
