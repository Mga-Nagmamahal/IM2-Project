-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 011: RECONCILE RBAC, RLS & REPORTING VIEWS
--   1. Ensures public.audit_user() resolves app.username, JWT email, or
--      session_user::text.
--   2. Hardens SECURITY DEFINER RBAC helpers (can_write_pricehist,
--      is_superadmin_user) with SET search_path = ''.
--   3. Locks down sales, salesdetail, product (SELECT-only) and restricts
--      pricehist INSERT/UPDATE to SUPERADMIN or explicit Prod_Mod write rights.
--   4. Enforces RLS on "user", "UserModule_Rights", "Module", user_module, and
--      rights so ADMIN users cannot modify SUPERADMIN rows at the DB layer.
--   5. Rebuilds product_current_price, customer_sales_summary, and
--      product_revenue strictly on top of *_active views with security_invoker.
-- ============================================================================

-- ============================================================================
-- 1. AUDIT IDENTITY RESOLUTION (audit_user)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.audit_user()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE(
        NULLIF(current_setting('app.username', true), ''),
        NULLIF(auth.jwt() ->> 'email', ''),
        session_user::text
    );
$$;

-- ============================================================================
-- 2. SECURITY DEFINER RBAC HELPERS (PREVENT 42P17 RLS RECURSION)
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

CREATE OR REPLACE FUNCTION public.is_superadmin_user(p_user_id UUID)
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

REVOKE ALL ON FUNCTION public.can_write_pricehist(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_write_pricehist(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.is_superadmin_user(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_superadmin_user(UUID) TO authenticated;

-- ============================================================================
-- 3. LOCK DOWN sales, salesdetail, product (SELECT-ONLY) & pricehist WRITES
-- ============================================================================

ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salesdetail ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricehist ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.sales, public.salesdetail, public.product FROM authenticated;
GRANT SELECT ON public.sales, public.salesdetail, public.product TO authenticated;

GRANT SELECT, INSERT, UPDATE ON public.pricehist TO authenticated;
REVOKE DELETE, TRUNCATE ON public.pricehist FROM authenticated;

DO $$
DECLARE
    v_pol RECORD;
BEGIN
    FOR v_pol IN
        SELECT tablename, policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename IN ('sales', 'salesdetail', 'product', 'pricehist')
          AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_pol.policyname, v_pol.tablename);
    END LOOP;
END
$$;

DO $$
DECLARE
    v_tbl TEXT;
    v_pol TEXT;
BEGIN
    FOREACH v_tbl IN ARRAY ARRAY['sales', 'salesdetail', 'product']
    LOOP
        v_pol := v_tbl || '_select_authenticated';
        IF NOT EXISTS (
            SELECT 1
            FROM pg_policies
            WHERE schemaname = 'public'
              AND tablename = v_tbl
              AND policyname = v_pol
        ) THEN
            EXECUTE format(
                'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (
                    public.get_my_user_type() IN (''ADMIN'', ''SUPERADMIN'')
                    OR (
                        public.get_my_user_type() IS NOT NULL
                        AND NOT is_deleted
                    )
                )',
                v_pol,
                v_tbl
            );
        ELSE
            EXECUTE format(
                'ALTER POLICY %I ON public.%I TO authenticated USING (
                    public.get_my_user_type() IN (''ADMIN'', ''SUPERADMIN'')
                    OR (
                        public.get_my_user_type() IS NOT NULL
                        AND NOT is_deleted
                    )
                )',
                v_pol,
                v_tbl
            );
        END IF;
    END LOOP;
END
$$;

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
-- 4. PROTECT SUPERADMIN ROWS IN "user" & "UserModule_Rights" AT RLS LEVEL
-- ============================================================================

ALTER TABLE public."user" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."UserModule_Rights" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Module" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_module ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rights ENABLE ROW LEVEL SECURITY;

REVOKE DELETE, TRUNCATE ON public."user", public."UserModule_Rights", public."Module", public.user_module, public.rights FROM authenticated;
GRANT SELECT, UPDATE ON public."user" TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public."UserModule_Rights" TO authenticated;
GRANT SELECT ON public."Module", public.user_module, public.rights TO authenticated;

DO $$
DECLARE
    v_pol RECORD;
BEGIN
    FOR v_pol IN
        SELECT tablename, policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename IN ('user', 'UserModule_Rights')
          AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_pol.policyname, v_pol.tablename);
    END LOOP;
