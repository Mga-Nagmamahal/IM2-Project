import { supabase } from '../lib/supabaseClient';
import { TABLES, VIEWS } from '../constants/cmsContract';

const SALES_COLUMNS = 'transNo, salesDate, custNo, empNo';
const SALES_DETAIL_COLUMNS = 'transNo, prodCode, quantity';
const PRODUCT_COLUMNS = 'prodCode, description, unit';
const PRICE_HIST_COLUMNS = 'effDate, prodCode, unitPrice';
const PRODUCT_CURRENT_PRICE_COLUMNS =
  'prodCode, description, unit, unitPrice, current_unit_price, effDate, current_eff_date';

const MAX_TRANSNO_LENGTH = 8;
const MAX_CUSTNO_LENGTH = 5;
const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

function normalizeTrimmedString(value) {
  return typeof value === 'string' ? value.trim() : '';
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
    count: 0,
    error: normalizeServiceError(error, fallbackMessage),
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

function validateCustNo(custno) {
  const cleanCustNo = normalizeTrimmedString(custno);
  if (!cleanCustNo) {
    return {
      value: null,
      error: new Error('Customer number (custNo) is required.'),
    };
  }
  if (cleanCustNo.length > MAX_CUSTNO_LENGTH) {
    return {
      value: null,
      error: new Error(
        `Customer number (custNo) must be ${MAX_CUSTNO_LENGTH} characters or fewer.`
      ),
    };
  }
  return { value: cleanCustNo, error: null };
}

function validateTransNo(transNo) {
  const cleanTransNo = normalizeTrimmedString(transNo);
  if (!cleanTransNo) {
    return {
      value: null,
      error: new Error('Transaction number (transNo) is required.'),
    };
  }
  if (cleanTransNo.length > MAX_TRANSNO_LENGTH) {
    return {
      value: null,
      error: new Error(
        `Transaction number (transNo) must be ${MAX_TRANSNO_LENGTH} characters or fewer.`
      ),
    };
  }
  return { value: cleanTransNo, error: null };
}

/**
 * Lists read-only sales transactions ordered by salesDate descending with
 * optional search, custNo filter, and 1-based pagination.
 */
export async function getAllSales({
  search = '',
  custNo = '',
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

  const cleanCustNo = normalizeTrimmedString(custNo);
  if (cleanCustNo.length > MAX_CUSTNO_LENGTH) {
    return errorResult(
      new Error(
        `Customer number (custNo) must be ${MAX_CUSTNO_LENGTH} characters or fewer.`
      ),
      'Invalid customer number.'
    );
  }

  const safeSearch = sanitizeSearchTerm(search);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  try {
    let query = supabase
      .from(TABLES.SALES)
      .select(SALES_COLUMNS, { count: 'exact' });

    if (cleanCustNo) {
      query = query.eq('custNo', cleanCustNo);
    }

    if (safeSearch) {
      query = query.or(
        `transNo.ilike.%${safeSearch}%,custNo.ilike.%${safeSearch}%,empNo.ilike.%${safeSearch}%`
      );
    }

    const { data, count, error } = await query
      .order('salesDate', { ascending: false })
      .order('transNo', { ascending: false })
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
 * Lists all read-only sales transactions for a specific customer ordered by
 * salesDate descending.
 */
export async function getSalesByCustomer(custno) {
  const custNoCheck = validateCustNo(custno);
  if (custNoCheck.error) {
    return errorResult(custNoCheck.error, 'Invalid customer number.');
  }

  try {
    const { data, count, error } = await supabase
      .from(TABLES.SALES)
      .select(SALES_COLUMNS, { count: 'exact' })
      .eq('custNo', custNoCheck.value)
      .order('salesDate', { ascending: false })
      .order('transNo', { ascending: false });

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
 * Fetches a single sales transaction and its detail line items resolved with
 * product metadata and the effective unitPrice (priceHist effDate <= salesDate,
 * falling back to product_current_price), plus line subtotals and invoice total.
 */
export async function getSalesDetail(transNo) {
  const transNoCheck = validateTransNo(transNo);
  if (transNoCheck.error) {
    return errorResult(transNoCheck.error, 'Invalid transaction number.');
  }

  const cleanTransNo = transNoCheck.value;

  try {
    const { data: saleRow, error: saleError } = await supabase
      .from(TABLES.SALES)
      .select(SALES_COLUMNS)
      .eq('transNo', cleanTransNo)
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
      .from(TABLES.SALES_DETAIL)
      .select(SALES_DETAIL_COLUMNS)
      .eq('transNo', cleanTransNo)
      .order('prodCode', { ascending: true });

    if (detailError) {
      return errorResult(detailError, 'Unable to load sales detail items.');
    }

    const detailRows = Array.isArray(detailData) ? detailData : [];
    if (detailRows.length === 0) {
      return {
        data: {
          transNo: saleRow.transNo,
          salesDate: saleRow.salesDate,
          custNo: saleRow.custNo,
          empNo: saleRow.empNo,
          sale: saleRow,
          items: [],
          invoiceTotal: 0,
        },
        count: 0,
        error: null,
      };
    }

    const prodCodes = Array.from(
      new Set(detailRows.map((row) => row.prodCode).filter(Boolean))
    );

    const { data: productData, error: productError } = await supabase
      .from(TABLES.PRODUCT)
      .select(PRODUCT_COLUMNS)
      .in('prodCode', prodCodes);

    if (productError) {
      return errorResult(productError, 'Unable to load product details.');
    }

    const productMap = new Map();
    for (const product of Array.isArray(productData) ? productData : []) {
      productMap.set(product.prodCode, product);
    }

    const effectivePriceMap = new Map();
    if (saleRow.salesDate) {
      const { data: priceHistData, error: priceHistError } = await supabase
        .from(TABLES.PRICE_HIST)
        .select(PRICE_HIST_COLUMNS)
        .in('prodCode', prodCodes)
        .lte('effDate', saleRow.salesDate)
        .order('effDate', { ascending: false });

      if (priceHistError) {
        return errorResult(priceHistError, 'Unable to load price history.');
      }

      for (const row of Array.isArray(priceHistData) ? priceHistData : []) {
        const current = effectivePriceMap.get(row.prodCode);
        if (!current || String(row.effDate || '') > String(current.effDate || '')) {
          effectivePriceMap.set(row.prodCode, {
            unitPrice: toNumeric(row.unitPrice),
            effDate: row.effDate ?? null,
          });
        }
      }
    }

    const missingPriceCodes = prodCodes.filter(
      (code) => !effectivePriceMap.has(code)
    );
    const fallbackPriceMap = new Map();

    if (missingPriceCodes.length > 0) {
      const { data: currentPriceData, error: currentPriceError } = await supabase
        .from(VIEWS.PRODUCT_CURRENT_PRICE)
        .select(PRODUCT_CURRENT_PRICE_COLUMNS)
        .in('prodCode', missingPriceCodes);

      if (currentPriceError) {
        return errorResult(
          currentPriceError,
          'Unable to load fallback product prices.'
        );
      }

      for (const row of Array.isArray(currentPriceData) ? currentPriceData : []) {
        const resolvedPrice = toNumeric(
          row.unitPrice ?? row.current_unit_price
        );
        const resolvedEffDate = row.effDate ?? row.current_eff_date ?? null;
        if (resolvedPrice !== null) {
          fallbackPriceMap.set(row.prodCode, {
            unitPrice: resolvedPrice,
            effDate: resolvedEffDate,
          });
        }
        if (!productMap.has(row.prodCode)) {
          productMap.set(row.prodCode, {
            prodCode: row.prodCode,
            description: row.description ?? null,
            unit: row.unit ?? null,
          });
        }
      }
    }

    const items = detailRows.map((detail) => {
      const product = productMap.get(detail.prodCode);
      const histEntry = effectivePriceMap.get(detail.prodCode);
      const fallbackEntry = fallbackPriceMap.get(detail.prodCode);
      const priceEntry = histEntry || fallbackEntry || null;
      const quantity = toNumeric(detail.quantity) ?? 0;
      const unitPrice = priceEntry ? priceEntry.unitPrice : null;
      const subtotal =
        unitPrice !== null ? roundCurrency(quantity * unitPrice) : 0;

      return {
        transNo: detail.transNo,
        prodCode: detail.prodCode,
        description: product?.description ?? null,
        unit: product?.unit ?? null,
        quantity,
        unitPrice,
        effDate: priceEntry?.effDate ?? null,
        priceSource: histEntry
          ? 'priceHist'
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
        transNo: saleRow.transNo,
        salesDate: saleRow.salesDate,
        custNo: saleRow.custNo,
        empNo: saleRow.empNo,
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
