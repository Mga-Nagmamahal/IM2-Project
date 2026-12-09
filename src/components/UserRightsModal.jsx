import { useCallback, useEffect, useRef, useState } from 'react';
import { MODULES, RIGHTS, USER_TYPES } from '../constants/cmsContract';
import { useAuth } from '../context/AuthContext';
import LoadingSpinner from './LoadingSpinner';
import {
  getUserRights,
  updateUserRight,
  SUPERADMIN_MODIFICATION_ERROR,
} from '../services/adminService';

export const SUPERADMIN_PROTECTED_NOTICE =
  'SUPERADMIN accounts are protected and cannot be modified by ADMIN users.';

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

const MODULE_RIGHT_GROUPS = [
  {
    key: 'CUSTOMER',
    label: 'CUSTOMER',
    subtitle: 'Customer Module',
    moduleCode: MODULES.CUST,
    rights: [
      { rightCode: RIGHTS.CUST_VIEW, label: 'View Customers' },
      { rightCode: RIGHTS.CUST_ADD, label: 'Add Customer' },
      { rightCode: RIGHTS.CUST_EDIT, label: 'Edit Customer' },
      { rightCode: RIGHTS.CUST_DEL, label: 'Soft Delete Customer' },
    ],
  },
  {
    key: 'SALES',
    label: 'SALES',
    subtitle: 'Sales Module',
    moduleCode: MODULES.SALES,
    rights: [
      { rightCode: RIGHTS.SALES_VIEW, label: 'View Sales' },
      { rightCode: RIGHTS.SD_VIEW, label: 'View Sales Detail' },
    ],
  },
  {
    key: 'PRODUCT',
    label: 'PRODUCT',
    subtitle: 'Product Module',
    moduleCode: MODULES.PROD,
    rights: [
      { rightCode: RIGHTS.PROD_VIEW, label: 'View Products' },
      { rightCode: RIGHTS.PRICE_VIEW, label: 'View Price History' },
    ],
  },
  {
    key: 'ADMIN',
    label: 'ADMIN',
    subtitle: 'Admin Module',
    moduleCode: MODULES.ADM,
    rights: [{ rightCode: RIGHTS.ADM_USER, label: 'Manage Users & Rights' }],
  },
];

function buildInitialRightsMap(rows) {
  const map = Object.values(RIGHTS).reduce((acc, rightCode) => {
    acc[rightCode] = 0;
    return acc;
  }, {});

  if (!Array.isArray(rows)) {
    return map;
  }

  for (const row of rows) {
    if (
      row &&
      typeof row.rightCode === 'string' &&
      Object.prototype.hasOwnProperty.call(map, row.rightCode)
    ) {
      map[row.rightCode] = Number(row.hasRight) === 1 ? 1 : 0;
    }
  }

  return map;
}

