import { supabase } from '../lib/supabaseClient';
import { TABLES, VIEWS } from '../constants/cmsContract';

const PRODUCT_CURRENT_PRICE_COLUMNS =
  'prodCode, description, unit, unitPrice, current_unit_price, effDate, current_eff_date';
const PRODUCT_COLUMNS = 'prodCode, description, unit';
const PRICE_HIST_COLUMNS = 'effDate, prodCode, unitPrice';
const MAX_PRODCODE_LENGTH = 6;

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

function validateProdCode(prodCode) {
  const cleanCode = normalizeTrimmedString(prodCode);
  if (!cleanCode) {
    return {
      value: null,
      error: new Error('Product code (prodCode) is required.'),
    };
  }
  if (cleanCode.length > MAX_PRODCODE_LENGTH) {
    return {
      value: null,
      error: new Error(
        `Product code (prodCode) must be ${MAX_PRODCODE_LENGTH} characters or fewer.`
      ),
    };
  }
  return { value: cleanCode, error: null };
}

function normalizeProductRow(row) {
  const resolvedPrice = toNumeric(row?.unitPrice ?? row?.current_unit_price);
  const resolvedEffDate = row?.effDate ?? row?.current_eff_date ?? null;

  return {
    prodCode: row.prodCode,
    description: row.description ?? null,
    unit: row.unit ?? null,
    unitPrice: resolvedPrice,
    current_unit_price: resolvedPrice,
    effDate: resolvedEffDate,
    current_eff_date: resolvedEffDate,
  };
}

/**
 * Lists read-only products with their latest unit price from
 * product_current_price, safely falling back to product + priceHist.
 */
export async function getProducts({ search = '' } = {}) {
  const safeSearch = sanitizeSearchTerm(search);

  try {
    let viewQuery = supabase
      .from(VIEWS.PRODUCT_CURRENT_PRICE)
      .select(PRODUCT_CURRENT_PRICE_COLUMNS, { count: 'exact' });

    if (safeSearch) {
      viewQuery = viewQuery.or(
        `prodCode.ilike.%${safeSearch}%,description.ilike.%${safeSearch}%,unit.ilike.%${safeSearch}%`
      );
    }

    const { data, count, error } = await viewQuery.order('prodCode', {
      ascending: true,
    });

    if (!error) {
      const rows = (Array.isArray(data) ? data : []).map(normalizeProductRow);
      return {
        data: rows,
        count: typeof count === 'number' ? count : rows.length,
        error: null,
      };
    }
  } catch {
    // Fall through to base table + priceHist fallback below.
  }

  try {
    let prodQuery = supabase
      .from(TABLES.PRODUCT)
      .select(PRODUCT_COLUMNS, { count: 'exact' });

    if (safeSearch) {
      prodQuery = prodQuery.or(
        `prodCode.ilike.%${safeSearch}%,description.ilike.%${safeSearch}%,unit.ilike.%${safeSearch}%`
      );
    }

    const {
      data: productData,
      count: productCount,
      error: productError,
    } = await prodQuery.order('prodCode', { ascending: true });

    if (productError) {
      return errorResult(productError, 'Unable to load products.');
    }

    const products = Array.isArray(productData) ? productData : [];
    if (products.length === 0) {
      return {
        data: [],
        count: 0,
        error: null,
      };
    }

    const prodCodes = products.map((item) => item.prodCode).filter(Boolean);
    const { data: priceHistData, error: priceHistError } = await supabase
      .from(TABLES.PRICE_HIST)
      .select(PRICE_HIST_COLUMNS)
      .in('prodCode', prodCodes)
      .order('effDate', { ascending: false });

    if (priceHistError) {
      return errorResult(priceHistError, 'Unable to load product prices.');
    }

    const latestPriceMap = new Map();
    for (const row of Array.isArray(priceHistData) ? priceHistData : []) {
      const current = latestPriceMap.get(row.prodCode);
      if (!current || String(row.effDate || '') > String(current.effDate || '')) {
        latestPriceMap.set(row.prodCode, row);
      }
    }

    const merged = products.map((product) => {
      const latest = latestPriceMap.get(product.prodCode);
      return normalizeProductRow({
        ...product,
        unitPrice: latest?.unitPrice ?? null,
        effDate: latest?.effDate ?? null,
      });
    });

    return {
      data: merged,
      count: typeof productCount === 'number' ? productCount : merged.length,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load products.');
  }
}

/**
 * Lists all read-only historical price entries for a product ordered by
 * effDate descending.
 */
export async function getPriceHistory(prodCode) {
  const codeCheck = validateProdCode(prodCode);
  if (codeCheck.error) {
    return errorResult(codeCheck.error, 'Invalid product code.');
  }

  try {
    const { data, count, error } = await supabase
      .from(TABLES.PRICE_HIST)
      .select(PRICE_HIST_COLUMNS, { count: 'exact' })
      .eq('prodCode', codeCheck.value)
      .order('effDate', { ascending: false });

    if (error) {
      return errorResult(error, 'Unable to load price history.');
    }

    const rows = (Array.isArray(data) ? data : []).map((row) => ({
      effDate: row.effDate ?? null,
      prodCode: row.prodCode,
      unitPrice: toNumeric(row.unitPrice),
    }));

    return {
      data: rows,
      count: typeof count === 'number' ? count : rows.length,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load price history.');
  }
}

/**
 * Resolves the latest unitPrice for a single prodCode via
 * product_current_price with fallback to priceHist.
 */
export async function getCurrentPrice(prodCode) {
  const codeCheck = validateProdCode(prodCode);
  if (codeCheck.error) {
    return errorResult(codeCheck.error, 'Invalid product code.');
  }

  const cleanCode = codeCheck.value;

  try {
    const { data, error } = await supabase
      .from(VIEWS.PRODUCT_CURRENT_PRICE)
      .select(PRODUCT_CURRENT_PRICE_COLUMNS)
      .eq('prodCode', cleanCode)
      .maybeSingle();

    if (!error) {
      if (!data) {
        return {
          data: null,
          count: 0,
          error: null,
        };
      }

      return {
        data: normalizeProductRow(data),
        count: 1,
        error: null,
      };
    }
  } catch {
    // Fall through to priceHist fallback below.
  }

  try {
    const { data, error } = await supabase
      .from(TABLES.PRICE_HIST)
      .select(PRICE_HIST_COLUMNS)
      .eq('prodCode', cleanCode)
      .order('effDate', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      return errorResult(error, 'Unable to load current price.');
    }

    if (!data) {
      return {
        data: null,
        count: 0,
        error: null,
      };
    }

    const resolvedPrice = toNumeric(data.unitPrice);
    const resolvedEffDate = data.effDate ?? null;

    return {
      data: {
        prodCode: data.prodCode,
        effDate: resolvedEffDate,
        current_eff_date: resolvedEffDate,
        unitPrice: resolvedPrice,
        current_unit_price: resolvedPrice,
      },
      count: 1,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load current price.');
  }
}
