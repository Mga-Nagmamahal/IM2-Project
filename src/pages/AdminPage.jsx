import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RECORD_STATUS, RIGHTS, USER_TYPES } from '../constants/cmsContract';
import { useAuth } from '../context/AuthContext';
import { useRights } from '../context/UserRightsContext';
import AuditLogViewer from '../components/AuditLogViewer';
import LoadingSpinner from '../components/LoadingSpinner';
import UserRightsModal from '../components/UserRightsModal';
import {
  activateUser,
  deactivateUser,
  getUsers,
  SUPERADMIN_MODIFICATION_ERROR,
} from '../services/adminService';

export const ADMIN_RIGHT_REQUIRED_ERROR =
  'You do not have permission (ADM_USER) to manage users or rights.';

function useSafeAuth() {
  try {
    return useAuth();
  } catch (err) {
    if (err instanceof Error && /AuthProvider/i.test(err.message)) {
      return {
        profile: null,
        user: null,
      };
    }
    throw err;
  }
}

function useSafeRights() {
  try {
    return useRights();
  } catch (err) {
    if (err instanceof Error && /UserRightsProvider/i.test(err.message)) {
      return null;
    }
    throw err;
  }
}

function resolveIsSuperAdmin(auth, rightsContext) {
  if (rightsContext) {
    if (typeof rightsContext.isSuperAdmin === 'boolean') {
      return rightsContext.isSuperAdmin;
    }
    return auth?.profile?.user_type === USER_TYPES.SUPERADMIN;
  }
  if (typeof auth?.isSuperAdmin === 'boolean') {
    return auth.isSuperAdmin;
  }
  return auth?.profile?.user_type === USER_TYPES.SUPERADMIN;
}

function resolveHasAdminRight(auth, rightsContext) {
  if (resolveIsSuperAdmin(auth, rightsContext)) {
    return true;
  }
  if (rightsContext) {
    if (typeof rightsContext.hasRight === 'function') {
      return Boolean(rightsContext.hasRight(RIGHTS.ADM_USER));
    }
    if (rightsContext.rights && typeof rightsContext.rights === 'object') {
      return Number(rightsContext.rights[RIGHTS.ADM_USER]) === 1;
    }
    return false;
  }
  if (typeof auth?.hasRight === 'function') {
    return Boolean(auth.hasRight(RIGHTS.ADM_USER));
  }
  if (auth?.rights && typeof auth.rights === 'object') {
    return (
      Number(auth.rights[RIGHTS.ADM_USER]) === 1 ||
      auth.rights[RIGHTS.ADM_USER] === true
    );
  }
  if (auth?.profile?.user_type === USER_TYPES.ADMIN) {
    return true;
  }
  return false;
}

function resolveActorUsername(auth) {
  return (
    auth?.profile?.username?.trim() ||
    auth?.profile?.email?.trim() ||
    auth?.user?.email?.trim() ||
    'system'
  );
}

function formatFullName(user) {
  const parts = [user?.firstName, user?.lastName]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean);
  return parts.join(' ');
}

function getUserTypeBadgeClasses(userType) {
  if (userType === USER_TYPES.SUPERADMIN) {
    return 'border-amber-200 bg-amber-50 text-amber-800';
  }
  if (userType === USER_TYPES.ADMIN) {
    return 'border-indigo-200 bg-indigo-50 text-indigo-700';
  }
  return 'border-slate-200 bg-slate-100 text-slate-700';
}

function getStatusBadgeClasses(recordStatus) {
  if (recordStatus === RECORD_STATUS.ACTIVE) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }
  return 'border-rose-200 bg-rose-50 text-rose-700';
}

/**
 * Admin user and rights management page displaying all CMS users,
 * search filtering, activation toggles, RBAC rights management, and the
 * centralized append-only AuditLogViewer.
 */
