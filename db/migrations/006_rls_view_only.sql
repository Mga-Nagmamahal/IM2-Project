-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 006: VIEW-ONLY TABLES, AUDIT_LOG & ACTIVE VIEWS RLS
-- Enables Row Level Security on the 9 remaining HopeDB tables (employee,
-- department, job, jobhistory, sales, salesdetail, product, payment, pricehist)
-- and public.audit_log, enforces SELECT-only policies for authenticated users,
-- sets security_invoker = true on all 10 <table>_active views, and revokes
-- hard DELETE/TRUNCATE privileges from authenticated.
-- ============================================================================

-- ============================================================================
-- 1. ENABLE ROW LEVEL SECURITY ON THE 9 VIEW-ONLY HOPEDB TABLES + audit_log
-- ============================================================================

ALTER TABLE public.employee ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.department ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jobhistory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salesdetail ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricehist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 2. SELECT-ONLY IDEMPOTENT RLS POLICIES FOR AUTHENTICATED USERS
-- ============================================================================

DO $$
DECLARE
    v_tbl TEXT;
    v_pol TEXT;
BEGIN
    FOREACH v_tbl IN ARRAY ARRAY[
        'employee',
        'department',
        'job',
        'jobhistory',
        'sales',
        'salesdetail',
        'product',
        'payment',
        'pricehist'
    ]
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
                    public.get_my_user_type() IS NOT NULL
                    AND (
                        public.get_my_user_type() IN (''ADMIN'', ''SUPERADMIN'')
                        OR NOT is_deleted
                    )
                )',
                v_pol,
                v_tbl
            );
        ELSE
            EXECUTE format(
                'ALTER POLICY %I ON public.%I TO authenticated USING (
                    public.get_my_user_type() IS NOT NULL
                    AND (
                        public.get_my_user_type() IN (''ADMIN'', ''SUPERADMIN'')
                        OR NOT is_deleted
                    )
                )',
                v_pol,
                v_tbl
            );
        END IF;
    END LOOP;
END
$$;

-- audit_log: SELECT-only for ADMIN / SUPERADMIN / ADM_USER (append-only via triggers)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'audit_log'
          AND policyname = 'audit_log_select_admin'
    ) THEN
        CREATE POLICY audit_log_select_admin
            ON public.audit_log
            FOR SELECT
            TO authenticated
            USING (
                public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                OR public.has_right('ADM_USER')
            );
    ELSE
        ALTER POLICY audit_log_select_admin
            ON public.audit_log
            TO authenticated
            USING (
                public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')
                OR public.has_right('ADM_USER')
            );
    END IF;
END
$$;

-- ============================================================================
-- 3. SECURE ALL 10 <table>_active VIEWS (security_invoker + SELECT GRANTS)
-- ============================================================================

DO $$
DECLARE
    v_view TEXT;
BEGIN
    FOREACH v_view IN ARRAY ARRAY[
        'employee_active',
        'department_active',
        'job_active',
        'jobhistory_active',
        'customer_active',
        'sales_active',
        'salesdetail_active',
        'product_active',
        'payment_active',
        'pricehist_active'
    ]
    LOOP
        EXECUTE format('ALTER VIEW public.%I SET (security_invoker = true)', v_view);
        EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC', v_view);
        EXECUTE format('GRANT SELECT ON public.%I TO authenticated', v_view);
    END LOOP;
END
$$;

-- ============================================================================
-- 4. DEFENSE-IN-DEPTH: REVOKE HARD DELETE & TRUNCATE FROM authenticated
-- ============================================================================

REVOKE DELETE, TRUNCATE ON public.employee, public.department, public.job,
    public.jobhistory, public.customer, public.sales, public.salesdetail,
    public.product, public.payment, public.pricehist, public.audit_log
FROM authenticated;

GRANT SELECT ON public.audit_log TO authenticated;

-- ============================================================================
-- 5. VERIFICATION QUERY (RLS ENABLED + SELECT-ONLY POLICIES, ZERO WRITES)
-- ============================================================================

WITH view_only_policies AS (
    SELECT
        schemaname,
        tablename,
        policyname,
        cmd
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
          'employee', 'department', 'job', 'jobhistory',
          'sales', 'salesdetail', 'product', 'payment', 'pricehist',
          'audit_log'
      )
)
SELECT
    c.relname AS table_name,
    c.relrowsecurity AS rls_enabled,
    count(p.policyname)::BIGINT AS total_policy_count,
    count(p.policyname) FILTER (WHERE p.cmd = 'SELECT')::BIGINT AS select_policy_count,
    count(p.policyname) FILTER (WHERE p.cmd <> 'SELECT')::BIGINT AS write_policy_count,
    array_agg(p.policyname::text ORDER BY p.policyname) FILTER (WHERE p.policyname IS NOT NULL) AS policy_names,
    array_agg(p.cmd ORDER BY p.policyname) FILTER (WHERE p.cmd IS NOT NULL) AS policy_cmds,
    CASE
        WHEN c.relrowsecurity = true
         AND count(p.policyname) = 1
         AND count(p.policyname) FILTER (WHERE p.cmd = 'SELECT') = 1
         AND count(p.policyname) FILTER (WHERE p.cmd <> 'SELECT') = 0
        THEN 'PASS'
        ELSE 'FAIL'
    END AS status
FROM pg_class AS c
JOIN pg_namespace AS n
  ON n.oid = c.relnamespace
LEFT JOIN view_only_policies AS p
  ON p.schemaname = n.nspname
 AND p.tablename = c.relname
WHERE n.nspname = 'public'
  AND c.relname IN (
      'employee', 'department', 'job', 'jobhistory',
      'sales', 'salesdetail', 'product', 'payment', 'pricehist',
      'audit_log'
  )
GROUP BY c.relname, c.relrowsecurity
ORDER BY c.relname;
