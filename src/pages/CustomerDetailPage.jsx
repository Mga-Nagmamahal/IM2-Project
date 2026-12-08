import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  RECORD_STATUS,
  RIGHTS,
  ROUTES,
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
        loading: false,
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
    return Boolean(auth.rights[rightCode]);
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

function getCustomerPayterm(customer) {
  return customer?.payterm ?? customer?.payterms ?? '';
}

function getStatusBadgeClasses(status) {
  if (status === RECORD_STATUS.INACTIVE) {
    return 'border-rose-200 bg-rose-50 text-rose-700';
  }
  return 'border-emerald-200 bg-emerald-50 text-emerald-700';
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
 * getCustomerById(), displaying full customer metadata and audit stamp,
 * and gating Edit / Delete / Restore actions by RBAC rights.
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
    userType === USER_TYPES.ADMIN || userType === USER_TYPES.SUPERADMIN;

  const canEdit =
    !rightsLoading && resolveHasRight(auth, rightsContext, RIGHTS.CUST_EDIT);
  const canDelete =
    !rightsLoading && resolveHasRight(auth, rightsContext, RIGHTS.CUST_DEL);
  const canRestore =
    !rightsLoading &&
    isAdminOrSuperAdmin &&
    (isSuperAdmin || resolveHasRight(auth, rightsContext, RIGHTS.ADM_USER));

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

  const requestIdRef = useRef(0);
  const handledUrlActionRef = useRef('');

  const visibleCustomer =
    customer &&
    (isAdminOrSuperAdmin || customer.record_status !== RECORD_STATUS.INACTIVE)
      ? customer
      : null;
  const payterm = getCustomerPayterm(visibleCustomer);
  const status = visibleCustomer?.record_status || RECORD_STATUS.ACTIVE;
  const isInactive =
    visibleCustomer?.record_status === RECORD_STATUS.INACTIVE;
  const displayName =
    visibleCustomer?.custname || visibleCustomer?.custno || customerId;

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
    if (editModalOpen && (!canEdit || !visibleCustomer)) {
      setEditModalOpen(false);
    }
    if (confirmModal.isOpen) {
      if (!visibleCustomer) {
        setConfirmError('');
        setConfirmModal({ isOpen: false, action: null });
      } else if (
        confirmModal.action === 'DELETE' &&
        (!canDelete || isInactive)
      ) {
        setConfirmError('');
        setConfirmModal({ isOpen: false, action: null });
      } else if (
        confirmModal.action === 'RESTORE' &&
        (!canRestore || !isInactive)
      ) {
        setConfirmError('');
        setConfirmModal({ isOpen: false, action: null });
      }
    }
  }, [
    editModalOpen,
    confirmModal.isOpen,
    confirmModal.action,
    visibleCustomer,
    canEdit,
    canDelete,
    canRestore,
    isInactive,
  ]);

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
      if (canDelete && !isInactive) {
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
    isInactive,
  ]);

  const handleRetry = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  const handleEditClick = useCallback(() => {
    if (!visibleCustomer || !canEdit) {
      return;
    }
    if (typeof onEditCustomer === 'function') {
      onEditCustomer(visibleCustomer);
      return;
    }
    setEditModalOpen(true);
  }, [visibleCustomer, canEdit, onEditCustomer]);

  const handleDeleteClick = useCallback(() => {
    if (!visibleCustomer || !canDelete || isInactive) {
      return;
    }
    if (typeof onDeleteCustomer === 'function') {
      onDeleteCustomer(visibleCustomer);
      return;
    }
    setConfirmError('');
    setConfirmModal({ isOpen: true, action: 'DELETE' });
  }, [visibleCustomer, canDelete, isInactive, onDeleteCustomer]);

  const handleRestoreClick = useCallback(() => {
    if (!visibleCustomer || !canRestore || !isInactive) {
      return;
    }
    if (typeof onRestoreCustomer === 'function') {
      onRestoreCustomer(visibleCustomer);
      return;
    }
    setConfirmError('');
    setConfirmModal({ isOpen: true, action: 'RESTORE' });
  }, [visibleCustomer, canRestore, isInactive, onRestoreCustomer]);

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
    if (!visibleCustomer || !confirmModal.action || confirmLoading) {
      return;
    }

    const isAllowed =
      confirmModal.action === 'DELETE'
        ? canDelete && !isInactive
        : canRestore && isInactive;
    if (!isAllowed) {
      setConfirmError('');
      setConfirmModal({ isOpen: false, action: null });
      return;
    }

    setConfirmLoading(true);
    setConfirmError('');

    try {
      const result =
        confirmModal.action === 'DELETE'
          ? await softDeleteCustomer(visibleCustomer.custno, actorUsername)
          : await restoreCustomer(visibleCustomer.custno, actorUsername);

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
  }, [
    visibleCustomer,
    confirmModal.action,
    confirmLoading,
    actorUsername,
    canDelete,
    canRestore,
    isInactive,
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
            {canEdit && (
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
            )}

            {!isInactive && canDelete && (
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

            {isAdminOrSuperAdmin && isInactive && canRestore && (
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
        <div className="space-y-4">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {visibleCustomer.custname || '—'}
                </h3>
                <p className="mt-0.5 font-mono text-xs text-slate-500">
                  {visibleCustomer.custno}
                </p>
              </div>

              {isAdminOrSuperAdmin && (
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${getStatusBadgeClasses(
                    status
                  )}`}
                >
                  {status}
                </span>
              )}
            </div>

            <dl className="grid grid-cols-1 divide-y divide-slate-200 sm:grid-cols-2 sm:divide-y-0">
              <div className="border-b border-slate-200 px-6 py-4 sm:border-r">
                <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Customer No
                </dt>
                <dd className="mt-1 font-mono text-sm font-semibold text-slate-900">
                  {visibleCustomer.custno}
                </dd>
              </div>

              <div className="border-b border-slate-200 px-6 py-4">
                <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Customer Name
                </dt>
                <dd className="mt-1 text-sm font-medium text-slate-900">
                  {visibleCustomer.custname || '—'}
                </dd>
              </div>

              <div
                className={`px-6 py-4 sm:border-r sm:border-slate-200 ${
                  isAdminOrSuperAdmin ? 'border-b border-slate-200' : ''
                }`}
              >
                <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Address
                </dt>
                <dd className="mt-1 text-sm text-slate-700">
                  {visibleCustomer.address || '—'}
                </dd>
              </div>

              <div
                className={`px-6 py-4 ${
                  isAdminOrSuperAdmin ? 'border-b border-slate-200' : ''
                }`}
              >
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
                        status
                      )}`}
                    >
                      {status}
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
                    {visibleCustomer.stamp || '—'}
                  </dd>
                </div>
              )}
            </dl>
          </div>

          <RightGate rightCode={RIGHTS.SALES_VIEW} fallback={false}>
            <SalesHistoryPanel custNo={visibleCustomer.custno} />
          </RightGate>
        </div>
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
            ? canDelete && !isInactive
            : confirmModal.action === 'RESTORE'
              ? canRestore && isInactive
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
