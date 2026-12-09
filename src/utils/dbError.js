const ACTIVE_CHILDREN_REGEX =
  /Cannot delete (\w+) row:\s*(\d+)\s*active related record\(s\) still exist/i;
const HARD_DELETE_REGEX = /Hard delete\/truncate not allowed on\s+(\w+)/i;
const AUDIT_APPEND_ONLY_REGEX = /audit_log is append-only/i;

function extractErrorMetadata(error) {
  if (!error || typeof error !== 'object') {
    return {};
  }
  const meta = {};
  if (error.status !== undefined) {
    meta.status = error.status;
  }
  if (error.code !== undefined) {
    meta.code = error.code;
  }
  if (error.details !== undefined) {
    meta.details = error.details;
  }
  if (error.hint !== undefined) {
    meta.hint = error.hint;
  }
  return meta;
}

/**
 * Inspects a PostgreSQL/PostgREST error for HopeDB trigger exceptions
 * (`trg_check_children`, `trg_block_hard_delete`, `trg_protect_audit_log`)
 * and returns structured metadata + a clear user-facing message.
 */
export function parseTriggerError(error) {
  const rawMessage =
    typeof error?.message === 'string' ? error.message.trim() : '';
  const rawDetails =
    typeof error?.details === 'string' ? error.details.trim() : '';
  const combined = [rawMessage, rawDetails].filter(Boolean).join(' ');

  const childrenMatch = combined.match(ACTIVE_CHILDREN_REGEX);
  if (childrenMatch) {
    const blockedTable = childrenMatch[1];
    const activeChildCount = Number(childrenMatch[2]);
    return {
      isTriggerError: true,
      isActiveChildrenError: true,
      isHardDeleteBlocked: false,
      isAuditLogProtected: false,
      blockedTable,
      activeChildCount: Number.isFinite(activeChildCount)
        ? activeChildCount
        : null,
      message: `Cannot delete ${blockedTable} record because ${childrenMatch[2]} active related record(s) still exist. Remove or soft-delete related child records first.`,
    };
  }

  const hardDeleteMatch = combined.match(HARD_DELETE_REGEX);
  if (hardDeleteMatch) {
    const blockedTable = hardDeleteMatch[1];
    return {
      isTriggerError: true,
      isActiveChildrenError: false,
      isHardDeleteBlocked: true,
      isAuditLogProtected: false,
      blockedTable,
      activeChildCount: null,
      message: `Hard delete is blocked on ${blockedTable}. Use soft delete instead.`,
    };
  }

  if (AUDIT_APPEND_ONLY_REGEX.test(combined)) {
    return {
      isTriggerError: true,
      isActiveChildrenError: false,
      isHardDeleteBlocked: false,
      isAuditLogProtected: true,
      blockedTable: 'audit_log',
      activeChildCount: null,
      message: 'Audit log records are append-only and cannot be modified.',
    };
  }

  return {
    isTriggerError: false,
    isActiveChildrenError: false,
    isHardDeleteBlocked: false,
    isAuditLogProtected: false,
    blockedTable: null,
    activeChildCount: null,
    message: rawMessage,
  };
}

/**
 * Normalizes Supabase / PostgREST errors and thrown exceptions into an Error
 * instance while preserving PostgreSQL status/code/trigger metadata.
 */
export function normalizeDatabaseError(error, fallbackMessage) {
  const parsed = parseTriggerError(error);
  const meta = extractErrorMetadata(error);

  let normalized;
  if (parsed.isTriggerError && parsed.message) {
    normalized = new Error(parsed.message);
  } else if (error instanceof Error && error.message?.trim()) {
    normalized = error;
  } else if (parsed.message) {
    normalized = new Error(parsed.message);
  } else {
    normalized = new Error(fallbackMessage);
  }

  Object.assign(normalized, meta);

  if (parsed.isActiveChildrenError) {
    normalized.isActiveChildrenError = true;
    normalized.blockedTable = parsed.blockedTable;
    normalized.activeChildCount = parsed.activeChildCount;
  }
  if (parsed.isHardDeleteBlocked) {
    normalized.isHardDeleteBlocked = true;
    normalized.blockedTable = parsed.blockedTable;
  }
  if (parsed.isAuditLogProtected) {
    normalized.isAuditLogProtected = true;
  }

  return normalized;
}