END
$$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'user'
          AND policyname = 'user_select_self_or_admin'
    ) THEN
        CREATE POLICY user_select_self_or_admin
            ON public."user"
            FOR SELECT
            TO authenticated
            USING (
                "userId" = auth.uid()
                OR public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                OR public.has_right('ADM_USER')
            );
    ELSE
        ALTER POLICY user_select_self_or_admin
            ON public."user"
            TO authenticated
            USING (
                "userId" = auth.uid()
                OR public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                OR public.has_right('ADM_USER')
            );
    END IF;
END
$$;

CREATE POLICY user_update_admin_non_superadmin
    ON public."user"
    FOR UPDATE
    TO authenticated
    USING (
        public.get_my_user_type() = 'SUPERADMIN'
        OR (
            (
                public.get_my_user_type() = 'ADMIN'
                OR public.has_right('ADM_USER')
            )
            AND user_type <> 'SUPERADMIN'
        )
    )
    WITH CHECK (
        public.get_my_user_type() = 'SUPERADMIN'
        OR (
            (
                public.get_my_user_type() = 'ADMIN'
                OR public.has_right('ADM_USER')
            )
            AND user_type <> 'SUPERADMIN'
        )
    );

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'UserModule_Rights'
          AND policyname = 'umr_select_self_or_admin'
    ) THEN
        CREATE POLICY umr_select_self_or_admin
            ON public."UserModule_Rights"
            FOR SELECT
            TO authenticated
            USING (
                "userId" = auth.uid()
                OR public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                OR public.has_right('ADM_USER')
            );
    ELSE
        ALTER POLICY umr_select_self_or_admin
            ON public."UserModule_Rights"
            TO authenticated
            USING (
                "userId" = auth.uid()
                OR public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                OR public.has_right('ADM_USER')
            );
    END IF;
END
$$;

CREATE POLICY umr_insert_admin_non_superadmin
    ON public."UserModule_Rights"
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.get_my_user_type() = 'SUPERADMIN'
        OR (
            (
                public.get_my_user_type() = 'ADMIN'
                OR public.has_right('ADM_USER')
            )
            AND NOT public.is_superadmin_user("userId")
        )
    );

CREATE POLICY umr_update_admin_non_superadmin
    ON public."UserModule_Rights"
    FOR UPDATE
    TO authenticated
    USING (
        public.get_my_user_type() = 'SUPERADMIN'
        OR (
            (
                public.get_my_user_type() = 'ADMIN'
                OR public.has_right('ADM_USER')
            )
            AND NOT public.is_superadmin_user("userId")
        )
    )
    WITH CHECK (
        public.get_my_user_type() = 'SUPERADMIN'
        OR (
            (
                public.get_my_user_type() = 'ADMIN'
                OR public.has_right('ADM_USER')
            )
            AND NOT public.is_superadmin_user("userId")
        )
    );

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
            USING (public.get_my_user_type() IS NOT NULL);
    ELSE
        ALTER POLICY module_select_authenticated
            ON public."Module"
            TO authenticated
            USING (public.get_my_user_type() IS NOT NULL);
    END IF;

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
            USING (public.get_my_user_type() IS NOT NULL);
    ELSE
        ALTER POLICY rights_select_authenticated
            ON public.rights
            TO authenticated
            USING (public.get_my_user_type() IS NOT NULL);
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'user_module'
          AND policyname = 'user_module_select_self_or_admin'
    ) THEN
        CREATE POLICY user_module_select_self_or_admin
            ON public.user_module
            FOR SELECT
            TO authenticated
            USING (
                "userId" = auth.uid()
                OR public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                OR public.has_right('ADM_USER')
            );
    ELSE
        ALTER POLICY user_module_select_self_or_admin
            ON public.user_module
            TO authenticated
            USING (
                "userId" = auth.uid()
                OR public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                OR public.has_right('ADM_USER')
            );
    END IF;
END
$$;

-- ============================================================================
-- 5. REPORTING VIEWS FILTERING SOFT-DELETED ROWS VIA *_active VIEWS
-- ============================================================================

CREATE OR REPLACE VIEW public.product_current_price AS
SELECT
    p.prodcode,
    p.description,
    p.unit,
    p.stamp,
    ph.unitprice,
    ph.unitprice AS current_unit_price,
    ph.effdate,
    ph.effdate AS current_eff_date
FROM public.product_active AS p
LEFT JOIN (
    SELECT DISTINCT ON (prodcode)
        prodcode,
        effdate,
        unitprice
    FROM public.pricehist_active
    ORDER BY prodcode, effdate DESC
) AS ph
  ON ph.prodcode = p.prodcode;

