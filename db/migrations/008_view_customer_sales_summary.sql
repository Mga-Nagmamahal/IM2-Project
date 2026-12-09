-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 008: customer_sales_summary VIEW (PR #26 / SPEC #22)
-- Branch: db/view-customer-sales-summary
-- Creates or replaces public.customer_sales_summary aggregating customer
-- transactions, total spend, and latest sale date across public.customer,
-- public.sales, public."salesDetail", public.product, and public."priceHist"
-- (with fallback to public.product_current_price).
-- ============================================================================

CREATE OR REPLACE VIEW public.customer_sales_summary AS
SELECT
    c.custno,
    c.custname,
    COALESCE(COUNT(DISTINCT s."transNo"), 0)::integer AS total_transactions,
    COALESCE(SUM(sd.quantity * resolved_price."unitPrice"), 0)::numeric(12,2) AS total_spend,
    MAX(s."salesDate") AS last_sale_date
FROM public.customer AS c
LEFT JOIN public.sales AS s
  ON s."custNo" = c.custno
LEFT JOIN public."salesDetail" AS sd
  ON sd."transNo" = s."transNo"
LEFT JOIN public.product AS p
  ON p."prodCode" = sd."prodCode"
LEFT JOIN LATERAL (
    SELECT
        COALESCE(
            (
                SELECT ph."unitPrice"
                FROM public."priceHist" AS ph
                WHERE ph."prodCode" = sd."prodCode"
                  AND ph."effDate" <= s."salesDate"
                ORDER BY ph."effDate" DESC
                LIMIT 1
            ),
            (
                SELECT pcp."unitPrice"
                FROM public.product_current_price AS pcp
                WHERE pcp."prodCode" = p."prodCode"
                LIMIT 1
            )
        ) AS "unitPrice"
) AS resolved_price
  ON sd."prodCode" IS NOT NULL
GROUP BY c.custno, c.custname;

ALTER VIEW public.customer_sales_summary SET (security_invoker = true);

REVOKE ALL ON public.customer_sales_summary FROM PUBLIC;
GRANT SELECT ON public.customer_sales_summary TO authenticated;

-- ============================================================================
-- COMMENTED SQL VERIFICATION QUERIES
-- Run manually in Supabase SQL Editor or psql after applying 001–008.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- CHECK 1: Total row count parity against public.customer & zero-sales check
-- Confirms customers with 0 sales appear with total_transactions = 0,
-- total_spend = 0.00, and last_sale_date IS NULL.
-- ----------------------------------------------------------------------------
-- SELECT
--     count(*)::BIGINT AS summary_row_count,
--     (SELECT count(*)::BIGINT FROM public.customer) AS customer_table_count,
--     count(*) FILTER (
--         WHERE total_transactions = 0
--           AND total_spend = 0.00
--           AND last_sale_date IS NULL
--     )::BIGINT AS zero_sales_customer_count,
--     CASE
--         WHEN count(*) = (SELECT count(*) FROM public.customer)
--         THEN 'PASS'
--         ELSE 'FAIL'
--     END AS status
-- FROM public.customer_sales_summary;

-- ----------------------------------------------------------------------------
-- CHECK 2: Non-negative total_spend and total_transactions invariant
-- ----------------------------------------------------------------------------
-- SELECT
--     count(*)::BIGINT AS total_rows,
--     count(*) FILTER (WHERE total_spend < 0 OR total_transactions < 0)::BIGINT AS negative_count,
--     CASE
--         WHEN count(*) FILTER (WHERE total_spend < 0 OR total_transactions < 0) = 0
--         THEN 'PASS'
--         ELSE 'FAIL'
--     END AS status
-- FROM public.customer_sales_summary;

-- ----------------------------------------------------------------------------
-- CHECK 3: Top 10 customers ordered by total_spend DESC
-- ----------------------------------------------------------------------------
-- SELECT
--     custno,
--     custname,
--     total_transactions,
--     total_spend,
--     last_sale_date
-- FROM public.customer_sales_summary
-- ORDER BY total_spend DESC, custno ASC
-- LIMIT 10;
