import { supabase } from '../lib/supabaseClient';
import { VIEWS } from '../constants/cmsContract';

const CUSTOMER_SALES_SUMMARY_COLUMNS =
  'custno, custname, total_transactions, total_spend, last_sale_date';
const PRODUCT_REVENUE_COLUMNS =
  'prodCode, description, unit, current_unit_price, total_quantity_sold, total_revenue';

const CUSTOMER_SALES_SORT_COLUMNS = new Set([
  'custno',
  'custname',
  'total_transactions',
  'total_spend',
  'last_sale_date',
]);

const PRODUCT_REVENUE_SORT_COLUMNS = new Set([
  'prodCode',
  'description',
  'unit',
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

function normalizeServiceError(error, fallbackMessage) {
  if (error instanceof Error && error.message?.trim()) {
    return error;
  }

  if (
    error &&
    typeof error === 'object' &&
    typeof error.message === 'string' &&
    error.message.trim()
  ) {
    const normalized = new Error(error.message.trim());
    if (error.status !== undefined) {
      normalized.status = error.status;
    }
    if (error.code !== undefined) {
      normalized.code = error.code;
    }
    if (error.details !== undefined) {
      normalized.details = error.details;
    }
    if (error.hint !== undefined) {
      normalized.hint = error.hint;
    }
    return normalized;
  }

  return new Error(fallbackMessage);
}

function errorResult(error, fallbackMessage) {
  return {
    data: null,
    error: normalizeServiceError(error, fallbackMessage),
  };
}

function toNumeric(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function normalizeCustomerSalesRow(row) {
  return {
    custno: row?.custno ?? '',
    custname: row?.custname ?? null,
    total_transactions: toNumeric(row?.total_transactions) ?? 0,
    total_spend: toNumeric(row?.total_spend) ?? 0,
    last_sale_date: row?.last_sale_date ?? null,
  };
}

function normalizeProductRevenueRow(row) {
  return {
    prodCode: row?.prodCode ?? '',
    description: row?.description ?? null,
    unit: row?.unit ?? null,
    current_unit_price: toNumeric(row?.current_unit_price),
    total_quantity_sold: toNumeric(row?.total_quantity_sold) ?? 0,
    total_revenue: toNumeric(row?.total_revenue) ?? 0,
  };
}

/**
 * Fetches read-only customer sales summary rows from customer_sales_summary
 * with optional custno/custname search and configurable sorting.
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
      .select(CUSTOMER_SALES_SUMMARY_COLUMNS);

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
 * Fetches top customers ranked by total_spend descending (default top 10),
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
      .gt('total_spend', 0)
      .order('total_spend', { ascending: false })
      .order('custno', { ascending: true })
      .limit(limit);

    if (error) {
      return errorResult(error, 'Unable to load top customers.');
    }

    const rows = (Array.isArray(data) ? data : [])
      .map(normalizeCustomerSalesRow)
      .filter((row) => row.total_spend > 0)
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

/**
 * Fetches read-only product revenue rows from product_revenue with optional
 * prodCode/description search and configurable sorting.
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
        `prodCode.ilike.%${safeSearch}%,description.ilike.%${safeSearch}%`
      );
    }

    query = query.order(resolvedSortBy, { ascending: isAscending });
    if (resolvedSortBy !== 'prodCode') {
      query = query.order('prodCode', { ascending: true });
    }

    const { data, error } = await query;

    if (error) {
      return errorResult(error, 'Unable to load product revenue.');
    }

    const rows = (Array.isArray(data) ? data : []).map(
      normalizeProductRevenueRow
    );
    return {
      data: rows,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load product revenue.');
  }
}
