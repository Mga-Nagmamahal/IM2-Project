-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 005: CUSTOMER TABLE RLS & RBAC HELPERS (PR #23 / SPEC #19)
-- Creates SECURITY DEFINER helper functions public.get_my_user_type() and
-- public.has_right(TEXT) with SET search_path = '' and fully qualified public.*
-- references, enables Row Level Security on public.customer, and defines 5
-- explicit idempotent RBAC policies (soft-deactivate/recover only).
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

REVOKE ALL ON FUNCTION public.get_my_user_type() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_user_type() TO authenticated;

REVOKE ALL ON FUNCTION public.has_right(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_right(TEXT) TO authenticated;

-- ============================================================================
-- 2. ENABLE ROW LEVEL SECURITY ON public.customer
-- ============================================================================

ALTER TABLE public.customer ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 3. 5 EXPLICIT IDEMPOTENT RLS POLICIES ON public.customer
-- ============================================================================

-- Policy 1: SELECT for USER (ACTIVE rows only, requires CUST_VIEW)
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
                AND record_status = 'ACTIVE'
            );
    ELSE
        ALTER POLICY customer_select_user_active
            ON public.customer
            TO authenticated
            USING (
                public.get_my_user_type() = 'USER'
                AND public.has_right('CUST_VIEW')
                AND record_status = 'ACTIVE'
            );
    END IF;
END
$$;

-- Policy 2: SELECT for ADMIN and SUPERADMIN (all rows including INACTIVE, requires CUST_VIEW)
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

-- Policy 3: INSERT for authenticated users with CUST_ADD right (ACTIVE rows only)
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
                AND record_status = 'ACTIVE'
            );
    ELSE
        ALTER POLICY customer_insert_with_cust_add
            ON public.customer
            TO authenticated
            WITH CHECK (
                public.has_right('CUST_ADD')
                AND record_status = 'ACTIVE'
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
                AND record_status = 'ACTIVE'
            )
            WITH CHECK (
                public.has_right('CUST_EDIT')
                AND record_status = 'ACTIVE'
            );
    ELSE
        ALTER POLICY customer_update_edit_with_cust_edit
            ON public.customer
            TO authenticated
            USING (
                public.has_right('CUST_EDIT')
                AND record_status = 'ACTIVE'
            )
            WITH CHECK (
                public.has_right('CUST_EDIT')
                AND record_status = 'ACTIVE'
            );
    END IF;
END
$$;

