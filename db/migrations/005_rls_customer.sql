-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 005: CUSTOMER TABLE RLS & RBAC HELPERS
-- Creates SECURITY DEFINER helper functions public.get_my_user_type(),
-- public.has_right(TEXT), and public.get_my_username() with SET search_path = ''
-- and fully qualified public.* references, enables Row Level Security on
-- public.customer, and defines 5 explicit idempotent RBAC policies aligned with
-- HopeDB_audit.sql.txt (is_deleted soft delete / restore only).
-- ============================================================================

-- ============================================================================
-- 1. SECURITY DEFINER RBAC HELPER FUNCTIONS (PREVENT 42P17 RECURSION)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_my_user_type()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT u.user_type::text
    FROM public."user" AS u
    WHERE u."userId" = auth.uid()
      AND u.record_status = 'ACTIVE'
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.has_right(p_right_code TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public."user" AS u
        JOIN public.user_module AS um
          ON um."userId" = u."userId"
        JOIN public.rights AS r
          ON r."moduleCode" = um."moduleCode"
         AND r."rightCode" = p_right_code
        JOIN public."UserModule_Rights" AS umr
          ON umr."userId" = u."userId"
         AND umr."moduleCode" = r."moduleCode"
         AND umr."rightCode" = r."rightCode"
        WHERE u."userId" = auth.uid()
          AND u.record_status = 'ACTIVE'
          AND umr."hasRight" = 1
    );
$$;

CREATE OR REPLACE FUNCTION public.get_my_username()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT COALESCE(
        NULLIF(btrim(u.username), ''),
        NULLIF(btrim(u.email), '')
    )
    FROM public."user" AS u
    WHERE u."userId" = auth.uid()
      AND u.record_status = 'ACTIVE'
    LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_my_user_type() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_user_type() TO authenticated;

REVOKE ALL ON FUNCTION public.has_right(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_right(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_username() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_username() TO authenticated;

-- ============================================================================
-- 2. ENABLE ROW LEVEL SECURITY ON public.customer
-- ============================================================================

ALTER TABLE public.customer ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 3. 5 EXPLICIT IDEMPOTENT RLS POLICIES ON public.customer
-- ============================================================================

-- Policy 1: SELECT for USER (active rows where NOT is_deleted, requires CUST_VIEW)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'customer'
          AND policyname = 'customer_select_user_active'
    ) THEN
        CREATE POLICY customer_select_user_active
            ON public.customer
            FOR SELECT
            TO authenticated
            USING (
                public.get_my_user_type() = 'USER'
                AND public.has_right('CUST_VIEW')
                AND NOT is_deleted
            );
    ELSE
        ALTER POLICY customer_select_user_active
            ON public.customer
            TO authenticated
            USING (
                public.get_my_user_type() = 'USER'
                AND public.has_right('CUST_VIEW')
                AND NOT is_deleted
            );
    END IF;
END
$$;

-- Policy 2: SELECT for ADMIN and SUPERADMIN (all rows including soft-deleted, requires CUST_VIEW)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'customer'
          AND policyname = 'customer_select_admin_all'
    ) THEN
        CREATE POLICY customer_select_admin_all
            ON public.customer
            FOR SELECT
            TO authenticated
            USING (
                public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                AND public.has_right('CUST_VIEW')
            );
    ELSE
        ALTER POLICY customer_select_admin_all
            ON public.customer
            TO authenticated
            USING (
                public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                AND public.has_right('CUST_VIEW')
            );
    END IF;
END
$$;

-- Policy 3: INSERT for authenticated users with CUST_ADD right (NOT is_deleted only)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'customer'
          AND policyname = 'customer_insert_with_cust_add'
    ) THEN
        CREATE POLICY customer_insert_with_cust_add
            ON public.customer
            FOR INSERT
            TO authenticated
            WITH CHECK (
                public.has_right('CUST_ADD')
                AND NOT is_deleted
            );
    ELSE
        ALTER POLICY customer_insert_with_cust_add
            ON public.customer
            TO authenticated
            WITH CHECK (
                public.has_right('CUST_ADD')
                AND NOT is_deleted
            );
    END IF;
END
$$;

-- Policy 4: UPDATE (edit customer fields) for authenticated users with CUST_EDIT right
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'customer'
          AND policyname = 'customer_update_edit_with_cust_edit'
    ) THEN
        CREATE POLICY customer_update_edit_with_cust_edit
            ON public.customer
            FOR UPDATE
            TO authenticated
            USING (
                public.has_right('CUST_EDIT')
                AND NOT is_deleted
            )
            WITH CHECK (
                public.has_right('CUST_EDIT')
                AND NOT is_deleted
            );
    ELSE
        ALTER POLICY customer_update_edit_with_cust_edit
            ON public.customer
            TO authenticated
            USING (
                public.has_right('CUST_EDIT')
                AND NOT is_deleted
            )
            WITH CHECK (
                public.has_right('CUST_EDIT')
                AND NOT is_deleted
            );
    END IF;
