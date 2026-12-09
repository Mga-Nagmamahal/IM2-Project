import { supabase } from '../lib/supabaseClient';
import { VIEWS } from '../constants/cmsContract';
import { normalizeDatabaseError } from '../utils/dbError';

const SALES_COLUMNS = 'transno, salesdate, custno, empno, stamp';
const SALES_DETAIL_COLUMNS = 'transno, prodcode, quantity, stamp';
const PRODUCT_COLUMNS = 'prodcode, description, unit, stamp';
const PRICE_HIST_COLUMNS = 'effdate, prodcode, unitprice, stamp';
const PRODUCT_CURRENT_PRICE_COLUMNS =
  'prodcode, description, unit, stamp, unitprice, current_unit_price, effdate, current_eff_date';

const MAX_TRANSNO_LENGTH = 8;
const MAX_CUSTNO_LENGTH = 5;
const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

function normalizeTrimmedString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function errorResult(error, fallbackMessage) {
  return {
    data: null,
    count: 0,
    error: normalizeDatabaseError(error, fallbackMessage),
  };
}

function sanitizeSearchTerm(search) {
  return normalizeTrimmedString(search).replace(/[,()]/g, '');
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

function validateCustno(custno) {
  const cleanCustno = normalizeTrimmedString(custno);
  if (!cleanCustno) {
    return {
      value: null,
      error: new Error('Customer number (custno) is required.'),
    };
  }
  if (cleanCustno.length > MAX_CUSTNO_LENGTH) {
    return {
      value: null,
      error: new Error(
        `Customer number (custno) must be ${MAX_CUSTNO_LENGTH} characters or fewer.`
      ),
    };
  }
  return { value: cleanCustno, error: null };
}

function validateTransno(transno) {
  const cleanTransno = normalizeTrimmedString(transno);
  if (!cleanTransno) {
    return {
      value: null,
      error: new Error('Transaction number (transno) is required.'),
    };
  }
  if (cleanTransno.length > MAX_TRANSNO_LENGTH) {
    return {
      value: null,
      error: new Error(
        `Transaction number (transno) must be ${MAX_TRANSNO_LENGTH} characters or fewer.`
      ),
    };
  }
  return { value: cleanTransno, error: null };
}

/**
 * Lists read-only active sales transactions ordered by salesdate descending with
 * optional search, custno filter, and 1-based pagination.
 */
export async function getAllSales({
  search = '',
  custno = '',
  page = DEFAULT_PAGE,
  pageSize = DEFAULT_PAGE_SIZE,
} = {}) {
  if (!Number.isInteger(page) || page < 1) {
    return errorResult(
      new Error('Page must be a positive integer.'),
      'Invalid page number.'
    );
  }

  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
    return errorResult(
      new Error(`Page size must be an integer between 1 and ${MAX_PAGE_SIZE}.`),
      'Invalid page size.'
    );
  }

  const cleanCustno = normalizeTrimmedString(custno);
  if (cleanCustno.length > MAX_CUSTNO_LENGTH) {
    return errorResult(
      new Error(
        `Customer number (custno) must be ${MAX_CUSTNO_LENGTH} characters or fewer.`
      ),
      'Invalid customer number.'
    );
  }

  const safeSearch = sanitizeSearchTerm(search);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  try {
    let query = supabase
      .from(VIEWS.SALES_ACTIVE)
      .select(SALES_COLUMNS, { count: 'exact' });

    if (cleanCustno) {
      query = query.eq('custno', cleanCustno);
    }

    if (safeSearch) {
      query = query.or(
        `transno.ilike.%${safeSearch}%,custno.ilike.%${safeSearch}%,empno.ilike.%${safeSearch}%`
      );
    }

    const { data, count, error } = await query
      .order('salesdate', { ascending: false })
      .order('transno', { ascending: false })
      .range(from, to);

    if (error) {
      return errorResult(error, 'Unable to load sales transactions.');
    }

    const rows = Array.isArray(data) ? data : [];
    return {
      data: rows,
      count: typeof count === 'number' ? count : rows.length,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load sales transactions.');
  }
}

/**
 * Lists all read-only active sales transactions for a specific customer ordered by
 * salesdate descending.
 */
export async function getSalesByCustomer(custno) {
  const custnoCheck = validateCustno(custno);
  if (custnoCheck.error) {
    return errorResult(custnoCheck.error, 'Invalid customer number.');
  }

  try {
    const { data, count, error } = await supabase
      .from(VIEWS.SALES_ACTIVE)
      .select(SALES_COLUMNS, { count: 'exact' })
      .eq('custno', custnoCheck.value)
      .order('salesdate', { ascending: false })
      .order('transno', { ascending: false });

    if (error) {
      return errorResult(error, 'Unable to load customer sales.');
    }

    const rows = Array.isArray(data) ? data : [];
    return {
      data: rows,
      count: typeof count === 'number' ? count : rows.length,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load customer sales.');
  }
}

/**
 * Fetches a single active sales transaction and its detail line items resolved
 * with product metadata and the effective unitprice (pricehist_active effdate <= salesdate,
 * falling back to product_current_price), plus line subtotals and invoice total.
 */
export async function getSalesDetail(transno) {
  const transnoCheck = validateTransno(transno);
  if (transnoCheck.error) {
    return errorResult(transnoCheck.error, 'Invalid transaction number.');
  }

  const cleanTransno = transnoCheck.value;

  try {
    const { data: saleRow, error: saleError } = await supabase
      .from(VIEWS.SALES_ACTIVE)
      .select(SALES_COLUMNS)
      .eq('transno', cleanTransno)
      .maybeSingle();

    if (saleError) {
      return errorResult(saleError, 'Unable to load sales transaction.');
    }

    if (!saleRow) {
      return {
        data: null,
        count: 0,
        error: null,
      };
    }

    const { data: detailData, error: detailError } = await supabase
      .from(VIEWS.SALES_DETAIL_ACTIVE)
      .select(SALES_DETAIL_COLUMNS)
      .eq('transno', cleanTransno)
      .order('prodcode', { ascending: true });

    if (detailError) {
      return errorResult(detailError, 'Unable to load sales detail items.');
    }

    const detailRows = Array.isArray(detailData) ? detailData : [];
    if (detailRows.length === 0) {
      return {
        data: {
          transno: saleRow.transno,
          salesdate: saleRow.salesdate,
          custno: saleRow.custno,
          empno: saleRow.empno,
          stamp: saleRow.stamp ?? null,
          sale: saleRow,
          items: [],
          invoiceTotal: 0,
        },
        count: 0,
        error: null,
      };
    }

    const prodcodes = Array.from(
      new Set(detailRows.map((row) => row.prodcode).filter(Boolean))
    );

    const { data: productData, error: productError } = await supabase
      .from(VIEWS.PRODUCT_ACTIVE)
      .select(PRODUCT_COLUMNS)
      .in('prodcode', prodcodes);

    if (productError) {
      return errorResult(productError, 'Unable to load product details.');
    }

    const productMap = new Map();
    for (const product of Array.isArray(productData) ? productData : []) {
      productMap.set(product.prodcode, product);
    }

    const effectivePriceMap = new Map();
    if (saleRow.salesdate) {
      const { data: priceHistData, error: priceHistError } = await supabase
        .from(VIEWS.PRICE_HIST_ACTIVE)
        .select(PRICE_HIST_COLUMNS)
        .in('prodcode', prodcodes)
        .lte('effdate', saleRow.salesdate)
        .order('effdate', { ascending: false });

      if (priceHistError) {
        return errorResult(priceHistError, 'Unable to load price history.');
      }

      for (const row of Array.isArray(priceHistData) ? priceHistData : []) {
        const current = effectivePriceMap.get(row.prodcode);
        if (!current || String(row.effdate || '') > String(current.effdate || '')) {
          effectivePriceMap.set(row.prodcode, {
            unitprice: toNumeric(row.unitprice),
            effdate: row.effdate ?? null,
          });
        }
      }
    }

    const missingPriceCodes = prodcodes.filter(
      (code) => !effectivePriceMap.has(code)
    );
    const fallbackPriceMap = new Map();

    if (missingPriceCodes.length > 0) {
      const { data: currentPriceData, error: currentPriceError } = await supabase
        .from(VIEWS.PRODUCT_CURRENT_PRICE)
        .select(PRODUCT_CURRENT_PRICE_COLUMNS)
        .in('prodcode', missingPriceCodes);

      if (currentPriceError) {
        return errorResult(
          currentPriceError,
          'Unable to load fallback product prices.'
        );
      }

      for (const row of Array.isArray(currentPriceData) ? currentPriceData : []) {
        const resolvedPrice = toNumeric(
          row.unitprice ?? row.current_unit_price
        );
        const resolvedEffDate = row.effdate ?? row.current_eff_date ?? null;
        if (resolvedPrice !== null) {
          fallbackPriceMap.set(row.prodcode, {
            unitprice: resolvedPrice,
            effdate: resolvedEffDate,
          });
        }
        if (!productMap.has(row.prodcode)) {
          productMap.set(row.prodcode, {
            prodcode: row.prodcode,
            description: row.description ?? null,
            unit: row.unit ?? null,
            stamp: row.stamp ?? null,
          });
        }
      }
    }

    const items = detailRows.map((detail) => {
      const product = productMap.get(detail.prodcode);
      const histEntry = effectivePriceMap.get(detail.prodcode);
      const fallbackEntry = fallbackPriceMap.get(detail.prodcode);
      const priceEntry = histEntry || fallbackEntry || null;
      const quantity = toNumeric(detail.quantity) ?? 0;
      const unitprice = priceEntry ? priceEntry.unitprice : null;
      const subtotal =
        unitprice !== null ? roundCurrency(quantity * unitprice) : 0;

      return {
        transno: detail.transno,
        prodcode: detail.prodcode,
        description: product?.description ?? null,
        unit: product?.unit ?? null,
        quantity,
        unitprice,
        effdate: priceEntry?.effdate ?? null,
        priceSource: histEntry
          ? 'pricehist'
          : fallbackEntry
            ? VIEWS.PRODUCT_CURRENT_PRICE
            : null,
        subtotal,
      };
    });

    const invoiceTotal = roundCurrency(
      items.reduce((sum, item) => sum + item.subtotal, 0)
    );

    return {
      data: {
        transno: saleRow.transno,
        salesdate: saleRow.salesdate,
        custno: saleRow.custno,
        empno: saleRow.empno,
        stamp: saleRow.stamp ?? null,
        sale: saleRow,
        items,
        invoiceTotal,
      },
      count: items.length,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load sales detail.');
  }
}
