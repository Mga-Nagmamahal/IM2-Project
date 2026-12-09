import { supabase } from '../lib/supabaseClient';
import { TABLES, VIEWS } from '../constants/cmsContract';
import { normalizeDatabaseError } from '../utils/dbError';

const PRODUCT_CURRENT_PRICE_COLUMNS =
  'prodcode, description, unit, stamp, unitprice, current_unit_price, effdate, current_eff_date';
const PRODUCT_COLUMNS = 'prodcode, description, unit, stamp';
const PRICE_HIST_COLUMNS = 'effdate, prodcode, unitprice, stamp';
const MAX_PRODCODE_LENGTH = 6;
const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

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

function validateProdcode(prodcode) {
  const cleanCode = normalizeTrimmedString(prodcode);
  if (!cleanCode) {
    return {
      value: null,
      error: new Error('Product code (prodcode) is required.'),
    };
  }
  if (cleanCode.length > MAX_PRODCODE_LENGTH) {
    return {
      value: null,
      error: new Error(
        `Product code (prodcode) must be ${MAX_PRODCODE_LENGTH} characters or fewer.`
      ),
    };
  }
  return { value: cleanCode, error: null };
}

function validateEffdate(effdate) {
  const cleanDate = normalizeTrimmedString(effdate);
  if (!cleanDate) {
    return {
      value: null,
      error: new Error('Effective date (effdate) is required.'),
    };
  }

  const match = ISO_DATE_REGEX.exec(cleanDate);
  if (!match) {
    return {
      value: null,
      error: new Error('Effective date (effdate) must use YYYY-MM-DD format.'),
    };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return {
      value: null,
      error: new Error('Effective date (effdate) is not a valid calendar date.'),
    };
  }

  return { value: cleanDate, error: null };
}

function validateUnitprice(unitprice) {
  if (
    unitprice === null ||
    unitprice === undefined ||
    (typeof unitprice === 'string' && unitprice.trim() === '')
  ) {
    return {
      value: null,
      error: new Error('Unit price (unitprice) is required.'),
    };
  }

  const num = Number(unitprice);
  if (!Number.isFinite(num) || num <= 0) {
    return {
      value: null,
      error: new Error('Unit price (unitprice) must be greater than 0.'),
    };
  }

  const rounded = Math.round((num + Number.EPSILON) * 100) / 100;
  if (rounded <= 0) {
    return {
      value: null,
      error: new Error('Unit price (unitprice) must be greater than 0.'),
    };
  }

  return { value: rounded, error: null };
}

function normalizeProductRow(row) {
  const resolvedPrice = toNumeric(row?.unitprice ?? row?.current_unit_price);
  const resolvedEffDate = row?.effdate ?? row?.current_eff_date ?? null;

  return {
    prodcode: row.prodcode,
    description: row.description ?? null,
    unit: row.unit ?? null,
    stamp: row.stamp ?? null,
    unitprice: resolvedPrice,
    current_unit_price: resolvedPrice,
    effdate: resolvedEffDate,
    current_eff_date: resolvedEffDate,
  };
}

function normalizePriceHistRow(row) {
  return {
    effdate: row?.effdate ?? null,
    prodcode: row?.prodcode ?? '',
    unitprice: toNumeric(row?.unitprice),
    stamp: row?.stamp ?? null,
  };
}

/**
 * Lists active products with their latest unit price from
 * product_current_price, safely falling back to product_active + pricehist_active.
 */
