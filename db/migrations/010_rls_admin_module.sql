-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 010: ADMIN MODULE RLS & SUPERADMIN GUARD (PR #39 / SPEC #38)
-- Enables Row Level Security on all 5 Rights & Auth tables:
--   public."user", public."UserModule_Rights", public.user_module,
--   public."Module", public.rights
-- Enforces strict SUPERADMIN protection: ADMIN users with ADM_USER = 1 may
-- read all users/rights and modify only non-SUPERADMIN rows, while any UPDATE
-- or INSERT targeting a SUPERADMIN "userId" is strictly rejected unless the
-- caller (auth.uid()) is an ACTIVE SUPERADMIN.
-- Zero DELETE policies exist across all 5 tables (soft-delete only).
-- ============================================================================

-- ============================================================================
-- 1. SECURITY DEFINER HELPER FUNCTION (PREVENT 42P17 RECURSION & RLS BYPASS)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_target_superadmin(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public."user" AS u
        WHERE u."userId" = p_user_id
          AND u.user_type = 'SUPERADMIN'
    );
$$;

REVOKE ALL ON FUNCTION public.is_target_superadmin(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_target_superadmin(UUID) TO authenticated;

-- ============================================================================
-- 2. ENABLE ROW LEVEL SECURITY ON ALL 5 RIGHTS & AUTH TABLES
-- ============================================================================

ALTER TABLE public."user" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."UserModule_Rights" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_module ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Module" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rights ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 3. IDEMPOTENT RLS POLICIES ON public."user"
--    (Zero INSERT policies: provisioning happens via 004 trigger;
--     Zero DELETE policies: soft-deactivate via record_status = 'INACTIVE')
-- ============================================================================

-- Policy 1: SELECT own profile or all rows for ADMIN / SUPERADMIN
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'user'
          AND policyname = 'user_select_own_or_admin'
    ) THEN
        CREATE POLICY user_select_own_or_admin
            ON public."user"
            FOR SELECT
            TO authenticated
            USING (
                "userId" = auth.uid()
                OR public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
            );
    ELSE
        ALTER POLICY user_select_own_or_admin
            ON public."user"
            TO authenticated
            USING (
                "userId" = auth.uid()
                OR public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
            );
    END IF;
END
$$;

-- Policy 2: UPDATE non-SUPERADMIN rows for ADMIN with ADM_USER right
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'user'
          AND policyname = 'user_update_admin_non_superadmin'
    ) THEN
        CREATE POLICY user_update_admin_non_superadmin
            ON public."user"
            FOR UPDATE
            TO authenticated
            USING (
                public.get_my_user_type() = 'ADMIN'
                AND public.has_right('ADM_USER')
                AND user_type <> 'SUPERADMIN'
            )
            WITH CHECK (
                public.get_my_user_type() = 'ADMIN'
                AND public.has_right('ADM_USER')
                AND user_type <> 'SUPERADMIN'
            );
    ELSE
        ALTER POLICY user_update_admin_non_superadmin
            ON public."user"
            TO authenticated
            USING (
                public.get_my_user_type() = 'ADMIN'
                AND public.has_right('ADM_USER')
                AND user_type <> 'SUPERADMIN'
            )
            WITH CHECK (
                public.get_my_user_type() = 'ADMIN'
                AND public.has_right('ADM_USER')
                AND user_type <> 'SUPERADMIN'
            );
    END IF;
END
$$;

-- Policy 3: UPDATE any row for SUPERADMIN
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'user'
          AND policyname = 'user_update_superadmin_all'
    ) THEN
        CREATE POLICY user_update_superadmin_all
            ON public."user"
            FOR UPDATE
            TO authenticated
            USING (
                public.get_my_user_type() = 'SUPERADMIN'
            )
            WITH CHECK (
                public.get_my_user_type() = 'SUPERADMIN'
            );
    ELSE
        ALTER POLICY user_update_superadmin_all
            ON public."user"
            TO authenticated
            USING (
                public.get_my_user_type() = 'SUPERADMIN'
            )
            WITH CHECK (
                public.get_my_user_type() = 'SUPERADMIN'
            );
    END IF;
END
$$;

-- ============================================================================
-- 4. IDEMPOTENT RLS POLICIES ON public."UserModule_Rights"
--    (Zero DELETE policies)
-- ============================================================================

