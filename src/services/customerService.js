import { supabase } from '../lib/supabaseClient';
import {
  TABLES,
  VIEWS,
  RPCS,
  PAY_TERMS,
  USER_TYPES,
} from '../constants/cmsContract';
import { normalizeDatabaseError } from '../utils/dbError';

const CUSTOMER_COLUMNS =
  'custno, custname, address, payterm, is_deleted, stamp';
const MAX_CUSTNO_LENGTH = 5;
const MAX_CUSTNAME_LENGTH = 20;
const MAX_ADDRESS_LENGTH = 50;
const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const ALLOWED_SORT_COLUMNS = [
  'custno',
  'custname',
  'address',
  'payterm',
  'is_deleted',
  'stamp',
];
const CUSTOMER_STATUS_FILTERS = {
  ACTIVE: 'ACTIVE',
  DELETED: 'DELETED',
  ALL: 'ALL',
};
const ALLOWED_STATUS_FILTERS = Object.values(CUSTOMER_STATUS_FILTERS);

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

function validateCustname(custname) {
  const cleanCustname = normalizeTrimmedString(custname);
  if (!cleanCustname) {
    return {
      value: null,
      error: new Error('Customer name (custname) is required.'),
    };
  }
  if (cleanCustname.length > MAX_CUSTNAME_LENGTH) {
    return {
      value: null,
      error: new Error(
        `Customer name (custname) must be ${MAX_CUSTNAME_LENGTH} characters or fewer.`
      ),
    };
  }
  return { value: cleanCustname, error: null };
}

function validateAddress(address) {
  if (address === null || address === undefined) {
    return { value: null, error: null };
  }
  if (typeof address !== 'string') {
    return { value: null, error: new Error('Address must be a string.') };
  }
  const cleanAddress = address.trim();
  if (!cleanAddress) {
    return { value: null, error: null };
  }
  if (cleanAddress.length > MAX_ADDRESS_LENGTH) {
    return {
      value: null,
      error: new Error(
        `Address must be ${MAX_ADDRESS_LENGTH} characters or fewer.`
      ),
    };
  }
  return { value: cleanAddress, error: null };
}

function validatePayterm(payterm) {
  const cleanPayterm = normalizeTrimmedString(payterm).toUpperCase();
  if (!cleanPayterm || !PAY_TERMS.includes(cleanPayterm)) {
    return {
      value: null,
      error: new Error(
        `Payment term (payterm) must be one of: ${PAY_TERMS.join(', ')}.`
      ),
    };
  }
  return { value: cleanPayterm, error: null };
}

function resolveActor(actorUsername, payload) {
  return (
    normalizeTrimmedString(actorUsername) ||
    normalizeTrimmedString(payload?.actor) ||
    normalizeTrimmedString(payload?.username) ||
    'system'
  );
}

/**
 * Lists customers with optional search, active/deleted status filtering
 * (querying customer_active for active rows or customer for deleted/all),
 * payterm filtering, sorting, and 1-based pagination.
 */