-- Policy 5: UPDATE (soft-deactivate to INACTIVE with CUST_DEL, or recover to ACTIVE for ADMIN/SUPERADMIN)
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
                (public.has_right('CUST_DEL') AND record_status = 'ACTIVE')
                OR (
                    public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                    AND record_status = 'INACTIVE'
                )
            )
            WITH CHECK (
                (public.has_right('CUST_DEL') AND record_status = 'INACTIVE')
                OR (
                    public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                    AND record_status = 'ACTIVE'
                )
            );
    ELSE
        ALTER POLICY customer_update_status_del_or_recover
            ON public.customer
            TO authenticated
            USING (
                (public.has_right('CUST_DEL') AND record_status = 'ACTIVE')
                OR (
                    public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                    AND record_status = 'INACTIVE'
                )
            )
            WITH CHECK (
                (public.has_right('CUST_DEL') AND record_status = 'INACTIVE')
                OR (
                    public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                    AND record_status = 'ACTIVE'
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
--   AND p.proname IN ('get_my_user_type', 'has_right')
-- ORDER BY p.proname;

-- ----------------------------------------------------------------------------
-- SECTION B: USER Role Verification (ACTIVE only, view=true, add/edit/del=false)
-- Replace <USER_UUID> with an ACTIVE 'USER' row from public."user"
-- having CUST_VIEW=1 and CUST_ADD/CUST_EDIT/CUST_DEL=0.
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
--        public.has_right('CUST_VIEW') AS can_view,
--        public.has_right('CUST_ADD')  AS can_add,
--        public.has_right('CUST_EDIT') AS can_edit,
--        public.has_right('CUST_DEL')  AS can_del;
--
-- -- Expect: inactive_visible = 0 and active_visible = count of ACTIVE customers
-- SELECT count(*) FILTER (WHERE record_status = 'ACTIVE')   AS active_visible,
--        count(*) FILTER (WHERE record_status = 'INACTIVE') AS inactive_visible
-- FROM public.customer;
--
-- -- Expect RLS violation (42501) when CUST_ADD = 0:
-- -- INSERT INTO public.customer (custno, custname, address, payterm, record_status, stamp)
-- -- VALUES ('T9901', 'Blocked User Insert', 'Test Address', 'COD', 'ACTIVE', 'ADD test');
--
-- -- Expect 0 rows updated (or RLS error) when CUST_EDIT = 0 / CUST_DEL = 0:
-- -- UPDATE public.customer SET custname = 'Blocked Edit' WHERE custno = 'C0001';
-- ROLLBACK;

-- ----------------------------------------------------------------------------
-- SECTION C: ADMIN Role Verification (sees ACTIVE + INACTIVE, CRUD + recover)
-- Replace <ADMIN_UUID> with an ACTIVE 'ADMIN' row from public."user"
-- having CUST_VIEW=1, CUST_ADD=1, CUST_EDIT=1, CUST_DEL=1.
-- ----------------------------------------------------------------------------
-- BEGIN;
-- SET LOCAL ROLE authenticated;
-- SELECT set_config(
--     'request.jwt.claims',
--     json_build_object('sub', '<ADMIN_UUID>', 'role', 'authenticated')::text,
--     true
-- );
--
-- SELECT public.get_my_user_type() AS my_role,
--        public.has_right('CUST_VIEW') AS can_view,
--        public.has_right('CUST_ADD')  AS can_add,
--        public.has_right('CUST_EDIT') AS can_edit,
--        public.has_right('CUST_DEL')  AS can_del;
--
-- -- Expect: sees both ACTIVE and INACTIVE customer rows
-- SELECT record_status, count(*) AS row_count
-- FROM public.customer
-- GROUP BY record_status
-- ORDER BY record_status;
--
-- -- Insert -> Edit -> Soft-Deactivate -> Recover (rolled back cleanly)
-- INSERT INTO public.customer (custno, custname, address, payterm, record_status, stamp)
-- VALUES ('T9902', 'Admin Test Cust', '100 Admin Way', '30D', 'ACTIVE', 'ADD admin_test');
--
-- UPDATE public.customer
-- SET custname = 'Admin Edited Cust', stamp = 'EDIT admin_test'
-- WHERE custno = 'T9902';
--
-- UPDATE public.customer
-- SET record_status = 'INACTIVE', stamp = 'DELETE admin_test'
-- WHERE custno = 'T9902';
--
-- UPDATE public.customer
-- SET record_status = 'ACTIVE', stamp = 'RECOVER admin_test'
-- WHERE custno = 'T9902';
--
-- SELECT custno, custname, record_status, stamp
-- FROM public.customer
-- WHERE custno = 'T9902';
-- ROLLBACK;

-- ----------------------------------------------------------------------------
-- SECTION D: SUPERADMIN Role Verification (jcesperanza@neu.edu.ph / superadmin.test@hopeinc.com)
-- Dynamically resolves the seeded ACTIVE SUPERADMIN UUID in a transaction.
-- ----------------------------------------------------------------------------
-- BEGIN;
-- SELECT set_config(
--     'request.jwt.claims',
--     json_build_object(
--         'sub', (
--             SELECT "userId"::text
--             FROM public."user"
--             WHERE lower(email) IN ('jcesperanza@neu.edu.ph', 'superadmin.test@hopeinc.com')
--               AND user_type = 'SUPERADMIN'
--               AND record_status = 'ACTIVE'
--             LIMIT 1
--         ),
--         'role', 'authenticated'
--     )::text,
--     true
-- );
-- SET LOCAL ROLE authenticated;
--
-- SELECT public.get_my_user_type() AS my_role,
--        public.has_right('CUST_VIEW') AS can_view,
--        public.has_right('CUST_ADD')  AS can_add,
--        public.has_right('CUST_EDIT') AS can_edit,
--        public.has_right('CUST_DEL')  AS can_del;
--
-- SELECT record_status, count(*) AS row_count
-- FROM public.customer
-- GROUP BY record_status
-- ORDER BY record_status;
--
-- INSERT INTO public.customer (custno, custname, address, payterm, record_status, stamp)
-- VALUES ('T9903', 'Super Test Cust', '200 Super Ave', '45D', 'ACTIVE', 'ADD superadmin_test');
--
-- UPDATE public.customer
-- SET custname = 'Super Edited Cust', stamp = 'EDIT superadmin_test'
-- WHERE custno = 'T9903';
--
-- UPDATE public.customer
-- SET record_status = 'INACTIVE', stamp = 'DELETE superadmin_test'
-- WHERE custno = 'T9903';
--
-- UPDATE public.customer
-- SET record_status = 'ACTIVE', stamp = 'RECOVER superadmin_test'
-- WHERE custno = 'T9903';
--
-- SELECT custno, custname, record_status, stamp
-- FROM public.customer
-- WHERE custno = 'T9903';
-- ROLLBACK;