-- Policy 1: SELECT own rights or all rows for ADMIN / SUPERADMIN
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'UserModule_Rights'
          AND policyname = 'user_module_rights_select_own_or_admin'
    ) THEN
        CREATE POLICY user_module_rights_select_own_or_admin
            ON public."UserModule_Rights"
            FOR SELECT
            TO authenticated
            USING (
                "userId" = auth.uid()
                OR public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
            );
    ELSE
        ALTER POLICY user_module_rights_select_own_or_admin
            ON public."UserModule_Rights"
            TO authenticated
            USING (
                "userId" = auth.uid()
                OR public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
            );
    END IF;
END
$$;

-- Policy 2: INSERT rights for ADMIN with ADM_USER ONLY when target is non-SUPERADMIN
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'UserModule_Rights'
          AND policyname = 'user_module_rights_insert_admin_non_superadmin'
    ) THEN
        CREATE POLICY user_module_rights_insert_admin_non_superadmin
            ON public."UserModule_Rights"
            FOR INSERT
            TO authenticated
            WITH CHECK (
                public.get_my_user_type() = 'ADMIN'
                AND public.has_right('ADM_USER')
                AND NOT public.is_target_superadmin("userId")
            );
    ELSE
        ALTER POLICY user_module_rights_insert_admin_non_superadmin
            ON public."UserModule_Rights"
            TO authenticated
            WITH CHECK (
                public.get_my_user_type() = 'ADMIN'
                AND public.has_right('ADM_USER')
                AND NOT public.is_target_superadmin("userId")
            );
    END IF;
END
$$;

-- Policy 3: INSERT any rights row for SUPERADMIN
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'UserModule_Rights'
          AND policyname = 'user_module_rights_insert_superadmin_all'
    ) THEN
        CREATE POLICY user_module_rights_insert_superadmin_all
            ON public."UserModule_Rights"
            FOR INSERT
            TO authenticated
            WITH CHECK (
                public.get_my_user_type() = 'SUPERADMIN'
            );
    ELSE
        ALTER POLICY user_module_rights_insert_superadmin_all
            ON public."UserModule_Rights"
            TO authenticated
            WITH CHECK (
                public.get_my_user_type() = 'SUPERADMIN'
            );
    END IF;
END
$$;

-- Policy 4: UPDATE rights for ADMIN with ADM_USER ONLY when target is non-SUPERADMIN
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'UserModule_Rights'
          AND policyname = 'user_module_rights_update_admin_non_superadmin'
    ) THEN
        CREATE POLICY user_module_rights_update_admin_non_superadmin
            ON public."UserModule_Rights"
            FOR UPDATE
            TO authenticated
            USING (
                public.get_my_user_type() = 'ADMIN'
                AND public.has_right('ADM_USER')
                AND NOT public.is_target_superadmin("userId")
            )
            WITH CHECK (
                public.get_my_user_type() = 'ADMIN'
                AND public.has_right('ADM_USER')
                AND NOT public.is_target_superadmin("userId")
            );
    ELSE
        ALTER POLICY user_module_rights_update_admin_non_superadmin
            ON public."UserModule_Rights"
            TO authenticated
            USING (
                public.get_my_user_type() = 'ADMIN'
                AND public.has_right('ADM_USER')
                AND NOT public.is_target_superadmin("userId")
            )
            WITH CHECK (
                public.get_my_user_type() = 'ADMIN'
                AND public.has_right('ADM_USER')
                AND NOT public.is_target_superadmin("userId")
            );
    END IF;
END
$$;

-- Policy 5: UPDATE any rights row for SUPERADMIN
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'UserModule_Rights'
          AND policyname = 'user_module_rights_update_superadmin_all'
    ) THEN
        CREATE POLICY user_module_rights_update_superadmin_all
            ON public."UserModule_Rights"
            FOR UPDATE
            TO authenticated
            USING (
                public.get_my_user_type() = 'SUPERADMIN'
            )
            WITH CHECK (
                public.get_my_user_type() = 'SUPERADMIN'
            );
    ELSE
        ALTER POLICY user_module_rights_update_superadmin_all
            ON public."UserModule_Rights"
            TO authenticated
            USING (
                public.get_my_user_type() = 'SUPERADMIN'
            )
            WITH CHECK (
                public.get_my_user_type() = 'SUPERADMIN'
            );
    END IF;
END
$$;

-- ============================================================================
-- 5. IDEMPOTENT SELECT-ONLY RLS POLICIES ON "Module", rights, user_module
--    (Zero INSERT, UPDATE, or DELETE policies)
-- ============================================================================

-- Table: public."Module"
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'Module'
          AND policyname = 'module_select_authenticated'
    ) THEN
        CREATE POLICY module_select_authenticated
            ON public."Module"
            FOR SELECT
            TO authenticated
            USING (true);
    ELSE
        ALTER POLICY module_select_authenticated
            ON public."Module"
            TO authenticated
            USING (true);
    END IF;
