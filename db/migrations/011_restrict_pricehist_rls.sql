-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 011: RESTRICT PRICEHIST WRITE RLS
-- Drops overly broad INSERT / UPDATE / ALL RLS policies on public.pricehist
-- (including migration 010 policies that permitted any PROD_VIEW / PRICE_VIEW
-- user to write), keeps SELECT open for authenticated users with module access,
-- and restricts INSERT and UPDATE exclusively to active SUPERADMIN users or
-- active users holding explicit Products add/edit rights in "UserModule_Rights".
-- ============================================================================

-- ============================================================================
-- 1. ENSURE RLS ENABLED & PRIVILEGE BOUNDARIES (NO HARD DELETE / TRUNCATE)
-- ============================================================================

ALTER TABLE public.pricehist ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.pricehist TO authenticated;
REVOKE DELETE, TRUNCATE ON public.pricehist FROM authenticated;

-- ============================================================================
-- 2. SECURITY DEFINER WRITE-PERMISSION HELPER (PREVENT 42P17 RLS RECURSION)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.can_write_pricehist(p_action TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT
        public.get_my_user_type() = 'SUPERADMIN'
        OR EXISTS (
            SELECT 1
            FROM public."user" AS u
            JOIN public.user_module AS um
              ON um."userId" = u."userId"
             AND um."moduleCode" = 'Prod_Mod'
            JOIN public."UserModule_Rights" AS umr
              ON umr."userId" = u."userId"
             AND umr."moduleCode" = um."moduleCode"
             AND umr."hasRight" = 1
            WHERE u."userId" = auth.uid()
              AND u.record_status = 'ACTIVE'
              AND (
                  (
                      upper(COALESCE(p_action, '')) = 'ADD'
                      AND upper(umr."rightCode") IN ('PROD_ADD', 'PRICE_ADD', 'CAN_ADD')
                  )
                  OR (
                      upper(COALESCE(p_action, '')) = 'EDIT'
                      AND upper(umr."rightCode") IN ('PROD_EDIT', 'PRICE_EDIT', 'CAN_EDIT')
                  )
              )
        );
$$;

REVOKE ALL ON FUNCTION public.can_write_pricehist(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_write_pricehist(TEXT) TO authenticated;

-- ============================================================================
-- 3. DROP ANY OVERLY BROAD INSERT / UPDATE / ALL POLICIES ON public.pricehist
-- ============================================================================

DROP POLICY IF EXISTS pricehist_insert_product_or_superadmin ON public.pricehist;
DROP POLICY IF EXISTS pricehist_update_product_or_superadmin ON public.pricehist;

DO $$
DECLARE
    v_pol RECORD;
BEGIN
    FOR v_pol IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'pricehist'
          AND cmd IN ('INSERT', 'UPDATE', 'ALL')
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.pricehist', v_pol.policyname);
    END LOOP;
END
$$;

-- ============================================================================
-- 4. KEEP SELECT OPEN FOR AUTHENTICATED USERS WITH MODULE ACCESS
-- ============================================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'pricehist'
          AND policyname = 'pricehist_select_authenticated'
    ) THEN
        CREATE POLICY pricehist_select_authenticated
            ON public.pricehist
            FOR SELECT
            TO authenticated
            USING (
                public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                OR (
                    public.get_my_user_type() IS NOT NULL
                    AND (
                        public.has_right('PROD_VIEW')
                        OR public.has_right('PRICE_VIEW')
                        OR public.has_right('SALES_VIEW')
                        OR public.has_right('SD_VIEW')
                    )
                    AND NOT is_deleted
                )
            );
    ELSE
        ALTER POLICY pricehist_select_authenticated
            ON public.pricehist
            TO authenticated
            USING (
                public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                OR (
                    public.get_my_user_type() IS NOT NULL
                    AND (
                        public.has_right('PROD_VIEW')
                        OR public.has_right('PRICE_VIEW')
                        OR public.has_right('SALES_VIEW')
                        OR public.has_right('SD_VIEW')
                    )
                    AND NOT is_deleted
                )
            );
    END IF;
END
$$;

-- ============================================================================
-- 5. RESTRICTED INSERT & UPDATE POLICIES ON public.pricehist
-- ============================================================================

CREATE POLICY pricehist_insert_superadmin_or_prod_add
    ON public.pricehist
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.can_write_pricehist('ADD')
        AND NOT is_deleted
    );

CREATE POLICY pricehist_update_superadmin_or_prod_edit
    ON public.pricehist
    FOR UPDATE
    TO authenticated
    USING (
        public.can_write_pricehist('EDIT')
        AND NOT is_deleted
    )
    WITH CHECK (
        public.can_write_pricehist('EDIT')
        AND NOT is_deleted
    );

-- ============================================================================
-- 6. COMMENTED SQL VERIFICATION QUERIES (CATALOG & ROLLBACK ROLE CHECKS)
--    Run manually inside Supabase SQL Editor or psql after applying 001-011.
-- ============================================================================

-- -- A. Catalog inspection: verify RLS enabled, 1 SELECT + 1 INSERT + 1 UPDATE policy
-- SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
-- FROM pg_class c
-- JOIN pg_namespace n ON n.oid = c.relnamespace
-- WHERE n.nspname = 'public'
--   AND c.relname = 'pricehist';
--
-- SELECT policyname, cmd, roles, qual, with_check
-- FROM pg_policies
-- WHERE schemaname = 'public'
--   AND tablename = 'pricehist'
-- ORDER BY cmd, policyname;
--
-- -- B. Normal USER with PROD_VIEW=1 & PRICE_VIEW=1 (SELECT allowed, INSERT/UPDATE -> 42501)
-- BEGIN;
-- SET LOCAL ROLE authenticated;
-- SELECT set_config(
--     'request.jwt.claims',
--     json_build_object('sub', '<NORMAL_USER_UUID>', 'email', 'user@hopeinc.com', 'role', 'authenticated')::text,
--     true
-- );
-- SELECT count(*) FROM public.pricehist; -- Expect PASS
-- INSERT INTO public.pricehist (effdate, prodcode, unitprice, is_deleted)
-- VALUES ('2026-12-10', 'PC0001', 499.00, false); -- Expect 42501 RLS error
-- UPDATE public.pricehist
-- SET unitprice = 525.00
-- WHERE prodcode = 'PC0001' AND NOT is_deleted; -- Expect 42501 RLS error
-- ROLLBACK;
--
-- -- C. SUPERADMIN verification (SELECT, INSERT, UPDATE allowed; DELETE revoked)
-- BEGIN;
-- SET LOCAL ROLE authenticated;
-- SELECT set_config(
--     'request.jwt.claims',
--     json_build_object('sub', '<SUPERADMIN_UUID>', 'email', 'jcesperanza@neu.edu.ph', 'role', 'authenticated')::text,
--     true
-- );
-- INSERT INTO public.pricehist (effdate, prodcode, unitprice, is_deleted)
-- VALUES ('2026-12-10', 'PC0001', 499.00, false);
-- UPDATE public.pricehist
-- SET unitprice = 525.00
-- WHERE effdate = '2026-12-10' AND prodcode = 'PC0001' AND NOT is_deleted;
-- SELECT effdate, prodcode, unitprice, stamp FROM public.pricehist
-- WHERE effdate = '2026-12-10' AND prodcode = 'PC0001';
-- ROLLBACK;
