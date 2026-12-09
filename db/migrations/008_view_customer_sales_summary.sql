-- ============================================================================
-- HOPE, INC. CMS — MIGRATION 008: customer_sales_summary VIEW
-- Creates or replaces public.customer_sales_summary aggregating customer
-- transactions, total spend, and latest sale date across public.customer,
-- public.sales_active, public.salesdetail_active, public.product_active, and
-- public.pricehist_active (with fallback to public.product_current_price).
-- ============================================================================

CREATE OR REPLACE VIEW public.customer_sales_summary AS
SELECT
    c.custno,
    c.custname,
    c.is_deleted,
    c.stamp,
    COALESCE(COUNT(DISTINCT s.transno), 0)::integer AS total_transactions,
    COALESCE(SUM(sd.quantity * resolved_price.unitprice), 0)::numeric(12,2) AS total_spend,
    MAX(s.salesdate) AS last_sale_date
FROM public.customer AS c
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

-- ============================================================================
-- COMMENTED SQL VERIFICATION QUERIES
-- Run manually in Supabase SQL Editor or psql after applying 001–008.
-- ============================================================================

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
--
-- SELECT
--     custno,
--     custname,
--     is_deleted,
--     stamp,
--     total_transactions,
--     total_spend,
--     last_sale_date
-- FROM public.customer_sales_summary
-- ORDER BY total_spend DESC, custno ASC
-- LIMIT 10;
