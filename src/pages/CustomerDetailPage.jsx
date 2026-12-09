import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  RIGHTS,
  ROUTES,
  TABLES,
  USER_TYPES,
} from '../constants/cmsContract';
import { useAuth } from '../context/AuthContext';
import { useRights } from '../context/UserRightsContext';
import RightGate from '../components/RightGate';
import SalesHistoryPanel from '../components/SalesHistoryPanel';
import CustomerFormModal, {
  CustomerActionConfirmModal,
} from '../components/customers/CustomerFormModal';
import {
  getCustomerById,
  restoreCustomer,
  softDeleteCustomer,
} from '../services/customerService';
import { getRecordAuditHistory } from '../services/auditLogService';

const DEFAULT_USER_RIGHTS = new Set([
  RIGHTS.CUST_VIEW,
  RIGHTS.SALES_VIEW,
  RIGHTS.SD_VIEW,
  RIGHTS.PROD_VIEW,
  RIGHTS.PRICE_VIEW,
]);

const DEFAULT_ADMIN_RIGHTS = new Set([
  ...DEFAULT_USER_RIGHTS,
  RIGHTS.CUST_ADD,
  RIGHTS.CUST_EDIT,
  RIGHTS.CUST_DEL,
  RIGHTS.ADM_USER,
]);

