-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 006: VIEW-ONLY TABLES RLS (PR #24 / SPEC #20)
-- Enables Row Level Security on the 4 view-only domain tables (public.sales,
-- public."salesDetail", public.product, public."priceHist") and enforces
-- exactly 1 SELECT-only policy for authenticated users per table, with zero
-- INSERT, UPDATE, or DELETE policies.
-- ============================================================================

-- ============================================================================
-- 1. ENABLE ROW LEVEL SECURITY ON ALL 4 VIEW-ONLY DOMAIN TABLES
-- ============================================================================

ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."salesDetail" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."priceHist" ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 2. SELECT-ONLY IDEMPOTENT RLS POLICIES FOR AUTHENTICATED USERS
-- ============================================================================

-- Table 1: public.sales
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'sales'
          AND policyname = 'sales_select_authenticated'
    ) THEN
        CREATE POLICY sales_select_authenticated
            ON public.sales
            FOR SELECT
            TO authenticated
            USING (true);
    ELSE
        ALTER POLICY sales_select_authenticated
            ON public.sales
            TO authenticated
            USING (true);
    END IF;
END
$$;

-- Table 2: public."salesDetail"
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'salesDetail'
          AND policyname = 'sales_detail_select_authenticated'
    ) THEN
        CREATE POLICY sales_detail_select_authenticated
            ON public."salesDetail"
            FOR SELECT
            TO authenticated
            USING (true);
    ELSE
        ALTER POLICY sales_detail_select_authenticated
            ON public."salesDetail"
            TO authenticated
            USING (true);
    END IF;
END
$$;

-- Table 3: public.product
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'product'
          AND policyname = 'product_select_authenticated'
    ) THEN
        CREATE POLICY product_select_authenticated
            ON public.product
            FOR SELECT
            TO authenticated
            USING (true);
    ELSE
        ALTER POLICY product_select_authenticated
            ON public.product
            TO authenticated
            USING (true);
    END IF;
END
$$;

-- Table 4: public."priceHist"
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'priceHist'
          AND policyname = 'price_hist_select_authenticated'
    ) THEN
        CREATE POLICY price_hist_select_authenticated
            ON public."priceHist"
            FOR SELECT
            TO authenticated
            USING (true);
    ELSE
        ALTER POLICY price_hist_select_authenticated
            ON public."priceHist"
            TO authenticated
            USING (true);
    END IF;
END
$$;

-- ============================================================================
-- 3. VERIFICATION QUERY (RLS ENABLED + SELECT-ONLY POLICIES, ZERO WRITES)
-- ============================================================================

WITH view_only_policies AS (
    SELECT
        schemaname,
        tablename,
        policyname,
        cmd
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('sales', 'salesDetail', 'product', 'priceHist')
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
  AND c.relname IN ('sales', 'salesDetail', 'product', 'priceHist')
GROUP BY c.relname, c.relrowsecurity
ORDER BY c.relname;
