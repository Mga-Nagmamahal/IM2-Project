-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 007: product_current_price VIEW
-- Creates or replaces public.product_current_price joining public.product_active
-- with the latest active effective price per product from public.pricehist_active
-- using DISTINCT ON (prodcode) ... ORDER BY prodcode, effdate DESC.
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

-- ============================================================================
-- COMMENTED SQL VERIFICATION QUERIES
-- Run manually in Supabase SQL Editor or psql after applying 001–007.
-- ============================================================================

-- SELECT
--     count(*)::BIGINT AS view_row_count,
--     count(DISTINCT prodcode)::BIGINT AS distinct_prod_count,
--     (SELECT count(*)::BIGINT FROM public.product_active) AS product_table_count,
--     CASE
--         WHEN count(*) = (SELECT count(*) FROM public.product_active)
--          AND count(*) = count(DISTINCT prodcode)
--         THEN 'PASS'
--         ELSE 'FAIL'
--     END AS status
-- FROM public.product_current_price;
--
-- SELECT
--     prodcode,
--     description,
--     unit,
--     stamp,
--     unitprice,
--     current_unit_price,
--     effdate,
--     current_eff_date
-- FROM public.product_current_price
-- WHERE prodcode IN ('PC0001', 'PC0002', 'MD0001')
-- ORDER BY prodcode;