function useSafeAuth() {
  try {
    return useAuth();
  } catch (err) {
    if (err instanceof Error && /AuthProvider/i.test(err.message)) {
      return {
        hasRight: undefined,
        isSuperAdmin: false,
        profile: null,
        rights: null,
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

function resolveHasRight(auth, rightsContext, rightCode) {
  if (resolveIsSuperAdmin(auth, rightsContext)) {
    return true;
  }
  if (!rightCode) {
    return false;
  }
  if (rightsContext) {
    if (typeof rightsContext.hasRight === 'function') {
      return Boolean(rightsContext.hasRight(rightCode));
    }
    if (rightsContext.rights && typeof rightsContext.rights === 'object') {
      return Number(rightsContext.rights[rightCode]) === 1;
    }
    return false;
  }
  if (typeof auth?.hasRight === 'function') {
    return Boolean(auth.hasRight(rightCode));
  }
  if (auth?.rights && typeof auth.rights === 'object') {
    return (
      Number(auth.rights[rightCode]) === 1 || auth.rights[rightCode] === true
    );
  }
  if (auth?.profile?.user_type === USER_TYPES.ADMIN) {
    return DEFAULT_ADMIN_RIGHTS.has(rightCode);
  }
  if (auth?.profile?.user_type === USER_TYPES.USER) {
    return DEFAULT_USER_RIGHTS.has(rightCode);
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

function getStatusBadgeClasses(isDeleted) {
  if (isDeleted) {
    return 'border-rose-200 bg-rose-50 text-rose-700';
  }
  return 'border-emerald-200 bg-emerald-50 text-emerald-700';
}

function getActionBadgeClasses(action) {
  switch (action) {
    case 'ADD':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case 'EDIT':
      return 'border-sky-200 bg-sky-50 text-sky-700';
    case 'DELETE':
      return 'border-rose-200 bg-rose-50 text-rose-700';
    case 'RESTORE':
      return 'border-amber-200 bg-amber-50 text-amber-800';
    default:
      return 'border-slate-200 bg-slate-100 text-slate-700';
  }
}

function formatAuditDiff(entry) {
  const oldVals = entry?.old_values || {};
  const newVals = entry?.new_values || {};
  const keys = Array.from(
    new Set([...Object.keys(oldVals), ...Object.keys(newVals)])
  ).filter((key) => key !== 'stamp');

  const changed = keys.filter(
    (key) => JSON.stringify(oldVals[key]) !== JSON.stringify(newVals[key])
  );

  if (entry?.action === 'ADD') {
    return 'Created record';
  }
  if (changed.length === 0) {
    return '—';
  }
  return changed
    .map((key) => `${key}: ${String(oldVals[key] ?? '∅')} → ${String(newVals[key] ?? '∅')}`)
    .join(', ');
}

function LoadingSpinner() {
  return (
    <svg
      className="h-6 w-6 animate-spin text-slate-900"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4Z"
      />
    </svg>
  );
}

/**
 * Customer Detail page reading :custno / :id from the URL, fetching via
 * getCustomerById(), displaying full customer metadata, audit stamp, and
 * audit_log history, and gating Edit / Delete / Restore actions by RBAC rights.
 */
export default function CustomerDetailPage({
  onEditCustomer,
  onDeleteCustomer,
  onRestoreCustomer,
} = {}) {
  const params = useParams();
  const rawCustomerId = params.custno ?? params.id ?? '';
  const customerId =
    typeof rawCustomerId === 'string' ? rawCustomerId.trim() : '';

  const auth = useSafeAuth();
  const rightsContext = useSafeRights();
  const [searchParams] = useSearchParams();
  const rightsLoading = Boolean(
    rightsContext ? rightsContext.loading || auth?.loading : auth?.loading
  );
  const isSuperAdmin = resolveIsSuperAdmin(auth, rightsContext);
  const userType = auth?.profile?.user_type;
  const isAdminOrSuperAdmin =
    isSuperAdmin ||
    userType === USER_TYPES.ADMIN ||
    userType === USER_TYPES.SUPERADMIN;
  const canEdit =
    !rightsLoading && resolveHasRight(auth, rightsContext, RIGHTS.CUST_EDIT);
  const canDelete =
    !rightsLoading && resolveHasRight(auth, rightsContext, RIGHTS.CUST_DEL);
  const canRestore =
    !rightsLoading &&
    (isSuperAdmin || resolveHasRight(auth, rightsContext, RIGHTS.ADM_USER));
  const canViewAudit =
    isSuperAdmin ||
    userType === USER_TYPES.ADMIN ||
    resolveHasRight(auth, rightsContext, RIGHTS.ADM_USER);
  const actorUsername = resolveActorUsername(auth);

  const [customer, setCustomer] = useState(null);
  const [loading, setLoading] = useState(Boolean(customerId));
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    action: null,
  });
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [auditEntries, setAuditEntries] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditNote, setAuditNote] = useState('');

  const requestIdRef = useRef(0);
  const handledUrlActionRef = useRef('');

  useEffect(() => {
    if (!customerId) {
      setCustomer(null);
      setError('');
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    const requestId = ++requestIdRef.current;

    setLoading(true);
    setError('');

    Promise.resolve(getCustomerById(customerId))
      .then((result) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        if (result?.error) {
          setCustomer(null);
          setError(
            result.error.message || 'Unable to load customer record.'
          );
          setLoading(false);
          return;
        }

        setCustomer(result?.data ?? null);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        setCustomer(null);
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load customer record.'
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [customerId, reloadToken]);

  useEffect(() => {
    if (!customerId || !canViewAudit || !customer) {
      setAuditEntries([]);
      setAuditNote('');
      setAuditLoading(false);
      return undefined;
    }

    let cancelled = false;
    setAuditLoading(true);
    setAuditNote('');

    Promise.resolve(getRecordAuditHistory(TABLES.CUSTOMER, customerId))
      .then((result) => {
        if (cancelled) {
          return;
        }
        if (result?.error) {
          setAuditEntries([]);
          setAuditNote('Audit history is unavailable.');
          setAuditLoading(false);
          return;
        }
        setAuditEntries(Array.isArray(result?.data) ? result.data : []);
        setAuditNote('');
        setAuditLoading(false);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setAuditEntries([]);
        setAuditNote('Audit history is unavailable.');
        setAuditLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [customerId, canViewAudit, customer, reloadToken]);

  useEffect(() => {
    if (editModalOpen && !canEdit) {
      setEditModalOpen(false);
    }
    if (confirmModal.isOpen) {
      if (confirmModal.action === 'DELETE' && !canDelete) {
        setConfirmError('');
        setConfirmModal({ isOpen: false, action: null });
      } else if (confirmModal.action === 'RESTORE' && !canRestore) {
        setConfirmError('');
        setConfirmModal({ isOpen: false, action: null });
      }
    }
  }, [
    canEdit,
    canDelete,
    canRestore,
    editModalOpen,
    confirmModal.isOpen,
    confirmModal.action,
  ]);

  const handleRetry = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  const handleEditClick = useCallback(() => {
    if (!customer) {
      return;
    }
    if (typeof onEditCustomer === 'function') {
      onEditCustomer(customer);
      return;
    }
    if (!canEdit) {
      return;
    }
    setEditModalOpen(true);
  }, [canEdit, customer, onEditCustomer]);

  const handleDeleteClick = useCallback(() => {
    if (!customer) {
      return;
    }
    if (typeof onDeleteCustomer === 'function') {
      onDeleteCustomer(customer);
      return;
    }
    if (!canDelete) {
      return;
    }
    setConfirmError('');
    setConfirmModal({ isOpen: true, action: 'DELETE' });
  }, [canDelete, customer, onDeleteCustomer]);

  const handleRestoreClick = useCallback(() => {
    if (!customer) {
      return;
    }
    if (typeof onRestoreCustomer === 'function') {
      onRestoreCustomer(customer);
      return;
    }
    if (!canRestore) {
      return;
    }
    setConfirmError('');
    setConfirmModal({ isOpen: true, action: 'RESTORE' });
  }, [canRestore, customer, onRestoreCustomer]);

  const handleEditClose = useCallback(() => {
    setEditModalOpen(false);
  }, []);

  const handleEditSuccess = useCallback((updatedCustomer) => {
    setEditModalOpen(false);
    if (updatedCustomer) {
      setCustomer(updatedCustomer);
    }
    setReloadToken((prev) => prev + 1);
  }, []);

  const handleConfirmCancel = useCallback(() => {
    if (confirmLoading) {
      return;
    }
    setConfirmError('');
    setConfirmModal({ isOpen: false, action: null });
  }, [confirmLoading]);

  const handleConfirmAction = useCallback(async () => {
    if (!customer || !confirmModal.action || confirmLoading) {
      return;
    }

    setConfirmLoading(true);
    setConfirmError('');

    try {
      const result =
        confirmModal.action === 'DELETE'
          ? await softDeleteCustomer(customer.custno, actorUsername)
          : await restoreCustomer(customer.custno, actorUsername);

      if (result?.error) {
        setConfirmError(
          result.error.message ||
            (confirmModal.action === 'DELETE'
              ? 'Unable to delete customer.'
              : 'Unable to restore customer.')
        );
        setConfirmLoading(false);
        return;
      }

      setConfirmLoading(false);
      setConfirmModal({ isOpen: false, action: null });
      if (result?.data) {
        setCustomer(result.data);
      }
      setReloadToken((prev) => prev + 1);
    } catch (err) {
      setConfirmError(
        err instanceof Error && err.message
          ? err.message
          : confirmModal.action === 'DELETE'
            ? 'Unable to delete customer.'
            : 'Unable to restore customer.'
      );
      setConfirmLoading(false);
    }
  }, [customer, confirmModal.action, confirmLoading, actorUsername]);

  const visibleCustomer =
    customer && (!customer.is_deleted || isAdminOrSuperAdmin)
      ? customer
      : null;
  const payterm = visibleCustomer?.payterm ?? '';
  const isDeleted = Boolean(visibleCustomer?.is_deleted);
  const statusLabel = isDeleted ? 'Deleted' : 'Active';
  const displayName =
    visibleCustomer?.custname || visibleCustomer?.custno || customerId;

  const urlAction = (
    searchParams.get('action') ||
    searchParams.get('modal') ||
    ''
  )
    .trim()
    .toLowerCase();

  useEffect(() => {
    if (!urlAction) {
      handledUrlActionRef.current = '';
      return;
    }
    if (loading || rightsLoading || !visibleCustomer) {
      return;
    }

    const actionKey = `${customerId}|${urlAction}`;
    if (handledUrlActionRef.current === actionKey) {
      return;
    }
    handledUrlActionRef.current = actionKey;

    if (urlAction === 'edit') {
      if (canEdit) {
        setEditModalOpen(true);
      }
      return;
    }

    if (urlAction === 'delete') {
      if (canDelete && !isDeleted) {
        setConfirmError('');
        setConfirmModal({ isOpen: true, action: 'DELETE' });
      }
    }
  }, [
    urlAction,
    customerId,
    loading,
    rightsLoading,
    visibleCustomer,
    canEdit,
    canDelete,
    isDeleted,
  ]);

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1.5">
          <Link
            to={ROUTES.CUSTOMERS}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900"
          >
            <span aria-hidden="true">&larr;</span>
            Back to Customers
          </Link>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Customer Detail
          </h2>
          <p className="text-sm text-slate-600">
            Customer Number:{' '}
            <span className="font-mono font-medium text-slate-900">
              {customerId || '—'}
            </span>
          </p>
        </div>

        {!loading && !error && visibleCustomer && (
          <div className="flex flex-wrap items-center gap-2">
            <RightGate rightCode={RIGHTS.CUST_EDIT} fallback={false}>
              <button
                type="button"
                onClick={handleEditClick}
                aria-label={`Edit ${displayName}`}
                className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 hover:text-slate-900"
              >
                Edit
              </button>
            </RightGate>

            {!isDeleted && (
              <RightGate rightCode={RIGHTS.CUST_DEL} fallback={false}>
                <button
                  type="button"
                  onClick={handleDeleteClick}
                  aria-label={`Delete ${displayName}`}
                  className="inline-flex items-center rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-semibold text-red-700 shadow-xs transition hover:bg-red-100"
                >
                  Delete
                </button>
              </RightGate>
            )}

            {isDeleted && (
              <RightGate rightCode={RIGHTS.ADM_USER} fallback={false}>
                <button
                  type="button"
                  onClick={handleRestoreClick}
                  aria-label={`Restore ${displayName}`}
                  className="inline-flex items-center rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-700 shadow-xs transition hover:bg-emerald-100"
                >
                  Restore
                </button>
              </RightGate>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <div
          role="status"
          aria-live="polite"
          className="flex min-h-[14rem] items-center justify-center rounded-xl border border-slate-200 bg-white p-8 shadow-sm"
        >
          <div className="flex flex-col items-center gap-3 text-center">
            <LoadingSpinner />
            <p className="text-sm font-medium text-slate-700">
              Loading customer details...
            </p>
          </div>
        </div>
      ) : error ? (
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
      ) : !visibleCustomer ? (
        <div className="flex min-h-[14rem] flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            404 Not Found
          </p>
          <h3 className="mt-1 text-lg font-semibold text-slate-900">
            Customer not found
          </h3>
          <p className="mt-1 max-w-md text-sm text-slate-600">
            {customerId
              ? `No customer record was found for customer number ${customerId}.`
              : 'No customer number was provided.'}
          </p>
          <Link
            to={ROUTES.CUSTOMERS}
            className="mt-4 inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800"
          >
            Back to Customers
          </Link>
        </div>
      ) : (
        <>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {customer.custname || '—'}
                </h3>
                <p className="mt-0.5 font-mono text-xs text-slate-500">
                  {customer.custno}
                </p>
              </div>

              {isAdminOrSuperAdmin && (
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${getStatusBadgeClasses(
                    isDeleted
                  )}`}
                >
                  {statusLabel}
                </span>
              )}
            </div>

            <dl className="grid grid-cols-1 divide-y divide-slate-200 sm:grid-cols-2 sm:divide-y-0">
              <div className="border-b border-slate-200 px-6 py-4 sm:border-r">
                <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Customer No
                </dt>
                <dd className="mt-1 font-mono text-sm font-semibold text-slate-900">
                  {customer.custno}
                </dd>
              </div>

              <div className="border-b border-slate-200 px-6 py-4">
                <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Customer Name
                </dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  {customer.custname || '—'}
                </dd>
              </div>

              <div className="border-b border-slate-200 px-6 py-4 sm:border-r">
                <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Address
                </dt>
                <dd className="mt-1 text-sm text-slate-700">
                  {customer.address || '—'}
                </dd>
              </div>

              <div className="border-b border-slate-200 px-6 py-4">
                <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Payment Term
                </dt>
                <dd className="mt-1 text-sm text-slate-900">
                  {payterm ? (
                    <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                      {payterm}
                    </span>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </dd>
              </div>

              {isAdminOrSuperAdmin && (
                <div className="px-6 py-4 sm:border-r sm:border-slate-200">
                  <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Status
                  </dt>
                  <dd className="mt-1">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${getStatusBadgeClasses(
                        isDeleted
                      )}`}
                    >
                      {statusLabel}
                    </span>
                  </dd>
                </div>
              )}

              {isAdminOrSuperAdmin && (
                <div className="px-6 py-4">
                  <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Audit Stamp
                  </dt>
                  <dd className="mt-1 font-mono text-xs text-slate-600">
                    {customer.stamp || '—'}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          <RightGate rightCode={RIGHTS.SALES_VIEW} fallback={false}>
            <SalesHistoryPanel custno={visibleCustomer.custno} />
          </RightGate>

          {canViewAudit && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-200 bg-slate-50 px-6 py-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Audit Log History
                </h3>
              </div>

              {auditLoading ? (
                <div className="p-6 text-sm text-slate-500">
                  Loading audit history...
                </div>
              ) : auditNote ? (
                <div className="p-6 text-sm text-slate-500">{auditNote}</div>
              ) : auditEntries.length === 0 ? (
                <div className="p-6 text-sm text-slate-500">
                  No audit log entries recorded for this customer yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th scope="col" className="px-4 py-2.5 whitespace-nowrap">
                          Action
                        </th>
                        <th scope="col" className="px-4 py-2.5 whitespace-nowrap">
                          Action By
                        </th>
                        <th scope="col" className="px-4 py-2.5 whitespace-nowrap">
                          Timestamp
                        </th>
                        <th scope="col" className="px-4 py-2.5">
                          Changes
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {auditEntries.map((entry) => (
                        <tr key={entry.audit_id}>
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${getActionBadgeClasses(
                                entry.action
                              )}`}
                            >
                              {entry.action}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                            {entry.action_by}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">
                            {entry.action_at
                              ? new Date(entry.action_at).toLocaleString()
                              : '—'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {formatAuditDiff(entry)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}

      <CustomerFormModal
        isOpen={editModalOpen && canEdit && Boolean(visibleCustomer)}
        mode="edit"
        customer={visibleCustomer}
        actorUsername={actorUsername}
        onClose={handleEditClose}
        onSuccess={handleEditSuccess}
      />

      <CustomerActionConfirmModal
        isOpen={
          confirmModal.isOpen &&
          Boolean(visibleCustomer) &&
          (confirmModal.action === 'DELETE'
            ? canDelete && !isDeleted
            : confirmModal.action === 'RESTORE'
              ? canRestore && isDeleted
              : false)
        }
        action={confirmModal.action}
        customer={visibleCustomer}
        loading={confirmLoading}
        error={confirmError}
        onCancel={handleConfirmCancel}
        onConfirm={handleConfirmAction}
      />
    </section>
  );
}