END
$$;

-- Table: public.rights
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'rights'
          AND policyname = 'rights_select_authenticated'
    ) THEN
        CREATE POLICY rights_select_authenticated
            ON public.rights
            FOR SELECT
            TO authenticated
            USING (true);
    ELSE
        ALTER POLICY rights_select_authenticated
            ON public.rights
            TO authenticated
            USING (true);
    END IF;
END
$$;

-- Table: public.user_module
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'user_module'
          AND policyname = 'user_module_select_own_or_admin'
    ) THEN
        CREATE POLICY user_module_select_own_or_admin
            ON public.user_module
            FOR SELECT
            TO authenticated
            USING (
                "userId" = auth.uid()
                OR public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
            );
    ELSE
        ALTER POLICY user_module_select_own_or_admin
            ON public.user_module
            TO authenticated
            USING (
                "userId" = auth.uid()
                OR public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
            );
    END IF;
END
$$;

-- ============================================================================
-- 6. COMMENTED SQL VERIFICATION QUERIES (CATALOG, USER, ADMIN, SUPERADMIN)
--    Run manually inside Supabase SQL Editor or psql; each role check runs in
--    a transaction ending with ROLLBACK so no test mutations persist.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- SECTION A: Catalog Checks (RLS enabled on all 5 tables, 0 DELETE policies,
--            SELECT-only on Module/rights/user_module, SECURITY DEFINER
--            with SET search_path = '' on helper functions)
-- ----------------------------------------------------------------------------
-- SELECT
--     c.relname AS table_name,
--     c.relrowsecurity AS rls_enabled,
--     count(p.policyname)::BIGINT AS total_policy_count,
--     count(p.policyname) FILTER (WHERE p.cmd = 'SELECT')::BIGINT AS select_count,
--     count(p.policyname) FILTER (WHERE p.cmd = 'INSERT')::BIGINT AS insert_count,
--     count(p.policyname) FILTER (WHERE p.cmd = 'UPDATE')::BIGINT AS update_count,
--     count(p.policyname) FILTER (WHERE p.cmd = 'DELETE')::BIGINT AS hard_removal_policy_count
-- FROM pg_class AS c
-- JOIN pg_namespace AS n ON n.oid = c.relnamespace
-- LEFT JOIN pg_policies AS p
--   ON p.schemaname = n.nspname
--  AND p.tablename = c.relname
-- WHERE n.nspname = 'public'
--   AND c.relname IN ('user', 'UserModule_Rights', 'user_module', 'Module', 'rights')
-- GROUP BY c.relname, c.relrowsecurity
-- ORDER BY c.relname;
--
-- SELECT tablename, policyname, cmd, roles, qual, with_check
-- FROM pg_policies
-- WHERE schemaname = 'public'
--   AND tablename IN ('user', 'UserModule_Rights', 'user_module', 'Module', 'rights')
-- ORDER BY tablename, policyname;
--
-- SELECT p.proname, p.prosecdef, p.proconfig
-- FROM pg_proc AS p
-- JOIN pg_namespace AS n ON n.oid = p.pronamespace
-- WHERE n.nspname = 'public'
--   AND p.proname IN ('get_my_user_type', 'has_right', 'is_target_superadmin')
-- ORDER BY p.proname;

-- ----------------------------------------------------------------------------
-- SECTION B: USER Role Verification (own profile/rights only; updates blocked)
-- Replace <USER_UUID> with an ACTIVE 'USER' row from public."user".
-- ----------------------------------------------------------------------------
-- BEGIN;
-- SET LOCAL ROLE authenticated;
-- SELECT set_config(
--     'request.jwt.claims',
--     json_build_object('sub', '<USER_UUID>', 'role', 'authenticated')::text,
--     true
-- );
--
-- -- Expect: visible_user_count = 1 (own row only)
-- SELECT count(*) AS visible_user_count FROM public."user";
-- -- Expect: visible_rights_count = 9 (own rights only)
-- SELECT count(*) AS visible_rights_count FROM public."UserModule_Rights";
--
-- -- Expect 0 rows updated when USER attempts to modify own or another user row:
-- UPDATE public."user"
-- SET user_type = 'ADMIN'
-- WHERE "userId" = '<USER_UUID>'::uuid;
--
-- -- Expect 0 rows updated when USER attempts to modify own rights:
-- UPDATE public."UserModule_Rights"
-- SET "hasRight" = 1
-- WHERE "userId" = '<USER_UUID>'::uuid
--   AND "rightCode" = 'ADM_USER';
-- ROLLBACK;

