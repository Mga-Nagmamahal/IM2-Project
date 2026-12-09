import { supabase } from '../lib/supabaseClient';
import { AUDIT_ACTIONS, TABLES } from '../constants/cmsContract';
import { normalizeDatabaseError } from '../utils/dbError';

const AUDIT_LOG_COLUMNS =
  'audit_id, table_name, action, record_key, old_values, new_values, action_by, action_at';
const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;
const ALLOWED_ACTIONS = ['', ...Object.values(AUDIT_ACTIONS)];

function normalizeTrimmedString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function sanitizeSearchTerm(search) {
  return normalizeTrimmedString(search).replace(/[,()]/g, '');
}

function errorResult(error, fallbackMessage) {
  return {
    data: null,
    count: 0,
    error: normalizeDatabaseError(error, fallbackMessage),
  };
}

/**
 * Lists read-only audit_log entries ordered newest first with optional
 * tableName, action, recordKey, search filters, and 1-based pagination.
 */
export async function listAuditLogs({
  tableName = '',
  action = '',
  recordKey = '',
  search = '',
  page = DEFAULT_PAGE,
  pageSize = DEFAULT_PAGE_SIZE,
} = {}) {
  const cleanAction = normalizeTrimmedString(action).toUpperCase();
  if (!ALLOWED_ACTIONS.includes(cleanAction)) {
    return errorResult(
      new Error(
        `Action filter must be one of: ${Object.values(AUDIT_ACTIONS).join(', ')}.`
      ),
      'Invalid audit action filter.'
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

  const cleanTableName = normalizeTrimmedString(tableName).toLowerCase();
  const cleanRecordKey = normalizeTrimmedString(recordKey);
  const safeSearch = sanitizeSearchTerm(search);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  try {
    let query = supabase
      .from(TABLES.AUDIT_LOG)
      .select(AUDIT_LOG_COLUMNS, { count: 'exact' });

    if (cleanTableName) {
      query = query.eq('table_name', cleanTableName);
    }

    if (cleanAction) {
      query = query.eq('action', cleanAction);
    }

    if (cleanRecordKey) {
      query = query.eq('record_key', cleanRecordKey);
    }

    if (safeSearch) {
      query = query.or(
        `record_key.ilike.%${safeSearch}%,action_by.ilike.%${safeSearch}%,table_name.ilike.%${safeSearch}%`
      );
    }

    const { data, count, error } = await query
      .order('audit_id', { ascending: false })
      .range(from, to);

    if (error) {
      return errorResult(error, 'Unable to load audit log.');
    }

    const rows = Array.isArray(data) ? data : [];
    return {
      data: rows,
      count: typeof count === 'number' ? count : rows.length,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load audit log.');
  }
}

/**
 * Fetches audit_log entries for a specific table row key ordered newest first.
 */
export async function getRecordAuditHistory(tableName, recordKey) {
  const cleanTableName = normalizeTrimmedString(tableName).toLowerCase();
  const cleanRecordKey = normalizeTrimmedString(recordKey);

  if (!cleanTableName) {
    return errorResult(
      new Error('Table name is required.'),
      'Invalid table name.'
    );
  }

  if (!cleanRecordKey) {
    return errorResult(
      new Error('Record key is required.'),
      'Invalid record key.'
    );
  }

  return listAuditLogs({
    tableName: cleanTableName,
    recordKey: cleanRecordKey,
    page: 1,
    pageSize: 50,
  });
}
