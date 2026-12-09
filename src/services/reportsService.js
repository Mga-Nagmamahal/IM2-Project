import { supabase } from '../lib/supabaseClient';
import { VIEWS } from '../constants/cmsContract';
import { normalizeDatabaseError } from '../utils/dbError';
import { sortReportRows } from '../utils/reportExport';

const CUSTOMER_SALES_SUMMARY_COLUMNS =
  'custno, custname, is_deleted, stamp, total_transactions, total_spend, last_sale_date';
const PRODUCT_REVENUE_COLUMNS =
  'prodcode, description, unit, current_unit_price, total_quantity_sold, total_revenue';
const PRODUCT_CURRENT_PRICE_COLUMNS =
  'prodcode, description, unit, stamp, unitprice, current_unit_price, effdate, current_eff_date';
const PRODUCT_COLUMNS = 'prodcode, description, unit, stamp';
const PRICE_HIST_COLUMNS = 'effdate, prodcode, unitprice, stamp';
const SALES_DETAIL_COLUMNS = 'transno, prodcode, quantity';

const CUSTOMER_SALES_SORT_COLUMNS = new Set([
  'custno',
  'custname',
  'total_transactions',
  'total_spend',
  'last_sale_date',
]);

const PRODUCT_REVENUE_SORT_COLUMNS = new Set([
  'prodcode',
  'description',
  'unit',
  'current_unit_price',
  'total_quantity_sold',
  'total_revenue',
]);

const PRODUCT_REVENUE_NUMERIC_COLUMNS = new Set([
  'current_unit_price',
  'total_quantity_sold',
  'total_revenue',
]);

const DEFAULT_TOP_CUSTOMERS_LIMIT = 10;

function normalizeTrimmedString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function sanitizeSearchTerm(search) {
  return normalizeTrimmedString(search).replace(/[,()]/g, '');
}

function errorResult(error, fallbackMessage) {
  return {
    data: null,
    error: normalizeDatabaseError(error, fallbackMessage),
  };
}