export async function listCustomers({
  search = '',
  status = CUSTOMER_STATUS_FILTERS.ACTIVE,
  isDeleted,
  payterm = '',
  page = DEFAULT_PAGE,
  pageSize = DEFAULT_PAGE_SIZE,
  sortBy = 'custno',
  ascending = true,
} = {}) {
  let normalizedStatus;
  if (typeof isDeleted === 'boolean') {
    normalizedStatus = isDeleted
      ? CUSTOMER_STATUS_FILTERS.DELETED
      : CUSTOMER_STATUS_FILTERS.ACTIVE;
  } else {
    normalizedStatus = normalizeTrimmedString(status).toUpperCase();
  }

  if (!ALLOWED_STATUS_FILTERS.includes(normalizedStatus)) {
    return errorResult(
      new Error(
        `Status filter must be one of: ${ALLOWED_STATUS_FILTERS.join(', ')}.`
      ),
      'Invalid status filter.'
    );
  }

  const rawPayterm = normalizeTrimmedString(payterm).toUpperCase();
  if (rawPayterm && !PAY_TERMS.includes(rawPayterm)) {
    return errorResult(
      new Error(
        `Payment term (payterm) must be one of: ${PAY_TERMS.join(', ')}.`
      ),
      'Invalid payment term.'
    );
  }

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

  const cleanSortBy = normalizeTrimmedString(sortBy) || 'custno';
  if (!ALLOWED_SORT_COLUMNS.includes(cleanSortBy)) {
    return errorResult(
      new Error(
        `Sort column must be one of: ${ALLOWED_SORT_COLUMNS.join(', ')}.`
      ),
      'Invalid sort column.'
    );
  }

  const safeSearch = sanitizeSearchTerm(search);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  try {
    const sourceTable =
      normalizedStatus === CUSTOMER_STATUS_FILTERS.ACTIVE
        ? VIEWS.CUSTOMER_ACTIVE
        : TABLES.CUSTOMER;

    let query = supabase
      .from(sourceTable)
      .select(CUSTOMER_COLUMNS, { count: 'exact' });

    if (normalizedStatus === CUSTOMER_STATUS_FILTERS.DELETED) {
      query = query.eq('is_deleted', true);
    }

    if (rawPayterm) {
      query = query.eq('payterm', rawPayterm);
    }

    if (safeSearch) {
      query = query.or(
        `custno.ilike.%${safeSearch}%,custname.ilike.%${safeSearch}%,address.ilike.%${safeSearch}%,payterm.ilike.%${safeSearch}%`
      );
    }

    const { data, count, error } = await query
      .order(cleanSortBy, { ascending: Boolean(ascending) })
      .range(from, to);

    if (error) {
      return errorResult(error, 'Unable to load customers.');
    }

    const rows = Array.isArray(data) ? data : [];
    return {
      data: rows,
      count: typeof count === 'number' ? count : rows.length,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load customers.');
  }
}

/**
 * Convenience wrapper accepting either a userType string
 * ('USER' | 'ADMIN' | 'SUPERADMIN') or a listCustomers options object.
 */
export async function getCustomers(userTypeOrOptions) {
  if (typeof userTypeOrOptions === 'string') {
    const normalizedRole = normalizeTrimmedString(userTypeOrOptions).toUpperCase();
    const status =
      normalizedRole === USER_TYPES.ADMIN ||
      normalizedRole === USER_TYPES.SUPERADMIN
        ? CUSTOMER_STATUS_FILTERS.ALL
        : CUSTOMER_STATUS_FILTERS.ACTIVE;
    return listCustomers({ status });
  }

  if (userTypeOrOptions && typeof userTypeOrOptions === 'object') {
    return listCustomers(userTypeOrOptions);
  }

  return listCustomers({ status: CUSTOMER_STATUS_FILTERS.ACTIVE });
}

/**
 * Fetches a single customer record by custno.
 */
export async function getCustomerById(custno) {
  const custnoCheck = validateCustno(custno);
  if (custnoCheck.error) {
    return errorResult(custnoCheck.error, 'Invalid customer number.');
  }

  try {
    const { data, error } = await supabase
      .from(TABLES.CUSTOMER)
      .select(CUSTOMER_COLUMNS)
      .eq('custno', custnoCheck.value)
      .maybeSingle();

    if (error) {
      return errorResult(error, 'Unable to load customer.');
    }

    return {
      data: data ?? null,
      count: data ? 1 : 0,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load customer.');
  }
}

/**
 * Creates a new active customer record via rpc_create_customer so PostgreSQL
 * sets app.username and database triggers populate stamp & audit_log.
 */
export async function createCustomer(payload = {}, actorUsername) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return errorResult(
      new Error('Customer payload must be an object.'),
      'Invalid customer payload.'
    );
  }

  const custnoCheck = validateCustno(payload.custno);
  if (custnoCheck.error) {
    return errorResult(custnoCheck.error, 'Invalid customer number.');
  }

  const custnameCheck = validateCustname(payload.custname);
  if (custnameCheck.error) {
    return errorResult(custnameCheck.error, 'Invalid customer name.');
  }

  const addressCheck = validateAddress(payload.address);
  if (addressCheck.error) {
    return errorResult(addressCheck.error, 'Invalid customer address.');
  }

  const paytermCheck = validatePayterm(payload.payterm);
  if (paytermCheck.error) {
    return errorResult(paytermCheck.error, 'Invalid payment term.');
  }

  const actor = resolveActor(actorUsername, payload);

  try {
    const { data, error } = await supabase
      .rpc(RPCS.CREATE_CUSTOMER, {
        p_custno: custnoCheck.value,
        p_custname: custnameCheck.value,
        p_address: addressCheck.value,
        p_payterm: paytermCheck.value,
        p_actor: actor,
      })
      .single();

    if (error) {
      return errorResult(error, 'Unable to create customer.');
    }

    return {
      data: data ?? null,
      count: data ? 1 : 0,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to create customer.');
  }
}

export const addCustomer = createCustomer;

/**
 * Updates editable fields (custname, address, payterm) of an existing customer
 * via rpc_update_customer. Primary key and is_deleted are never altered here.
 */
export async function updateCustomer(custno, updates = {}, actorUsername) {
  const custnoCheck = validateCustno(custno);
  if (custnoCheck.error) {
    return errorResult(custnoCheck.error, 'Invalid customer number.');
  }

  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
    return errorResult(
      new Error('Customer updates must be an object.'),
      'Invalid customer updates.'
    );
  }

  const patch = {};

  if (Object.prototype.hasOwnProperty.call(updates, 'custname')) {
    const custnameCheck = validateCustname(updates.custname);
    if (custnameCheck.error) {
      return errorResult(custnameCheck.error, 'Invalid customer name.');
    }
    patch.custname = custnameCheck.value;
  }

  if (Object.prototype.hasOwnProperty.call(updates, 'address')) {
    const addressCheck = validateAddress(updates.address);
    if (addressCheck.error) {
      return errorResult(addressCheck.error, 'Invalid customer address.');
    }
    patch.address = addressCheck.value;
  }

  if (Object.prototype.hasOwnProperty.call(updates, 'payterm')) {
    const paytermCheck = validatePayterm(updates.payterm);
    if (paytermCheck.error) {
      return errorResult(paytermCheck.error, 'Invalid payment term.');
    }
    patch.payterm = paytermCheck.value;
  }

  if (Object.keys(patch).length === 0) {
    return errorResult(
      new Error(
        'At least one editable field (custname, address, payterm) is required.'
      ),
      'No editable customer fields provided.'
    );
  }

  const actor = resolveActor(actorUsername, updates);

  try {
    const { data, error } = await supabase
      .rpc(RPCS.UPDATE_CUSTOMER, {
        p_custno: custnoCheck.value,
        p_updates: patch,
        p_actor: actor,
      })
      .single();

    if (error) {
      return errorResult(error, 'Unable to update customer.');
    }

    return {
      data: data ?? null,
      count: data ? 1 : 0,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to update customer.');
  }
}

/**
 * Soft-deletes a customer by setting is_deleted = true via rpc_soft_delete_customer.
 * Surfaces trg_check_children() active-child-record errors cleanly.
 */
export async function softDeleteCustomer(custno, actorUsername) {
  const custnoCheck = validateCustno(custno);
  if (custnoCheck.error) {
    return errorResult(custnoCheck.error, 'Invalid customer number.');
  }

  const actor = resolveActor(actorUsername);

  try {
    const { data, error } = await supabase
      .rpc(RPCS.SOFT_DELETE_CUSTOMER, {
        p_custno: custnoCheck.value,
        p_actor: actor,
      })
      .single();

    if (error) {
      return errorResult(error, 'Unable to delete customer.');
    }

    return {
      data: data ?? null,
      count: data ? 1 : 0,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to delete customer.');
  }
}

/**
 * Restores a soft-deleted customer by setting is_deleted = false via rpc_restore_customer.
 */
export async function restoreCustomer(custno, actorUsername) {
  const custnoCheck = validateCustno(custno);
  if (custnoCheck.error) {
    return errorResult(custnoCheck.error, 'Invalid customer number.');
  }

  const actor = resolveActor(actorUsername);

  try {
    const { data, error } = await supabase
      .rpc(RPCS.RESTORE_CUSTOMER, {
        p_custno: custnoCheck.value,
        p_actor: actor,
      })
      .single();

    if (error) {
      return errorResult(error, 'Unable to restore customer.');
    }

    return {
      data: data ?? null,
      count: data ? 1 : 0,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to restore customer.');
  }
}

export const recoverCustomer = restoreCustomer;
