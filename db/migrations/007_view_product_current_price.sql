-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 007: product_current_price VIEW (PR #25 / SPEC #21)
-- Branch: db/view-product-current-price
-- Creates or replaces public.product_current_price joining public.product
-- with the latest effective price per product from public."priceHist" using
-- DISTINCT ON ("prodCode") ... ORDER BY "prodCode", "effDate" DESC.
-- ============================================================================

CREATE OR REPLACE VIEW public.product_current_price AS
SELECT
    p."prodCode",
    p.description,
    p.unit,
    ph."unitPrice",
    ph."unitPrice" AS current_unit_price,
    ph."effDate",
    ph."effDate" AS current_eff_date
FROM public.product AS p
LEFT JOIN (
    SELECT DISTINCT ON ("prodCode")
        "prodCode",
        "effDate",
        "unitPrice"
    FROM public."priceHist"
    ORDER BY "prodCode", "effDate" DESC
) AS ph
  ON ph."prodCode" = p."prodCode";

ALTER VIEW public.product_current_price SET (security_invoker = true);

REVOKE ALL ON public.product_current_price FROM PUBLIC;
GRANT SELECT ON public.product_current_price TO authenticated;

-- ============================================================================
-- COMMENTED SQL VERIFICATION QUERIES
-- Run manually in Supabase SQL Editor or psql after applying 001–007.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- CHECK 1: Row count parity against public.product and zero duplicate codes
-- Note: Canonical seed in 001_initial_schema.sql has 57 products (SPEC.md
-- notes 52); view row count must match public.product 1:1 with 0 duplicates.
-- ----------------------------------------------------------------------------
-- SELECT
--     count(*)::BIGINT AS view_row_count,
--     count(DISTINCT "prodCode")::BIGINT AS distinct_prod_count,
--     (SELECT count(*)::BIGINT FROM public.product) AS product_table_count,
--     CASE
--         WHEN count(*) = (SELECT count(*) FROM public.product)
--          AND count(*) = count(DISTINCT "prodCode")
--         THEN 'PASS'
--         ELSE 'FAIL'
--     END AS status
-- FROM public.product_current_price;

-- ----------------------------------------------------------------------------
-- CHECK 2: Spot-check multi-price products against expected latest entries
-- ('PC0001' -> 454.54 on 2010-07-12, 'PC0002' -> 197.99 on 2010-07-12,
--  'MD0001' -> 131.65 on 2010-08-01)
-- ----------------------------------------------------------------------------
-- SELECT
--     "prodCode",
--     description,
--     unit,
--     "unitPrice",
--     current_unit_price,
--     "effDate",
--     current_eff_date
-- FROM public.product_current_price
-- WHERE "prodCode" IN ('PC0001', 'PC0002', 'MD0001')
-- ORDER BY "prodCode";

-- ----------------------------------------------------------------------------
-- CHECK 3: Exhaustive verification across ALL multi-price products
-- Confirms returned "unitPrice" / current_unit_price and "effDate" /
-- current_eff_date match the MAX("effDate") entry in public."priceHist".
-- ----------------------------------------------------------------------------
-- WITH latest_price_check AS (
--     SELECT
--         ph."prodCode",
--         MAX(ph."effDate") AS max_eff_date,
--         count(*)::BIGINT AS history_entries
--     FROM public."priceHist" AS ph
--     GROUP BY ph."prodCode"
--     HAVING count(*) > 1
-- )
-- SELECT
--     v."prodCode",
--     lpc.history_entries,
--     v."effDate" AS view_eff_date,
--     v.current_eff_date,
--     lpc.max_eff_date,
--     v."unitPrice" AS view_unit_price,
--     v.current_unit_price,
--     expected."unitPrice" AS expected_unit_price,
--     CASE
--         WHEN v."effDate" = lpc.max_eff_date
--          AND v.current_eff_date = lpc.max_eff_date
--          AND v."unitPrice" = expected."unitPrice"
--          AND v.current_unit_price = expected."unitPrice"
--         THEN 'PASS'
--         ELSE 'FAIL'
--     END AS status
-- FROM latest_price_check AS lpc
-- JOIN public.product_current_price AS v
--   ON v."prodCode" = lpc."prodCode"
-- JOIN public."priceHist" AS expected
--   ON expected."prodCode" = lpc."prodCode"
--  AND expected."effDate" = lpc.max_eff_date
-- ORDER BY v."prodCode";