-- ----------------------------------------------------------------------------
-- SECTION C: ADMIN Role Verification (can read all & update non-SUPERADMIN;
--            STRICTLY REJECTED on any SUPERADMIN row in "user" or
--            "UserModule_Rights")
-- Replace <ADMIN_UUID> with an ACTIVE 'ADMIN' row having ADM_USER = 1,
-- and <USER_UUID> with an ACTIVE 'USER' row.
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
--        public.has_right('ADM_USER') AS can_admin_users;
--
-- -- 1) Allowed: ADMIN reads all users and updates a non-SUPERADMIN user row
-- UPDATE public."user"
-- SET record_status = 'ACTIVE', stamp = 'EDIT admin_test'
-- WHERE "userId" = '<USER_UUID>'::uuid;
--
-- -- 2) Allowed: ADMIN updates a non-SUPERADMIN UserModule_Rights row
-- UPDATE public."UserModule_Rights"
-- SET "hasRight" = 1
-- WHERE "userId" = '<USER_UUID>'::uuid
--   AND "moduleCode" = 'Cust_Mod'
--   AND "rightCode" = 'CUST_ADD';
--
-- -- 3) BLOCKED: ADMIN attempts to deactivate/update a SUPERADMIN row in public."user"
-- --    Expect: 0 rows updated; SUPERADMIN record_status remains 'ACTIVE'.
-- UPDATE public."user"
-- SET record_status = 'INACTIVE', stamp = 'HACK admin_attempt'
-- WHERE user_type = 'SUPERADMIN';
--
-- SELECT "userId", email, user_type, record_status
-- FROM public."user"
-- WHERE user_type = 'SUPERADMIN';
--
-- -- 4) BLOCKED: ADMIN attempts to escalate a non-SUPERADMIN user to 'SUPERADMIN'
-- --    Expect: ERROR 42501 (new row violates row-level security policy for table "user").
-- -- UPDATE public."user"
-- -- SET user_type = 'SUPERADMIN'
-- -- WHERE "userId" = '<USER_UUID>'::uuid;
--
-- -- 5) BLOCKED: ADMIN attempts to update a SUPERADMIN row in public."UserModule_Rights"
-- --    Expect: 0 rows updated; "hasRight" remains 1.
-- UPDATE public."UserModule_Rights"
-- SET "hasRight" = 0
-- WHERE "userId" = (
--     SELECT "userId"
--     FROM public."user"
--     WHERE user_type = 'SUPERADMIN'
--     ORDER BY email
--     LIMIT 1
-- )
--   AND "rightCode" = 'ADM_USER';
--
-- SELECT "userId", "moduleCode", "rightCode", "hasRight"
-- FROM public."UserModule_Rights"
-- WHERE "userId" = (
--     SELECT "userId"
--     FROM public."user"
--     WHERE user_type = 'SUPERADMIN'
--     ORDER BY email
--     LIMIT 1
-- )
--   AND "rightCode" = 'ADM_USER';
--
-- -- 6) BLOCKED: ADMIN attempts to INSERT a "UserModule_Rights" row for a SUPERADMIN
-- --    Expect: ERROR 42501 (new row violates row-level security policy for table "UserModule_Rights").
-- -- INSERT INTO public."UserModule_Rights" ("userId", "moduleCode", "rightCode", "hasRight")
-- -- SELECT "userId", 'Adm_Mod', 'ADM_USER', 0
-- -- FROM public."user"
-- -- WHERE user_type = 'SUPERADMIN'
-- -- LIMIT 1;
-- ROLLBACK;

-- ----------------------------------------------------------------------------
-- SECTION D: SUPERADMIN Role Verification (full read/update on "user" and
--            full read/insert/update on "UserModule_Rights")
-- Dynamically resolves a seeded ACTIVE SUPERADMIN UUID inside a transaction.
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
--        public.has_right('ADM_USER') AS can_admin_users;
--
-- -- Expect: SUPERADMIN can update non-SUPERADMIN and SUPERADMIN rows (rolled back)
-- UPDATE public."user"
-- SET stamp = 'EDIT superadmin_verify'
-- WHERE user_type = 'SUPERADMIN';
--
-- UPDATE public."UserModule_Rights"
-- SET "hasRight" = 1
-- WHERE "userId" = auth.uid()
--   AND "rightCode" = 'ADM_USER';
-- ROLLBACK;