export default function AdminPage() {
  const auth = useSafeAuth();
  const rightsContext = useSafeRights();
  const rightsLoading = Boolean(rightsContext?.loading);
  const isSuperAdminActor = resolveIsSuperAdmin(auth, rightsContext);
  const actorUserType = isSuperAdminActor
    ? USER_TYPES.SUPERADMIN
    : auth?.profile?.user_type || null;
  const canManageUsers = resolveHasAdminRight(auth, rightsContext);
  const actorUsername = resolveActorUsername(auth);

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [updatingUserId, setUpdatingUserId] = useState(null);
  const [selectedUser, setSelectedUser] = useState(null);
  const [toastMessage, setToastMessage] = useState('');
  const [actionError, setActionError] = useState('');

  const requestIdRef = useRef(0);

  useEffect(() => {
    if (
      selectedUser &&
      (!canManageUsers ||
        (selectedUser.user_type === USER_TYPES.SUPERADMIN &&
          !isSuperAdminActor))
    ) {
      setSelectedUser(null);
    }
  }, [canManageUsers, isSuperAdminActor, selectedUser]);

  useEffect(() => {
    if (rightsLoading) {
      setLoading(true);
      return undefined;
    }

    if (!canManageUsers) {
      requestIdRef.current += 1;
      setUsers([]);
      setError('');
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    const requestId = ++requestIdRef.current;

    setLoading(true);
    setError('');

    Promise.resolve(getUsers())
      .then((result) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        if (result?.error) {
          setUsers([]);
          setError(result.error.message || 'Unable to load users.');
          setLoading(false);
          return;
        }

        const rows = Array.isArray(result?.data) ? result.data : [];
        setUsers(rows);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        setUsers([]);
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load users.'
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [canManageUsers, reloadToken, rightsLoading]);

  const trimmedSearch = searchInput.trim().toLowerCase();

  const filteredUsers = useMemo(() => {
    if (!trimmedSearch) {
      return users;
    }

    return users.filter((rowUser) => {
      const username = String(rowUser?.username || '').toLowerCase();
      const firstName = String(rowUser?.firstName || '').toLowerCase();
      const lastName = String(rowUser?.lastName || '').toLowerCase();
      const fullName = formatFullName(rowUser).toLowerCase();
      const email = String(rowUser?.email || '').toLowerCase();

      return (
        username.includes(trimmedSearch) ||
        firstName.includes(trimmedSearch) ||
        lastName.includes(trimmedSearch) ||
        fullName.includes(trimmedSearch) ||
        email.includes(trimmedSearch)
      );
    });
  }, [users, trimmedSearch]);

  const handleClearSearch = useCallback(() => {
    setSearchInput('');
  }, []);

  const handleRetry = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  const handleDismissToast = useCallback(() => {
    setToastMessage('');
  }, []);

  const handleDismissActionError = useCallback(() => {
    setActionError('');
  }, []);

  const handleOpenRightsModal = useCallback(
    (targetUser) => {
      if (!canManageUsers) {
        setActionError(ADMIN_RIGHT_REQUIRED_ERROR);
        return;
      }
      if (!targetUser) {
        return;
      }
      if (targetUser.user_type === USER_TYPES.SUPERADMIN) {
        setActionError(SUPERADMIN_MODIFICATION_ERROR);
        return;
      }
      setSelectedUser(targetUser);
    },
    [canManageUsers]
  );

  const handleCloseRightsModal = useCallback(() => {
    setSelectedUser(null);
  }, []);

  const handleToggleUserStatus = useCallback(
    async (targetUser) => {
      if (!canManageUsers) {
        setActionError(ADMIN_RIGHT_REQUIRED_ERROR);
        return;
      }
      if (!targetUser?.userId || updatingUserId) {
        return;
      }
      if (targetUser.user_type === USER_TYPES.SUPERADMIN) {
        setActionError(SUPERADMIN_MODIFICATION_ERROR);
        return;
      }

      const targetUserId = targetUser.userId;
      const isCurrentlyActive =
        targetUser.record_status === RECORD_STATUS.ACTIVE;
      const displayLabel =
        targetUser.username || targetUser.email || targetUserId;

      setUpdatingUserId(targetUserId);
      setActionError('');
      setToastMessage('');

      try {
        const result = isCurrentlyActive
          ? await deactivateUser(targetUserId, actorUsername)
          : await activateUser(targetUserId, actorUsername);

        if (result?.error) {
          setActionError(
            result.error.message ||
              `Unable to ${isCurrentlyActive ? 'deactivate' : 'activate'} ${displayLabel}.`
          );
          return;
        }

        const fallbackStatus = isCurrentlyActive
          ? RECORD_STATUS.INACTIVE
          : RECORD_STATUS.ACTIVE;
        const updatedUser = result?.data ?? {
          ...targetUser,
          record_status: fallbackStatus,
        };

        setUsers((prev) =>
          prev.map((item) =>
            item.userId === targetUserId ? { ...item, ...updatedUser } : item
          )
        );
        setToastMessage(
          `User ${displayLabel} has been ${isCurrentlyActive ? 'deactivated' : 'activated'}.`
        );
      } catch (err) {
        setActionError(
          err instanceof Error && err.message
            ? err.message
            : `Unable to ${isCurrentlyActive ? 'deactivate' : 'activate'} ${displayLabel}.`
        );
      } finally {
        setUpdatingUserId(null);
      }
    },
    [actorUsername, canManageUsers, updatingUserId]
  );

  if (!rightsLoading && !canManageUsers) {
    return (
      <section
        role="alert"
        aria-labelledby="admin-access-denied-heading"
        className="mx-auto max-w-lg rounded-xl border border-red-200 bg-white p-6 shadow-sm"
      >
        <p className="text-xs font-semibold uppercase tracking-wider text-red-600">
          403 Forbidden
        </p>
        <h2
          id="admin-access-denied-heading"
          className="mt-1 text-lg font-semibold text-slate-900"
        >
          Access Denied
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          {ADMIN_RIGHT_REQUIRED_ERROR}
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900">
              Admin
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Manage HOPE, Inc. user accounts, activation status, module rights,
              and review the centralized audit log.
            </p>
          </div>

          {!loading && !error && (
            <span className="inline-flex w-fit items-center rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              {users.length} Users
            </span>
          )}
        </div>

        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          >
            <span>{toastMessage}</span>
            <button
              type="button"
              onClick={handleDismissToast}
              className="inline-flex items-center rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={handleDismissActionError}
              className="inline-flex items-center rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <form
            onSubmit={(event) => event.preventDefault()}
            className="flex flex-col gap-2 sm:flex-row sm:items-center"
          >
            <div className="flex-1">
              <input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                aria-label="Search users"
                placeholder="Search by username, name, or email..."
                className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 shadow-xs transition focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              />
            </div>

            {searchInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Clear
              </button>
            )}
          </form>
        </div>

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={handleRetry}
              className="inline-flex items-center rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
            >
              Retry
            </button>
          </div>
        )}

        {(loading || !error || filteredUsers.length > 0) && (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            {loading ? (
              <div className="flex min-h-[14rem] items-center justify-center p-8">
                <LoadingSpinner label="Loading users..." />
              </div>
            ) : !error && filteredUsers.length === 0 ? (
              <div className="flex min-h-[14rem] flex-col items-center justify-center p-8 text-center">
                <p className="text-base font-semibold text-slate-900">
                  No users found
                </p>
                <p className="mt-1 max-w-md text-sm text-slate-600">
                  {trimmedSearch
                    ? 'No user accounts match your current search criteria.'
                    : 'There are currently no user accounts to display.'}
                </p>
                {trimmedSearch && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className="mt-4 inline-flex items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                  >
                    Clear search
                  </button>
                )}
              </div>
            ) : filteredUsers.length > 0 ? (
              <>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th scope="col" className="px-4 py-3 whitespace-nowrap">
                          Username
                        </th>
                        <th scope="col" className="px-4 py-3 whitespace-nowrap">
                          Full Name
                        </th>
                        <th scope="col" className="px-4 py-3 whitespace-nowrap">
                          Role
                        </th>
                        <th scope="col" className="px-4 py-3 whitespace-nowrap">
                          Status
                        </th>
                        <th scope="col" className="px-4 py-3 whitespace-nowrap">
                          Audit Stamp
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-3 text-right whitespace-nowrap"
                        >
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {filteredUsers.map((rowUser) => {
                        const fullName = formatFullName(rowUser);
                        const isActive =
                          rowUser.record_status === RECORD_STATUS.ACTIVE;
                        const isTargetSuperAdmin =
                          rowUser.user_type === USER_TYPES.SUPERADMIN;
                        const isUpdating = updatingUserId === rowUser.userId;

                        return (
                          <tr
                            key={rowUser.userId}
                            className="transition hover:bg-slate-50/80"
                          >
                            <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                              {rowUser.username || '—'}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <div className="font-medium text-slate-900">
                                {fullName || '—'}
                              </div>
                              {rowUser.email && (
                                <div className="text-xs text-slate-500">
                                  {rowUser.email}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getUserTypeBadgeClasses(rowUser.user_type)}`}
                              >
                                {rowUser.user_type || USER_TYPES.USER}
                              </span>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span
                                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getStatusBadgeClasses(rowUser.record_status)}`}
                              >
                                {rowUser.record_status ||
                                  RECORD_STATUS.INACTIVE}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                              {rowUser.stamp || '—'}
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              {isTargetSuperAdmin ? (
                                <div className="inline-flex items-center justify-end gap-2">
                                  <span
                                    title={SUPERADMIN_MODIFICATION_ERROR}
                                    aria-label={`Protected — ${SUPERADMIN_MODIFICATION_ERROR}`}
                                    className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900"
                                  >
                                    Protected
                                  </span>
                                  <button
                                    type="button"
                                    disabled
                                    aria-disabled="true"
                                    title={SUPERADMIN_MODIFICATION_ERROR}
                                    className="inline-flex items-center rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 opacity-50 disabled:cursor-not-allowed"
                                  >
                                    Manage Rights
                                  </button>
                                  <button
                                    type="button"
                                    disabled
                                    aria-disabled="true"
                                    title={SUPERADMIN_MODIFICATION_ERROR}
                                    className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-medium opacity-50 disabled:cursor-not-allowed ${
                                      isActive
                                        ? 'border-rose-200 bg-rose-50 text-rose-700'
                                        : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    }`}
                                  >
                                    {isActive ? 'Deactivate' : 'Activate'}
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleOpenRightsModal(rowUser)
                                    }
                                    disabled={
                                      !canManageUsers || Boolean(updatingUserId)
                                    }
                                    className="inline-flex items-center rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    Manage Rights
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleUserStatus(rowUser)
                                    }
                                    disabled={
                                      !canManageUsers || Boolean(updatingUserId)
                                    }
                                    className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                                      isActive
                                        ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                        : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                    }`}
                                  >
                                    {isUpdating
                                      ? isActive
                                        ? 'Deactivating...'
                                        : 'Activating...'
                                      : isActive
                                        ? 'Deactivate'
                                        : 'Activate'}
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-col gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
                  <p>
                    Showing{' '}
                    <span className="font-medium text-slate-900">
                      {filteredUsers.length}
                    </span>{' '}
                    of{' '}
                    <span className="font-medium text-slate-900">
                      {users.length}
                    </span>{' '}
                    users
                  </p>
                </div>
              </>
            ) : null}
          </div>
        )}
      </div>

      <div className="space-y-3 border-t border-slate-200 pt-6">
        <div>
          <h3 className="text-lg font-semibold tracking-tight text-slate-900">
            Audit Log
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            Centralized append-only audit trail across all HopeDB tables.
          </p>
        </div>

        <AuditLogViewer />
      </div>

      <UserRightsModal
        isOpen={
          canManageUsers &&
          Boolean(selectedUser) &&
          !(
            selectedUser?.user_type === USER_TYPES.SUPERADMIN &&
            !isSuperAdminActor
          )
        }
        user={selectedUser}
        actorUserType={actorUserType}
        onClose={handleCloseRightsModal}
      />
    </section>
  );
}