function toNumeric(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function roundCurrency(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function normalizeCustomerSalesRow(row) {
  return {
    custno: row?.custno ?? '',
    custname: row?.custname ?? null,
    is_deleted: Boolean(row?.is_deleted),
    stamp: row?.stamp ?? null,
    total_transactions: toNumeric(row?.total_transactions) ?? 0,
    total_spend: toNumeric(row?.total_spend) ?? 0,
    last_sale_date: row?.last_sale_date ?? null,
  };
}

function normalizeProductRevenueRow(row) {
  return {
    prodcode: row?.prodcode ?? '',
    description: row?.description ?? null,
    unit: row?.unit ?? null,
    current_unit_price: toNumeric(row?.current_unit_price),
    total_quantity_sold: toNumeric(row?.total_quantity_sold) ?? 0,
    total_revenue: toNumeric(row?.total_revenue) ?? 0,
  };
}

/**
 * Fetches read-only customer sales summary rows from customer_sales_summary
 * (active rows where is_deleted = false) with optional custno/custname search
 * and configurable sorting.
 */
export async function getCustomerSalesSummary({
  search = '',
  sortBy = 'total_spend',
  ascending = false,
} = {}) {
  const safeSearch = sanitizeSearchTerm(search);
  const resolvedSortBy = CUSTOMER_SALES_SORT_COLUMNS.has(sortBy)
    ? sortBy
    : 'total_spend';
  const isAscending = Boolean(ascending);

  try {
    let query = supabase
      .from(VIEWS.CUSTOMER_SALES_SUMMARY)
      .select(CUSTOMER_SALES_SUMMARY_COLUMNS)
      .eq('is_deleted', false);

    if (safeSearch) {
      query = query.or(
        `custno.ilike.%${safeSearch}%,custname.ilike.%${safeSearch}%`
      );
    }

    query = query.order(resolvedSortBy, { ascending: isAscending });
    if (resolvedSortBy !== 'custno') {
      query = query.order('custno', { ascending: true });
    }

    const { data, error } = await query;

    if (error) {
      return errorResult(error, 'Unable to load customer sales summary.');
    }

    const rows = (Array.isArray(data) ? data : []).map(
      normalizeCustomerSalesRow
    );
    return {
      data: rows,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load customer sales summary.');
  }
}

/**
 * Fetches top active customers ranked by total_spend descending (default top 10),
 * excluding zero or negative spend rows.
 */
export async function getTopCustomers(limit = DEFAULT_TOP_CUSTOMERS_LIMIT) {
  if (!Number.isInteger(limit) || limit < 1) {
    return errorResult(
      new Error('Limit must be a positive integer.'),
      'Invalid limit.'
    );
  }

  try {
    const { data, error } = await supabase
      .from(VIEWS.CUSTOMER_SALES_SUMMARY)
      .select(CUSTOMER_SALES_SUMMARY_COLUMNS)
      .eq('is_deleted', false)
      .gt('total_spend', 0)
      .order('total_spend', { ascending: false })
      .order('custno', { ascending: true })
      .limit(limit);

    if (error) {
      return errorResult(error, 'Unable to load top customers.');
    }

    const rows = (Array.isArray(data) ? data : [])
      .map(normalizeCustomerSalesRow)
      .filter((row) => !row.is_deleted && row.total_spend > 0)
      .sort(
        (a, b) =>
          b.total_spend - a.total_spend ||
          String(a.custno).localeCompare(String(b.custno))
      )
      .slice(0, limit);

    return {
      data: rows,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load top customers.');
  }
}

async function computeProductRevenueFallback({
  safeSearch,
  resolvedSortBy,
  isAscending,
}) {
  let products = null;

  try {
    const { data: currentPriceData, error: currentPriceError } = await supabase
      .from(VIEWS.PRODUCT_CURRENT_PRICE)
      .select(PRODUCT_CURRENT_PRICE_COLUMNS)
      .order('prodcode', { ascending: true });

    if (!currentPriceError && Array.isArray(currentPriceData)) {
      products = currentPriceData.map((row) => ({
        prodcode: row.prodcode,
        description: row.description ?? null,
        unit: row.unit ?? null,
        current_unit_price: toNumeric(row.unitprice ?? row.current_unit_price),
      }));
    }
  } catch {
    // Fall back to product_active + pricehist_active below.
  }

  if (!products) {
    const { data: productData, error: productError } = await supabase
      .from(VIEWS.PRODUCT_ACTIVE)
      .select(PRODUCT_COLUMNS)
      .order('prodcode', { ascending: true });

    if (productError) {
      return errorResult(productError, 'Unable to load product revenue.');
    }

    const activeProducts = Array.isArray(productData) ? productData : [];
    const { data: priceHistData, error: priceHistError } = await supabase
      .from(VIEWS.PRICE_HIST_ACTIVE)
      .select(PRICE_HIST_COLUMNS)
      .order('effdate', { ascending: false });

    if (priceHistError) {
      return errorResult(priceHistError, 'Unable to load product revenue.');
    }

    const latestPriceMap = new Map();
    for (const row of Array.isArray(priceHistData) ? priceHistData : []) {
      const current = latestPriceMap.get(row.prodcode);
      if (!current || String(row.effdate || '') > String(current.effdate || '')) {
        latestPriceMap.set(row.prodcode, row);
      }
    }

    products = activeProducts.map((prod) => ({
      prodcode: prod.prodcode,
      description: prod.description ?? null,
      unit: prod.unit ?? null,
      current_unit_price: toNumeric(
        latestPriceMap.get(prod.prodcode)?.unitprice ?? null
      ),
    }));
  }

  const { data: salesDetailData, error: salesDetailError } = await supabase
    .from(VIEWS.SALES_DETAIL_ACTIVE)
    .select(SALES_DETAIL_COLUMNS);

  if (salesDetailError) {
    return errorResult(salesDetailError, 'Unable to load product revenue.');
  }

  const qtyByProduct = new Map();
  for (const row of Array.isArray(salesDetailData) ? salesDetailData : []) {
    const code = row?.prodcode;
    if (!code) {
      continue;
    }
    const qty = toNumeric(row.quantity) ?? 0;
    qtyByProduct.set(code, (qtyByProduct.get(code) ?? 0) + qty);
  }

  const needle = safeSearch.toLowerCase();
  const aggregated = products
    .map((prod) => {
      const qty = qtyByProduct.get(prod.prodcode) ?? 0;
      const unitPrice = prod.current_unit_price;
      const revenue =
        unitPrice !== null ? roundCurrency(qty * unitPrice) : 0;

      return normalizeProductRevenueRow({
        prodcode: prod.prodcode,
        description: prod.description,
        unit: prod.unit,
        current_unit_price: unitPrice,
        total_quantity_sold: roundCurrency(qty),
        total_revenue: revenue,
      });
    })
    .filter((row) => {
      if (!needle) {
        return true;
      }
      return (
        String(row.prodcode || '')
          .toLowerCase()
          .includes(needle) ||
        String(row.description || '')
          .toLowerCase()
          .includes(needle)
      );
    });

  const sorted = sortReportRows(aggregated, {
    sortBy: resolvedSortBy,
    ascending: isAscending,
    tieBreaker: 'prodcode',
    numericColumns: PRODUCT_REVENUE_NUMERIC_COLUMNS,
  });

  return {
    data: sorted,
    error: null,
  };
}

/**
 * Fetches read-only product revenue rows from product_revenue with optional
 * prodcode/description search and configurable sorting, falling back to
 * product_current_price + salesdetail_active aggregation if the view is absent.
 */
export async function getProductRevenue({
  search = '',
  sortBy = 'total_revenue',
  ascending = false,
} = {}) {
  const safeSearch = sanitizeSearchTerm(search);
  const resolvedSortBy = PRODUCT_REVENUE_SORT_COLUMNS.has(sortBy)
    ? sortBy
    : 'total_revenue';
  const isAscending = Boolean(ascending);

  try {
    let query = supabase
      .from(VIEWS.PRODUCT_REVENUE)
      .select(PRODUCT_REVENUE_COLUMNS);

    if (safeSearch) {
      query = query.or(
        `prodcode.ilike.%${safeSearch}%,description.ilike.%${safeSearch}%`
      );
    }

    query = query.order(resolvedSortBy, { ascending: isAscending });
    if (resolvedSortBy !== 'prodcode') {
      query = query.order('prodcode', { ascending: true });
    }

    const { data, error } = await query;

    if (!error) {
      const rows = (Array.isArray(data) ? data : []).map(
        normalizeProductRevenueRow
      );
      return {
        data: rows,
        error: null,
      };
    }
  } catch {
    // Fall through to active view aggregation fallback below.
  }

  try {
    return await computeProductRevenueFallback({
      safeSearch,
      resolvedSortBy,
      isAscending,
    });
  } catch (err) {
    return errorResult(err, 'Unable to load product revenue.');
  }
}