END
$$;

-- Policy 5: UPDATE (soft-delete to is_deleted=true with CUST_DEL, or restore to is_deleted=false for ADMIN/SUPERADMIN)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'customer'
          AND policyname = 'customer_update_status_del_or_recover'
    ) THEN
        CREATE POLICY customer_update_status_del_or_recover
            ON public.customer
            FOR UPDATE
            TO authenticated
            USING (
                (public.has_right('CUST_DEL') AND NOT is_deleted)
                OR (
                    public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                    AND is_deleted
                )
            )
            WITH CHECK (
                (public.has_right('CUST_DEL') AND is_deleted)
                OR (
                    public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                    AND NOT is_deleted
                )
            );
    ELSE
        ALTER POLICY customer_update_status_del_or_recover
            ON public.customer
            TO authenticated
            USING (
                (public.has_right('CUST_DEL') AND NOT is_deleted)
                OR (
                    public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                    AND is_deleted
                )
            )
            WITH CHECK (
                (public.has_right('CUST_DEL') AND is_deleted)
                OR (
                    public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                    AND NOT is_deleted
                )
            );
    END IF;
END
$$;

-- ============================================================================
-- 4. COMMENTED SQL VERIFICATION QUERIES (CATALOG, USER, ADMIN, SUPERADMIN)
--    Run manually inside Supabase SQL Editor or psql; each role check runs in
--    a transaction ending with ROLLBACK so no test mutations persist.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- SECTION A: Catalog Checks (RLS enabled, 5 policies, 0 hard-removal policies,
--            SECURITY DEFINER + SET search_path = '' on helper functions)
-- ----------------------------------------------------------------------------
-- SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
-- FROM pg_class c
-- JOIN pg_namespace n ON n.oid = c.relnamespace
-- WHERE n.nspname = 'public'
--   AND c.relname = 'customer';
--
-- SELECT policyname, cmd, roles, qual, with_check
-- FROM pg_policies
-- WHERE schemaname = 'public'
--   AND tablename = 'customer'
-- ORDER BY policyname;
--
-- SELECT count(*) AS customer_policy_count,
--        count(*) FILTER (WHERE cmd = 'DELETE') AS hard_removal_policy_count
-- FROM pg_policies
-- WHERE schemaname = 'public'
--   AND tablename = 'customer';
--
-- SELECT p.proname, p.prosecdef, p.proconfig
-- FROM pg_proc p
-- JOIN pg_namespace n ON n.oid = p.pronamespace
-- WHERE n.nspname = 'public'
--   AND p.proname IN ('get_my_user_type', 'has_right', 'get_my_username')
-- ORDER BY p.proname;

-- ----------------------------------------------------------------------------
-- SECTION B: USER Role Verification (active only, view=true, add/edit/del=false)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- SET LOCAL ROLE authenticated;
-- SELECT set_config(
--     'request.jwt.claims',
--     json_build_object('sub', '<USER_UUID>', 'role', 'authenticated')::text,
--     true
-- );
--
-- SELECT public.get_my_user_type() AS my_role,
--        public.get_my_username()  AS my_username,
--        public.has_right('CUST_VIEW') AS can_view,
--        public.has_right('CUST_ADD')  AS can_add,
--        public.has_right('CUST_EDIT') AS can_edit,
--        public.has_right('CUST_DEL')  AS can_del;
--
-- -- Expect: deleted_visible = 0 and active_visible = count of active customers
-- SELECT count(*) FILTER (WHERE NOT is_deleted) AS active_visible,
--        count(*) FILTER (WHERE is_deleted)     AS deleted_visible
-- FROM public.customer;
-- ROLLBACK;

-- ----------------------------------------------------------------------------
-- SECTION C: ADMIN Role Verification (sees active + deleted, CRUD + RESTORE)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- SET LOCAL ROLE authenticated;
-- SELECT set_config(
--     'request.jwt.claims',
--     json_build_object('sub', '<ADMIN_UUID>', 'role', 'authenticated')::text,
--     true
-- );
-- SELECT set_config('app.username', 'admin_test', true);
--
-- SELECT is_deleted, count(*) AS row_count
-- FROM public.customer
-- GROUP BY is_deleted
-- ORDER BY is_deleted;
--
-- INSERT INTO public.customer (custno, custname, address, payterm)
-- VALUES ('T9902', 'Admin Test Cust', '100 Admin Way', '30D');
--
-- UPDATE public.customer
-- SET custname = 'Admin Edited Cust'
-- WHERE custno = 'T9902';
--
-- UPDATE public.customer
-- SET is_deleted = true
-- WHERE custno = 'T9902';
--
-- UPDATE public.customer
-- SET is_deleted = false
-- WHERE custno = 'T9902';
--
-- SELECT custno, custname, is_deleted, stamp
-- FROM public.customer
-- WHERE custno = 'T9902';
-- ROLLBACK;