export async function getProducts({ search = '' } = {}) {
  const safeSearch = sanitizeSearchTerm(search);

  try {
    let viewQuery = supabase
      .from(VIEWS.PRODUCT_CURRENT_PRICE)
      .select(PRODUCT_CURRENT_PRICE_COLUMNS, { count: 'exact' });

    if (safeSearch) {
      viewQuery = viewQuery.or(
        `prodcode.ilike.%${safeSearch}%,description.ilike.%${safeSearch}%,unit.ilike.%${safeSearch}%`
      );
    }

    const { data, count, error } = await viewQuery.order('prodcode', {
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
    // Fall through to product_active + pricehist_active fallback below.
  }

  try {
    let prodQuery = supabase
      .from(VIEWS.PRODUCT_ACTIVE)
      .select(PRODUCT_COLUMNS, { count: 'exact' });

    if (safeSearch) {
      prodQuery = prodQuery.or(
        `prodcode.ilike.%${safeSearch}%,description.ilike.%${safeSearch}%,unit.ilike.%${safeSearch}%`
      );
    }

    const {
      data: productData,
      count: productCount,
      error: productError,
    } = await prodQuery.order('prodcode', { ascending: true });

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

    const prodcodes = products.map((item) => item.prodcode).filter(Boolean);
    const { data: priceHistData, error: priceHistError } = await supabase
      .from(VIEWS.PRICE_HIST_ACTIVE)
      .select(PRICE_HIST_COLUMNS)
      .in('prodcode', prodcodes)
      .order('effdate', { ascending: false });

    if (priceHistError) {
      return errorResult(priceHistError, 'Unable to load product prices.');
    }

    const latestPriceMap = new Map();
    for (const row of Array.isArray(priceHistData) ? priceHistData : []) {
      const current = latestPriceMap.get(row.prodcode);
      if (!current || String(row.effdate || '') > String(current.effdate || '')) {
        latestPriceMap.set(row.prodcode, row);
      }
    }

    const merged = products.map((product) => {
      const latest = latestPriceMap.get(product.prodcode);
      return normalizeProductRow({
        ...product,
        unitprice: latest?.unitprice ?? null,
        effdate: latest?.effdate ?? null,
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
 * Lists all active historical price entries for a product ordered by
 * effdate descending.
 */
export async function getPriceHistory(prodcode) {
  const codeCheck = validateProdcode(prodcode);
  if (codeCheck.error) {
    return errorResult(codeCheck.error, 'Invalid product code.');
  }

  try {
    const { data, count, error } = await supabase
      .from(VIEWS.PRICE_HIST_ACTIVE)
      .select(PRICE_HIST_COLUMNS, { count: 'exact' })
      .eq('prodcode', codeCheck.value)
      .order('effdate', { ascending: false });

    if (error) {
      return errorResult(error, 'Unable to load price history.');
    }

    const rows = (Array.isArray(data) ? data : []).map(normalizePriceHistRow);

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
 * Resolves the latest unitprice for a single prodcode via
 * product_current_price with fallback to pricehist_active.
 */
export async function getCurrentPrice(prodcode) {
  const codeCheck = validateProdcode(prodcode);
  if (codeCheck.error) {
    return errorResult(codeCheck.error, 'Invalid product code.');
  }

  const cleanCode = codeCheck.value;

  try {
    const { data, error } = await supabase
      .from(VIEWS.PRODUCT_CURRENT_PRICE)
      .select(PRODUCT_CURRENT_PRICE_COLUMNS)
      .eq('prodcode', cleanCode)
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
    // Fall through to pricehist_active fallback below.
  }

  try {
    const { data, error } = await supabase
      .from(VIEWS.PRICE_HIST_ACTIVE)
      .select(PRICE_HIST_COLUMNS)
      .eq('prodcode', cleanCode)
      .order('effdate', { ascending: false })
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

    const resolvedPrice = toNumeric(data.unitprice);
    const resolvedEffDate = data.effdate ?? null;

    return {
      data: {
        prodcode: data.prodcode,
        effdate: resolvedEffDate,
        current_eff_date: resolvedEffDate,
        unitprice: resolvedPrice,
        current_unit_price: resolvedPrice,
        stamp: data.stamp ?? null,
      },
      count: 1,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load current price.');
  }
}

/**
 * Inserts a new active price entry into pricehist (effdate, prodcode, unitprice).
 * Database triggers populate stamp and append to audit_log automatically.
 */
export async function addPriceHistory({ prodcode, effdate, unitprice } = {}) {
  const codeCheck = validateProdcode(prodcode);
  if (codeCheck.error) {
    return errorResult(codeCheck.error, 'Invalid product code.');
  }

  const dateCheck = validateEffdate(effdate);
  if (dateCheck.error) {
    return errorResult(dateCheck.error, 'Invalid effective date.');
  }

  const priceCheck = validateUnitprice(unitprice);
  if (priceCheck.error) {
    return errorResult(priceCheck.error, 'Invalid unit price.');
  }

  try {
    const { data, error } = await supabase
      .from(TABLES.PRICE_HIST)
      .insert({
        prodcode: codeCheck.value,
        effdate: dateCheck.value,
        unitprice: priceCheck.value,
        is_deleted: false,
      })
      .select(PRICE_HIST_COLUMNS)
      .single();

    if (error) {
      if (error.code === '23505') {
        const duplicateErr = new Error(
          `A price entry for ${codeCheck.value} on ${dateCheck.value} already exists. Edit the existing price instead.`
        );
        duplicateErr.code = error.code;
        return { data: null, count: 0, error: duplicateErr };
      }
      return errorResult(error, 'Unable to add price history entry.');
    }

    return {
      data: data ? normalizePriceHistRow(data) : null,
      count: data ? 1 : 0,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to add price history entry.');
  }
}

export const addProductPrice = addPriceHistory;

/**
 * Updates unitprice for an existing active pricehist row identified by
 * (prodcode, effdate). Database triggers update stamp and audit_log.
 */
export async function updatePriceHistory({ prodcode, effdate, unitprice } = {}) {
  const codeCheck = validateProdcode(prodcode);
  if (codeCheck.error) {
    return errorResult(codeCheck.error, 'Invalid product code.');
  }

  const dateCheck = validateEffdate(effdate);
  if (dateCheck.error) {
    return errorResult(dateCheck.error, 'Invalid effective date.');
  }

  const priceCheck = validateUnitprice(unitprice);
  if (priceCheck.error) {
    return errorResult(priceCheck.error, 'Invalid unit price.');
  }

  try {
    const { data, error } = await supabase
      .from(TABLES.PRICE_HIST)
      .update({ unitprice: priceCheck.value })
      .eq('prodcode', codeCheck.value)
      .eq('effdate', dateCheck.value)
      .eq('is_deleted', false)
      .select(PRICE_HIST_COLUMNS)
      .single();

    if (error) {
      return errorResult(error, 'Unable to update price history entry.');
    }

    return {
      data: data ? normalizePriceHistRow(data) : null,
      count: data ? 1 : 0,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to update price history entry.');
  }
}

export const updateProductPrice = updatePriceHistory;
