-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 010: PRICEHIST WRITE RLS & AUDIT EMAIL FALLBACK
-- Updates public.audit_user() to fall back to NULLIF(auth.jwt() ->> 'email', '')
-- before session_user::text, enables RLS on public.pricehist, grants INSERT
-- and UPDATE privileges to authenticated (while keeping DELETE/TRUNCATE revoked),
-- and creates idempotent INSERT and UPDATE RLS policies on public.pricehist for
-- authenticated users with Product/SuperAdmin rights.
-- ============================================================================

-- ============================================================================
-- 1. RESOLVE ACTUAL LOGGED-IN USER IN audit_user() (INCLUDING JWT EMAIL)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.audit_user() RETURNS TEXT
LANGUAGE sql STABLE AS $$
    SELECT COALESCE(
        NULLIF(current_setting('app.username', true), ''),
        NULLIF(public.get_my_username(), ''),
        NULLIF(auth.jwt() ->> 'email', ''),
        session_user::text
    );
$$;

-- ============================================================================
-- 2. ENABLE RLS & GRANT INSERT / UPDATE ON public.pricehist (NO HARD DELETE)
-- ============================================================================

ALTER TABLE public.pricehist ENABLE ROW LEVEL SECURITY;

GRANT INSERT, UPDATE ON public.pricehist TO authenticated;
REVOKE DELETE, TRUNCATE ON public.pricehist FROM authenticated;

-- ============================================================================
-- 3. IDEMPOTENT INSERT & UPDATE RLS POLICIES ON public.pricehist
-- ============================================================================

-- Policy 1: INSERT for authenticated users with PROD_VIEW, PRICE_VIEW, or SUPERADMIN
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'pricehist'
          AND policyname = 'pricehist_insert_product_or_superadmin'
    ) THEN
        CREATE POLICY pricehist_insert_product_or_superadmin
            ON public.pricehist
            FOR INSERT
            TO authenticated
            WITH CHECK (
                (
                    public.get_my_user_type() = 'SUPERADMIN'
                    OR public.has_right('PROD_VIEW')
                    OR public.has_right('PRICE_VIEW')
                )
                AND NOT is_deleted
            );
    ELSE
        ALTER POLICY pricehist_insert_product_or_superadmin
            ON public.pricehist
            TO authenticated
            WITH CHECK (
                (
                    public.get_my_user_type() = 'SUPERADMIN'
                    OR public.has_right('PROD_VIEW')
                    OR public.has_right('PRICE_VIEW')
                )
                AND NOT is_deleted
            );
    END IF;
END
$$;

-- Policy 2: UPDATE for authenticated users with PROD_VIEW, PRICE_VIEW, or SUPERADMIN
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'pricehist'
          AND policyname = 'pricehist_update_product_or_superadmin'
    ) THEN
        CREATE POLICY pricehist_update_product_or_superadmin
            ON public.pricehist
            FOR UPDATE
            TO authenticated
            USING (
                (
                    public.get_my_user_type() = 'SUPERADMIN'
                    OR public.has_right('PROD_VIEW')
                    OR public.has_right('PRICE_VIEW')
                )
                AND NOT is_deleted
            )
            WITH CHECK (
                (
                    public.get_my_user_type() = 'SUPERADMIN'
                    OR public.has_right('PROD_VIEW')
                    OR public.has_right('PRICE_VIEW')
                )
                AND NOT is_deleted
            );
    ELSE
        ALTER POLICY pricehist_update_product_or_superadmin
            ON public.pricehist
            TO authenticated
            USING (
                (
                    public.get_my_user_type() = 'SUPERADMIN'
                    OR public.has_right('PROD_VIEW')
                    OR public.has_right('PRICE_VIEW')
                )
                AND NOT is_deleted
            )
            WITH CHECK (
                (
                    public.get_my_user_type() = 'SUPERADMIN'
                    OR public.has_right('PROD_VIEW')
                    OR public.has_right('PRICE_VIEW')
                )
                AND NOT is_deleted
            );
    END IF;
END
$$;

-- ============================================================================
-- 4. COMMENTED SQL VERIFICATION QUERIES (CATALOG & ROLLBACK MUTATION CHECKS)
--    Run manually inside Supabase SQL Editor or psql after applying 001-010.
-- ============================================================================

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
-- ORDER BY policyname;
--
-- BEGIN;
-- SET LOCAL ROLE authenticated;
-- SELECT set_config(
--     'request.jwt.claims',
--     json_build_object('sub', '<USER_UUID>', 'email', 'staff@hopeinc.com', 'role', 'authenticated')::text,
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