function formatUserDisplayName(user) {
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

/**
 * Modal displaying a user's 9 RBAC rights grouped by module with 0/1 switches.
 */
export function UserRightsModal({
  isOpen = false,
  user = null,
  actorUserType,
  onClose,
  onRightUpdated,
}) {
  const auth = useSafeAuth();
  const targetUserId =
    typeof user?.userId === 'string' ? user.userId.trim() : '';

  const [rightsMap, setRightsMap] = useState(() => buildInitialRightsMap([]));
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [updateError, setUpdateError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [updatingRights, setUpdatingRights] = useState({});
  const [reloadToken, setReloadToken] = useState(0);

  const requestIdRef = useRef(0);

  const handleClose = useCallback(() => {
    onClose?.();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen || !targetUserId) {
      setRightsMap(buildInitialRightsMap([]));
      setLoading(false);
      setFetchError('');
      setUpdateError('');
      setStatusMessage('');
      setUpdatingRights({});
      return undefined;
    }

    let cancelled = false;
    const requestId = ++requestIdRef.current;

    setLoading(true);
    setFetchError('');
    setUpdateError('');
    setStatusMessage('');
    setUpdatingRights({});

    Promise.resolve(getUserRights(targetUserId))
      .then((result) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        if (result?.error) {
          setRightsMap(buildInitialRightsMap([]));
          setFetchError(result.error.message || 'Unable to load user rights.');
          setLoading(false);
          return;
        }

        setRightsMap(buildInitialRightsMap(result?.data));
        setFetchError('');
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        setRightsMap(buildInitialRightsMap([]));
        setFetchError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load user rights.'
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, targetUserId, reloadToken]);

  useEffect(() => {
    if (!isOpen || !targetUserId) {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        handleClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, targetUserId, handleClose]);

  const handleRetry = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  const resolvedActorUserType =
    typeof actorUserType === 'string' && actorUserType.trim()
      ? actorUserType.trim()
      : auth?.profile?.user_type || null;
  const isTargetSuperAdmin = user?.user_type === USER_TYPES.SUPERADMIN;
  const isActorSuperAdmin = resolvedActorUserType === USER_TYPES.SUPERADMIN;
  const isReadOnlySuperAdmin = isTargetSuperAdmin && !isActorSuperAdmin;

  const handleToggleRight = useCallback(
    async (moduleCode, rightCode, rightLabel) => {
      if (!targetUserId || updatingRights[rightCode]) {
        return;
      }

      if (isReadOnlySuperAdmin) {
        setUpdateError(SUPERADMIN_PROTECTED_NOTICE);
        return;
      }

      const previousValue = rightsMap[rightCode] === 1 ? 1 : 0;
      const nextValue = previousValue === 1 ? 0 : 1;

      setRightsMap((prev) => ({
        ...prev,
        [rightCode]: nextValue,
      }));
      setUpdatingRights((prev) => ({
        ...prev,
        [rightCode]: true,
      }));
      setUpdateError('');
      setStatusMessage('');

      try {
        const result = isTargetSuperAdmin
          ? await updateUserRight(
              targetUserId,
              moduleCode,
              rightCode,
              nextValue,
              resolvedActorUserType
            )
          : await updateUserRight(
              targetUserId,
              moduleCode,
              rightCode,
              nextValue
            );

        if (result?.error) {
          setRightsMap((prev) => ({
            ...prev,
            [rightCode]: previousValue,
          }));
          setUpdateError(
            result.error.message || `Unable to update ${rightCode}.`
          );
          return;
        }

        const confirmedValue =
          result?.data && typeof result.data.hasRight !== 'undefined'
            ? Number(result.data.hasRight) === 1
              ? 1
              : 0
            : nextValue;

        setRightsMap((prev) => ({
          ...prev,
          [rightCode]: confirmedValue,
        }));
        setStatusMessage(
          `${rightCode} (${rightLabel}) set to ${confirmedValue} (${confirmedValue === 1 ? 'Enabled' : 'Disabled'}).`
        );
        onRightUpdated?.(
          result?.data ?? {
            userId: targetUserId,
            moduleCode,
            rightCode,
            hasRight: confirmedValue,
          }
        );
      } catch (err) {
        setRightsMap((prev) => ({
          ...prev,
          [rightCode]: previousValue,
        }));
        setUpdateError(
          err instanceof Error && err.message
            ? err.message
            : `Unable to update ${rightCode}.`
        );
      } finally {
        setUpdatingRights((prev) => {
          const next = { ...prev };
          delete next[rightCode];
          return next;
        });
      }
    },
    [
      isReadOnlySuperAdmin,
      isTargetSuperAdmin,
      onRightUpdated,
      resolvedActorUserType,
      rightsMap,
      targetUserId,
      updatingRights,
    ]
  );

  if (!isOpen || !targetUserId) {
    return null;
  }

  const displayName = formatUserDisplayName(user);
  const username = user?.username || user?.email || targetUserId;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-rights-modal-title"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3
                id="user-rights-modal-title"
                className="text-lg font-semibold text-slate-900"
              >
                Manage User Rights
              </h3>
              {user?.user_type && (
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getUserTypeBadgeClasses(user.user_type)}`}
                >
                  {user.user_type}
                </span>
              )}
              {isReadOnlySuperAdmin && (
                <span
                  title={SUPERADMIN_MODIFICATION_ERROR}
                  className="inline-flex items-center rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900"
                >
                  Protected
                </span>
              )}
            </div>
            <p className="text-sm text-slate-600">
              <span className="font-mono font-semibold text-slate-800">
                {username}
              </span>
              {displayName ? ` — ${displayName}` : ''}
              {user?.email ? ` (${user.email})` : ''}
            </p>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {isReadOnlySuperAdmin && (
            <div
              role="alert"
              className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"
            >
              {SUPERADMIN_PROTECTED_NOTICE}
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
            >
              {statusMessage}
            </div>
          )}

          {updateError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {updateError}
            </div>
          )}

          {loading ? (
            <div className="flex min-h-[12rem] items-center justify-center rounded-lg border border-slate-200 bg-white p-6">
              <LoadingSpinner label="Loading user rights..." />
            </div>
          ) : fetchError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              <span>{fetchError}</span>
              <button
                type="button"
                onClick={handleRetry}
                className="inline-flex items-center rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
              >
                Retry
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {MODULE_RIGHT_GROUPS.map((group) => (
                <section
                  key={group.key}
                  aria-label={`${group.label} module rights`}
                  className="overflow-hidden rounded-lg border border-slate-200 bg-white"
                >
                  <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        {group.label}
                      </h4>
                      <p className="text-xs text-slate-500">{group.subtitle}</p>
                    </div>
                    <span className="font-mono text-[11px] font-medium text-slate-500">
                      {group.moduleCode}
                    </span>
                  </div>

                  <ul className="divide-y divide-slate-100">
                    {group.rights.map((item) => {
                      const hasRightValue =
                        rightsMap[item.rightCode] === 1 ? 1 : 0;
                      const isEnabled = hasRightValue === 1;
                      const isUpdating = Boolean(
                        updatingRights[item.rightCode]
                      );

                      return (
                        <li
                          key={item.rightCode}
                          className="flex items-center justify-between gap-3 px-4 py-3"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900">
                              {item.label}
                            </p>
                            <p className="font-mono text-xs text-slate-500">
                              {item.rightCode}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-2.5">
                            <span
                              className={`inline-flex h-6 w-6 items-center justify-center rounded-md border font-mono text-xs font-semibold ${
                                isEnabled
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : 'border-slate-200 bg-slate-100 text-slate-600'
                              }`}
                            >
                              {hasRightValue}
                            </span>

                            <button
                              type="button"
                              role="switch"
                              aria-checked={isEnabled}
                              aria-label={`Toggle ${item.rightCode} - ${item.label}`}
                              disabled={isReadOnlySuperAdmin || isUpdating}
                              aria-disabled={isReadOnlySuperAdmin || isUpdating}
                              aria-readonly={
                                isReadOnlySuperAdmin ? 'true' : undefined
                              }
                              title={
                                isReadOnlySuperAdmin
                                  ? SUPERADMIN_MODIFICATION_ERROR
                                  : `${item.rightCode}: ${isEnabled ? '1 (Enabled)' : '0 (Disabled)'}`
                              }
                              onClick={() =>
                                handleToggleRight(
                                  group.moduleCode,
                                  item.rightCode,
                                  item.label
                                )
                              }
                              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-slate-900/20 disabled:cursor-not-allowed disabled:opacity-50 ${
                                isEnabled ? 'bg-emerald-600' : 'bg-slate-300'
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs ring-0 transition duration-150 ease-in-out ${
                                  isEnabled ? 'translate-x-5' : 'translate-x-0'
                                }`}
                              />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-100 hover:text-slate-900"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export default UserRightsModal;
