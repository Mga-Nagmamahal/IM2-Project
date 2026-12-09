import { supabase } from '../lib/supabaseClient';
import { TABLES, USER_TYPES, RECORD_STATUS } from '../constants/cmsContract';
import { formatStamp } from '../utils/stamp';

export const SUPERADMIN_MODIFICATION_ERROR =
  'SUPERADMIN accounts cannot be modified';

const USER_COLUMNS =
  'userId, firstName, lastName, username, email, user_type, record_status, stamp';
const USER_MODULE_RIGHTS_COLUMNS = 'userId, moduleCode, rightCode, hasRight';
const MODULE_COLUMNS = 'moduleCode, moduleName';
const RIGHTS_COLUMNS = 'rightCode, rightName, moduleCode';

const ADMIN_STAMP_ACTIONS = Object.freeze({
  ACTIVATE: 'ACTIVATE',
  DEACTIVATE: 'DEACTIVATE',
});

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
    error: normalizeServiceError(error, fallbackMessage),
  };
}

function sanitizeSearchTerm(search) {
  return normalizeTrimmedString(search).replace(/[,()]/g, '');
}

function resolveActor(actorUsername) {
  return normalizeTrimmedString(actorUsername) || 'system';
}

function resolveActorUserType(actorUserType) {
  if (typeof actorUserType === 'string') {
    return actorUserType.trim();
  }
  if (
    actorUserType &&
    typeof actorUserType === 'object' &&
    typeof actorUserType.actorUserType === 'string'
  ) {
    return actorUserType.actorUserType.trim();
  }
  return '';
}

function validateRequiredId(value, label) {
  const cleanValue = normalizeTrimmedString(value);
  if (!cleanValue) {
    return {
      value: null,
      error: new Error(`${label} is required.`),
    };
  }
  return { value: cleanValue, error: null };
}

function normalizeHasRight(value) {
  if (typeof value === 'boolean') {
    return { value: value ? 1 : 0, error: null };
  }
  if (value === 0 || value === 1) {
    return { value, error: null };
  }
  return {
    value: null,
    error: new Error('hasRight must be 0 or 1.'),
  };
}

/**
 * Verifies the target user exists and is not a SUPERADMIN before any mutation
 * unless the actor is explicitly a SUPERADMIN.
 */
async function assertTargetNotSuperadmin(userId, actorUserType) {
  try {
    const { data, error } = await supabase
      .from(TABLES.USER)
      .select('userId, user_type')
      .eq('userId', userId)
      .maybeSingle();

    if (error) {
      return {
        ok: false,
        error: normalizeServiceError(error, 'Unable to verify target user.'),
      };
    }

    if (!data) {
      return {
        ok: false,
        error: new Error('User not found.'),
      };
    }

    if (
      data.user_type === USER_TYPES.SUPERADMIN &&
      resolveActorUserType(actorUserType) !== USER_TYPES.SUPERADMIN
    ) {
      return {
        ok: false,
        error: new Error(SUPERADMIN_MODIFICATION_ERROR),
      };
    }

    return { ok: true, targetUser: data, error: null };
  } catch (err) {
    return {
      ok: false,
      error: normalizeServiceError(err, 'Unable to verify target user.'),
    };
  }
}

async function setUserRecordStatus(
  userId,
  recordStatus,
  stampAction,
  actorUsername,
  fallbackMessage,
  actorUserType
) {
  const userIdCheck = validateRequiredId(userId, 'User ID (userId)');
  if (userIdCheck.error) {
    return errorResult(userIdCheck.error, 'Invalid user ID.');
  }

  const guard = await assertTargetNotSuperadmin(
    userIdCheck.value,
    actorUserType
  );
  if (!guard.ok) {
    return { data: null, error: guard.error };
  }

  const actor = resolveActor(actorUsername);
  const patch = {
    record_status: recordStatus,
    stamp: formatStamp(stampAction, actor),
  };

  try {
    const { data, error } = await supabase
      .from(TABLES.USER)
      .update(patch)
      .eq('userId', userIdCheck.value)
      .select(USER_COLUMNS)
      .single();

    if (error) {
      return errorResult(error, fallbackMessage);
    }

    return {
      data: data ?? null,
      error: null,
    };
  } catch (err) {
    return errorResult(err, fallbackMessage);
  }
}

/**
 * Lists users ordered by username and firstName with optional search filtering.
 */