ALTER VIEW public.product_current_price SET (security_invoker = true);
REVOKE ALL ON public.product_current_price FROM PUBLIC;
GRANT SELECT ON public.product_current_price TO authenticated;

CREATE OR REPLACE VIEW public.customer_sales_summary AS
SELECT
    c.custno,
    c.custname,
    c.is_deleted,
    c.stamp,
    COALESCE(COUNT(DISTINCT s.transno), 0)::integer AS total_transactions,
    COALESCE(SUM(sd.quantity * resolved_price.unitprice), 0)::numeric(12,2) AS total_spend,
    MAX(s.salesdate) AS last_sale_date
FROM public.customer_active AS c
LEFT JOIN public.sales_active AS s
  ON s.custno = c.custno
LEFT JOIN public.salesdetail_active AS sd
  ON sd.transno = s.transno
LEFT JOIN public.product_active AS p
  ON p.prodcode = sd.prodcode
LEFT JOIN LATERAL (
    SELECT
        COALESCE(
            (
                SELECT ph.unitprice
                FROM public.pricehist_active AS ph
                WHERE ph.prodcode = sd.prodcode
                  AND ph.effdate <= s.salesdate
                ORDER BY ph.effdate DESC
                LIMIT 1
            ),
            (
                SELECT pcp.unitprice
                FROM public.product_current_price AS pcp
                WHERE pcp.prodcode = p.prodcode
                LIMIT 1
            )
        ) AS unitprice
) AS resolved_price
  ON sd.prodcode IS NOT NULL
GROUP BY c.custno, c.custname, c.is_deleted, c.stamp;

ALTER VIEW public.customer_sales_summary SET (security_invoker = true);
REVOKE ALL ON public.customer_sales_summary FROM PUBLIC;
GRANT SELECT ON public.customer_sales_summary TO authenticated;

CREATE OR REPLACE VIEW public.product_revenue AS
SELECT
    p.prodcode,
    p.description,
    p.unit,
    pcp.current_unit_price,
    COALESCE(SUM(sd.quantity), 0)::numeric(12,2) AS total_quantity_sold,
    COALESCE(SUM(sd.quantity * COALESCE(resolved_price.unitprice, pcp.current_unit_price, 0)), 0)::numeric(14,2) AS total_revenue
FROM public.product_active AS p
LEFT JOIN public.product_current_price AS pcp
  ON pcp.prodcode = p.prodcode
LEFT JOIN public.salesdetail_active AS sd
  ON sd.prodcode = p.prodcode
LEFT JOIN public.sales_active AS s
  ON s.transno = sd.transno
LEFT JOIN LATERAL (
    SELECT ph.unitprice
    FROM public.pricehist_active AS ph
    WHERE ph.prodcode = sd.prodcode
      AND s.salesdate IS NOT NULL
      AND ph.effdate <= s.salesdate
    ORDER BY ph.effdate DESC
    LIMIT 1
) AS resolved_price
  ON sd.transno IS NOT NULL AND s.transno IS NOT NULL
GROUP BY p.prodcode, p.description, p.unit, pcp.current_unit_price;

ALTER VIEW public.product_revenue SET (security_invoker = true);
REVOKE ALL ON public.product_revenue FROM PUBLIC;
GRANT SELECT ON public.product_revenue TO authenticated;

-- ============================================================================
-- 6. COMMENTED SQL VERIFICATION QUERIES (CATALOG & ROLLBACK ROLE CHECKS)
-- ============================================================================

-- SELECT tablename, policyname, cmd, roles, qual, with_check
-- FROM pg_policies
-- WHERE schemaname = 'public'
--   AND tablename IN ('sales', 'salesdetail', 'product', 'pricehist', 'user', 'UserModule_Rights')
-- ORDER BY tablename, cmd, policyname;
--
-- BEGIN;
-- SET LOCAL ROLE authenticated;
-- SELECT set_config(
--     'request.jwt.claims',
--     json_build_object('sub', '<ADMIN_UUID>', 'email', 'admin@hopeinc.com', 'role', 'authenticated')::text,
--     true
-- );
-- UPDATE public."user" SET record_status = 'INACTIVE' WHERE user_type = 'SUPERADMIN'; -- Expect 0 rows updated / RLS block
-- UPDATE public."UserModule_Rights" SET "hasRight" = 0 WHERE public.is_superadmin_user("userId"); -- Expect 0 rows updated / RLS block
-- ROLLBACK;
