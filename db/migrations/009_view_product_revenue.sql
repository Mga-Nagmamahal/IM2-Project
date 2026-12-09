-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 009: product_revenue VIEW (PR #38 / SPEC #37)
-- Branch: db/view-product-revenue
-- Creates or replaces public.product_revenue aggregating total quantity sold
-- and total revenue per product across public.product,
-- public.product_current_price, and public."salesDetail".
-- ============================================================================

CREATE OR REPLACE VIEW public.product_revenue AS
SELECT
    p."prodCode",
    p.description,
    p.unit,
    pcp."unitPrice" AS current_unit_price,
    COALESCE(SUM(sd.quantity), 0)::numeric(12,2) AS total_quantity_sold,
    COALESCE(SUM(sd.quantity * pcp."unitPrice"), 0)::numeric(12,2) AS total_revenue
FROM public.product AS p
LEFT JOIN public.product_current_price AS pcp
  ON pcp."prodCode" = p."prodCode"
LEFT JOIN public."salesDetail" AS sd
  ON sd."prodCode" = p."prodCode"
GROUP BY p."prodCode", p.description, p.unit, pcp."unitPrice";

ALTER VIEW public.product_revenue SET (security_invoker = true);

REVOKE ALL ON public.product_revenue FROM PUBLIC;
GRANT SELECT ON public.product_revenue TO authenticated;

-- ============================================================================
-- COMMENTED SQL VERIFICATION QUERIES
-- Run manually in Supabase SQL Editor or psql after applying 001–009.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- CHECK 1: Row count parity against public.product and zero duplicate codes
-- Note: SPEC.md cites 52 products and canonical seed 001_initial_schema.sql
-- contains 57 products; view count must match public.product 1:1 with >= 52
-- rows and 0 duplicate "prodCode" values.
-- ----------------------------------------------------------------------------
-- SELECT
--     count(*)::BIGINT AS view_row_count,
--     count(DISTINCT "prodCode")::BIGINT AS distinct_prod_count,
--     (SELECT count(*)::BIGINT FROM public.product) AS product_table_count,
--     CASE
--         WHEN count(*) = (SELECT count(*) FROM public.product)
--          AND count(*) = count(DISTINCT "prodCode")
--          AND count(*) >= 52
--         THEN 'PASS'
--         ELSE 'FAIL'
--     END AS status
-- FROM public.product_revenue;

-- ----------------------------------------------------------------------------
-- CHECK 2: Non-negative total_revenue and total_quantity_sold invariant
-- ----------------------------------------------------------------------------
-- SELECT
--     count(*)::BIGINT AS total_rows,
--     count(*) FILTER (WHERE total_revenue < 0 OR total_quantity_sold < 0)::BIGINT AS negative_count,
--     CASE
--         WHEN count(*) FILTER (WHERE total_revenue < 0 OR total_quantity_sold < 0) = 0
--         THEN 'PASS'
--         ELSE 'FAIL'
--     END AS status
-- FROM public.product_revenue;

-- ----------------------------------------------------------------------------
-- CHECK 3: Top 10 products ordered by total_revenue DESC
-- ----------------------------------------------------------------------------
-- SELECT
--     "prodCode",
--     description,
--     unit,
--     current_unit_price,
--     total_quantity_sold,
--     total_revenue
-- FROM public.product_revenue
-- ORDER BY total_revenue DESC, "prodCode" ASC
-- LIMIT 10;