export async function getUsers({ search = '' } = {}) {
  const safeSearch = sanitizeSearchTerm(search);

  try {
    let query = supabase.from(TABLES.USER).select(USER_COLUMNS);

    if (safeSearch) {
      query = query.or(
        `username.ilike.%${safeSearch}%,firstName.ilike.%${safeSearch}%,lastName.ilike.%${safeSearch}%,email.ilike.%${safeSearch}%`
      );
    }

    const { data, error } = await query
      .order('username', { ascending: true })
      .order('firstName', { ascending: true });

    if (error) {
      return errorResult(error, 'Unable to load users.');
    }

    return {
      data: Array.isArray(data) ? data : [],
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load users.');
  }
}

/**
 * Lists all module right assignments for a given userId.
 */
export async function getUserRights(userId) {
  const userIdCheck = validateRequiredId(userId, 'User ID (userId)');
  if (userIdCheck.error) {
    return errorResult(userIdCheck.error, 'Invalid user ID.');
  }

  try {
    const { data, error } = await supabase
      .from(TABLES.USER_MODULE_RIGHTS)
      .select(USER_MODULE_RIGHTS_COLUMNS)
      .eq('userId', userIdCheck.value)
      .order('moduleCode', { ascending: true })
      .order('rightCode', { ascending: true });

    if (error) {
      return errorResult(error, 'Unable to load user rights.');
    }

    return {
      data: Array.isArray(data) ? data : [],
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load user rights.');
  }
}

/**
 * Lists all CMS modules ordered by moduleCode.
 */
export async function getModules() {
  try {
    const { data, error } = await supabase
      .from(TABLES.MODULE)
      .select(MODULE_COLUMNS)
      .order('moduleCode', { ascending: true });

    if (error) {
      return errorResult(error, 'Unable to load modules.');
    }

    return {
      data: Array.isArray(data) ? data : [],
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load modules.');
  }
}

/**
 * Lists all CMS rights definitions ordered by moduleCode and rightCode.
 */
export async function getRights() {
  try {
    const { data, error } = await supabase
      .from(TABLES.RIGHTS)
      .select(RIGHTS_COLUMNS)
      .order('moduleCode', { ascending: true })
      .order('rightCode', { ascending: true });

    if (error) {
      return errorResult(error, 'Unable to load rights.');
    }

    return {
      data: Array.isArray(data) ? data : [],
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to load rights.');
  }
}

/**
 * Activates a non-SUPERADMIN user with an ACTIVATE audit stamp.
 */
export async function activateUser(userId, actorUsername, actorUserType) {
  return setUserRecordStatus(
    userId,
    RECORD_STATUS.ACTIVE,
    ADMIN_STAMP_ACTIONS.ACTIVATE,
    actorUsername,
    'Unable to activate user.',
    actorUserType
  );
}

/**
 * Soft-deactivates a non-SUPERADMIN user with a DEACTIVATE audit stamp.
 */
export async function deactivateUser(userId, actorUsername, actorUserType) {
  return setUserRecordStatus(
    userId,
    RECORD_STATUS.INACTIVE,
    ADMIN_STAMP_ACTIONS.DEACTIVATE,
    actorUsername,
    'Unable to deactivate user.',
    actorUserType
  );
}

/**
 * Updates hasRight (0 or 1) for a non-SUPERADMIN user's module right,
 * or for a SUPERADMIN user only when actorUserType is SUPERADMIN.
 */
export async function updateUserRight(
  userId,
  moduleCode,
  rightCode,
  hasRight,
  actorUserType
) {
  const userIdCheck = validateRequiredId(userId, 'User ID (userId)');
  if (userIdCheck.error) {
    return errorResult(userIdCheck.error, 'Invalid user ID.');
  }

  const moduleCodeCheck = validateRequiredId(
    moduleCode,
    'Module code (moduleCode)'
  );
  if (moduleCodeCheck.error) {
    return errorResult(moduleCodeCheck.error, 'Invalid module code.');
  }

  const rightCodeCheck = validateRequiredId(rightCode, 'Right code (rightCode)');
  if (rightCodeCheck.error) {
    return errorResult(rightCodeCheck.error, 'Invalid right code.');
  }

  const hasRightCheck = normalizeHasRight(hasRight);
  if (hasRightCheck.error) {
    return errorResult(hasRightCheck.error, 'Invalid hasRight value.');
  }

  const guard = await assertTargetNotSuperadmin(
    userIdCheck.value,
    actorUserType
  );
  if (!guard.ok) {
    return { data: null, error: guard.error };
  }

  try {
    const { data, error } = await supabase
      .from(TABLES.USER_MODULE_RIGHTS)
      .update({ hasRight: hasRightCheck.value })
      .eq('userId', userIdCheck.value)
      .eq('moduleCode', moduleCodeCheck.value)
      .eq('rightCode', rightCodeCheck.value)
      .select(USER_MODULE_RIGHTS_COLUMNS)
      .single();

    if (error) {
      return errorResult(error, 'Unable to update user right.');
    }

    return {
      data: data ?? null,
      error: null,
    };
  } catch (err) {
    return errorResult(err, 'Unable to update user right.');
  }
}
