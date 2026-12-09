import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  PAY_TERMS,
  RIGHTS,
  ROUTES,
  USER_TYPES,
} from '../constants/cmsContract';
import { useAuth } from '../context/AuthContext';
import { useRights } from '../context/UserRightsContext';
import RightGate from '../components/RightGate';
import CustomerFormModal, {
  CustomerActionConfirmModal,
} from '../components/customers/CustomerFormModal';
import {
  listCustomers,
  restoreCustomer,
  softDeleteCustomer,
} from '../services/customerService';

const DEFAULT_PAGE_SIZE = 20;
const DEFAULT_SEARCH_DEBOUNCE_MS = 200;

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

const STATUS_TABS = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'DELETED', label: 'Deleted' },
  { value: 'ALL', label: 'All' },
];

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
 * Customer Directory page powered by listCustomers() with search,
 * payment term & active/deleted filters, pagination, and RBAC-gated actions.
 */
export default function CustomerListPage({
  onAddCustomer,
  onEditCustomer,
  onDeleteCustomer,
  onRestoreCustomer,
  pageSize = DEFAULT_PAGE_SIZE,
  searchDebounceMs = DEFAULT_SEARCH_DEBOUNCE_MS,
} = {}) {
  const auth = useSafeAuth();
  const rightsContext = useSafeRights();
  const rightsLoading = Boolean(rightsContext?.loading);
  const isSuperAdmin = resolveIsSuperAdmin(auth, rightsContext);
  const userType = auth?.profile?.user_type;
  const canAdd =
    !rightsLoading && resolveHasRight(auth, rightsContext, RIGHTS.CUST_ADD);
  const canEdit =
    !rightsLoading && resolveHasRight(auth, rightsContext, RIGHTS.CUST_EDIT);
  const canDelete =
    !rightsLoading && resolveHasRight(auth, rightsContext, RIGHTS.CUST_DEL);
  const canRestore =
    !rightsLoading &&
    (isSuperAdmin || resolveHasRight(auth, rightsContext, RIGHTS.ADM_USER));
  const canViewDeleted =
    isSuperAdmin ||
    userType === USER_TYPES.ADMIN ||
    resolveHasRight(auth, rightsContext, RIGHTS.ADM_USER);

  const [customers, setCustomers] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ACTIVE');
  const [paytermFilter, setPaytermFilter] = useState('');
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);
  const [formModal, setFormModal] = useState({
    isOpen: false,
    mode: 'create',
    customer: null,
  });
  const [confirmModal, setConfirmModal] = useState({
    isOpen: false,
    action: null,
    customer: null,
  });
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [toast, setToast] = useState(null);

  const actorUsername = resolveActorUsername(auth);
  const [searchParams] = useSearchParams();
  const requestIdRef = useRef(0);
  const handledUrlActionRef = useRef('');
  const effectiveStatus = canViewDeleted ? statusFilter : 'ACTIVE';

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) {
      return undefined;
    }

    const timerId = setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, searchDebounceMs);

    return () => {
      clearTimeout(timerId);
    };
  }, [searchInput, debouncedSearch, searchDebounceMs]);

  useEffect(() => {
    let cancelled = false;
    const requestId = ++requestIdRef.current;

    setLoading(true);
    setError('');

    Promise.resolve(
      listCustomers({
        search: debouncedSearch,
        status: effectiveStatus,
        payterm: paytermFilter,
        page,
        pageSize,
        sortBy: 'custno',
        ascending: true,
      })
    )
      .then((result) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        if (result?.error) {
          setCustomers([]);
          setTotalCount(0);
          setError(
            result.error.message || 'Unable to load customer records.'
          );
          setLoading(false);
          return;
        }

        const rows = Array.isArray(result?.data) ? result.data : [];
        const resolvedCount =
          typeof result?.count === 'number' ? result.count : rows.length;

        setCustomers(rows);
        setTotalCount(resolvedCount);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        setCustomers([]);
        setTotalCount(0);
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load customer records.'
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, effectiveStatus, paytermFilter, page, pageSize, reloadToken]);

  const visibleCustomers = useMemo(() => {
    if (canViewDeleted) {
      return customers;
    }
    return customers.filter((customer) => !customer?.is_deleted);
  }, [customers, canViewDeleted]);

  const totalPages = useMemo(() => {
    if (totalCount <= 0) {
      return 1;
    }
    return Math.max(1, Math.ceil(totalCount / pageSize));
  }, [totalCount, pageSize]);

  const rangeStart = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(page * pageSize, totalCount);

  const hasActiveFilters = Boolean(
    debouncedSearch ||
      paytermFilter ||
      (canViewDeleted && effectiveStatus !== 'ACTIVE')
  );

  const handleSearchSubmit = useCallback(
    (event) => {
      event.preventDefault();
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    },
    [searchInput]
  );

  const handleClearSearch = useCallback(() => {
    setSearchInput('');
    setDebouncedSearch('');
    setPage(1);
  }, []);

  const handleClearFilters = useCallback(() => {
    setSearchInput('');
    setDebouncedSearch('');
    setPaytermFilter('');
    setStatusFilter('ACTIVE');
    setPage(1);
  }, []);

  const handleStatusChange = useCallback((nextStatus) => {
    setStatusFilter(nextStatus);
    setPage(1);
  }, []);

  const handlePaytermChange = useCallback((event) => {
    setPaytermFilter(event.target.value);
    setPage(1);
  }, []);

  const handleRetry = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (formModal.isOpen) {
      if (formModal.mode === 'create' && !canAdd) {
        setFormModal({ isOpen: false, mode: 'create', customer: null });
      } else if (formModal.mode === 'edit' && !canEdit) {
        setFormModal({ isOpen: false, mode: 'create', customer: null });
      }
    }
    if (confirmModal.isOpen) {
      if (confirmModal.action === 'DELETE' && !canDelete) {
        setConfirmError('');
        setConfirmModal({ isOpen: false, action: null, customer: null });
      } else if (confirmModal.action === 'RESTORE' && !canRestore) {
        setConfirmError('');
        setConfirmModal({ isOpen: false, action: null, customer: null });
      }
    }
  }, [
    canAdd,
    canEdit,
    canDelete,
    canRestore,
    formModal.isOpen,
    formModal.mode,
    confirmModal.isOpen,
    confirmModal.action,
  ]);

  const urlAction = (
    searchParams.get('action') ||
    searchParams.get('modal') ||
    ''
  )
    .trim()
    .toLowerCase();
  const urlCustno = (searchParams.get('custno') || '').trim();

  useEffect(() => {
    if (!urlAction) {
      handledUrlActionRef.current = '';
      return;
    }
    if (rightsLoading) {
      return;
    }

    const actionKey = `${urlAction}|${urlCustno}`;
    if (handledUrlActionRef.current === actionKey) {
      return;
    }

    if (urlAction === 'add' || urlAction === 'create') {
      handledUrlActionRef.current = actionKey;
      if (canAdd) {
        setFormModal({ isOpen: true, mode: 'create', customer: null });
      }
      return;
    }

    if (loading) {
      return;
    }

    const targetCustomer = urlCustno
      ? visibleCustomers.find((item) => item.custno === urlCustno)
      : visibleCustomers[0];

    handledUrlActionRef.current = actionKey;

    if (urlAction === 'edit') {
      if (canEdit && targetCustomer) {
        setFormModal({ isOpen: true, mode: 'edit', customer: targetCustomer });
      }
      return;
    }

    if (urlAction === 'delete') {
      if (canDelete && targetCustomer && !targetCustomer.is_deleted) {
        setConfirmError('');
        setConfirmModal({
          isOpen: true,
          action: 'DELETE',
          customer: targetCustomer,
        });
      }
    }
  }, [
    urlAction,
    urlCustno,
    rightsLoading,
    loading,
    visibleCustomers,
    canAdd,
    canEdit,
    canDelete,
  ]);

  const handleAddClick = useCallback(() => {
    setToast(null);
    if (typeof onAddCustomer === 'function') {
      onAddCustomer();
      return;
    }
    if (!canAdd) {
      return;
    }
    setFormModal({ isOpen: true, mode: 'create', customer: null });
  }, [canAdd, onAddCustomer]);

  const handleEditClick = useCallback(
    (customer) => {
      setToast(null);
      if (typeof onEditCustomer === 'function') {
        onEditCustomer(customer);
        return;
      }
      if (!canEdit) {
        return;
      }
      setFormModal({ isOpen: true, mode: 'edit', customer });
    },
    [canEdit, onEditCustomer]
  );

  const handleDeleteClick = useCallback(
    (customer) => {
      setToast(null);
      if (typeof onDeleteCustomer === 'function') {
        onDeleteCustomer(customer);
        return;
      }
      if (!canDelete) {
        return;
      }
      setConfirmError('');
      setConfirmModal({ isOpen: true, action: 'DELETE', customer });
    },
    [canDelete, onDeleteCustomer]
  );

  const handleRestoreClick = useCallback(
    (customer) => {
      setToast(null);
      if (typeof onRestoreCustomer === 'function') {
        onRestoreCustomer(customer);
        return;
      }
      if (!canRestore) {
        return;
      }
      setConfirmError('');
      setConfirmModal({ isOpen: true, action: 'RESTORE', customer });
    },
    [canRestore, onRestoreCustomer]
  );

  const handleFormClose = useCallback(() => {
    setFormModal({ isOpen: false, mode: 'create', customer: null });
  }, []);

  const handleFormSuccess = useCallback(() => {
    setFormModal({ isOpen: false, mode: 'create', customer: null });
    setReloadToken((prev) => prev + 1);
  }, []);

  const handleConfirmCancel = useCallback(() => {
    if (confirmLoading) {
      return;
    }
    if (confirmError && /active related record/i.test(confirmError)) {
      setToast({
        type: 'warning',
        message: confirmError,
      });
    }
    setConfirmError('');
    setConfirmModal({ isOpen: false, action: null, customer: null });
  }, [confirmLoading, confirmError]);

  const handleConfirmAction = useCallback(async () => {
    if (!confirmModal.customer || !confirmModal.action || confirmLoading) {
      return;
    }

    setConfirmLoading(true);
    setConfirmError('');

    try {
      const targetCustno = confirmModal.customer.custno;
      const isDelete = confirmModal.action === 'DELETE';
      const result = isDelete
        ? await softDeleteCustomer(targetCustno, actorUsername)
        : await restoreCustomer(targetCustno, actorUsername);

      if (result?.error) {
        setConfirmError(
          result.error.message ||
            (isDelete
              ? 'Unable to delete customer.'
              : 'Unable to restore customer.')
        );
        setConfirmLoading(false);
        return;
      }

      setConfirmLoading(false);
      setConfirmModal({ isOpen: false, action: null, customer: null });
      setToast({
        type: 'success',
        message: isDelete
          ? `Customer ${targetCustno} was soft-deleted.`
          : `Customer ${targetCustno} was restored.`,
      });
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
  }, [confirmModal, confirmLoading, actorUsername]);

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Customers
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Browse and manage HOPE, Inc. customer directory records.
          </p>
        </div>

        <RightGate rightCode={RIGHTS.CUST_ADD} fallback={false}>
          <button
            type="button"
            onClick={handleAddClick}
            className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2"
          >
            Add Customer
          </button>
        </RightGate>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center"
          >
            <div className="relative flex-1">
              <input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                aria-label="Search customers"
                placeholder="Search by customer no, name, address, or term..."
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

            <select
              aria-label="Filter by payment term"
              value={paytermFilter}
              onChange={handlePaytermChange}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 shadow-xs transition focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            >
              <option value="">All Terms</option>
              {PAY_TERMS.map((term) => (
                <option key={term} value={term}>
                  {term}
                </option>
              ))}
            </select>
          </form>

          {canViewDeleted && (
            <div
              role="tablist"
              aria-label="Customer status filter"
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1"
            >
              {STATUS_TABS.map((tab) => {
                const isSelected = effectiveStatus === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => handleStatusChange(tab.value)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                      isSelected
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {toast && !confirmModal.isOpen && (
        <div
          role={toast.type === 'warning' ? 'alert' : 'status'}
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            toast.type === 'warning'
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="inline-flex items-center rounded-lg border border-current/20 bg-white/70 px-2.5 py-1 text-xs font-semibold transition hover:bg-white"
          >
            Dismiss
          </button>
        </div>
      )}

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

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div
            role="status"
            aria-live="polite"
            className="flex min-h-[14rem] items-center justify-center p-8"
          >
            <div className="flex flex-col items-center gap-3 text-center">
              <LoadingSpinner />
              <p className="text-sm font-medium text-slate-700">
                Loading customers...
              </p>
            </div>
          </div>
        ) : !error && visibleCustomers.length === 0 ? (
          <div className="flex min-h-[14rem] flex-col items-center justify-center p-8 text-center">
            <p className="text-base font-semibold text-slate-900">
              No customers found
            </p>
            <p className="mt-1 max-w-md text-sm text-slate-600">
              {hasActiveFilters
                ? 'No customer records match your current search or filter criteria.'
                : 'There are currently no customer records available to display.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="mt-4 inline-flex items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : visibleCustomers.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">
                      Customer No
                    </th>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">
                      Customer Name
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Address
                    </th>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">
                      Payment Term
                    </th>
                    {canViewDeleted && (
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">
                        Status
                      </th>
                    )}
                    {canViewDeleted && (
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">
                        Audit Stamp
                      </th>
                    )}
                    <th
                      scope="col"
                      className="px-4 py-3 text-right whitespace-nowrap"
                    >
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {visibleCustomers.map((customer) => {
                    const payterm = customer.payterm ?? '';
                    const isDeleted = Boolean(customer.is_deleted);
                    const statusLabel = isDeleted ? 'Deleted' : 'Active';
                    const displayName = customer.custname || customer.custno;
                    const detailHref = `${ROUTES.CUSTOMERS}/${encodeURIComponent(
                      customer.custno
                    )}`;

                    return (
                      <tr
                        key={customer.custno}
                        className="transition hover:bg-slate-50/80"
                      >
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                          <Link
                            to={detailHref}
                            className="underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900"
                          >
                            {customer.custno}
                          </Link>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                          {customer.custname || '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {customer.address || '—'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {payterm ? (
                            <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                              {payterm}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        {canViewDeleted && (
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${getStatusBadgeClasses(
                                isDeleted
                              )}`}
                            >
                              {statusLabel}
                            </span>
                          </td>
                        )}
                        {canViewDeleted && (
                          <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                            {customer.stamp || '—'}
                          </td>
                        )}
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            <Link
                              to={detailHref}
                              className="inline-flex items-center rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
                            >
                              View
                            </Link>

                            <RightGate
                              rightCode={RIGHTS.CUST_EDIT}
                              fallback={false}
                            >
                              <button
                                type="button"
                                onClick={() => handleEditClick(customer)}
                                aria-label={`Edit ${displayName}`}
                                className="inline-flex items-center rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
                              >
                                Edit
                              </button>
                            </RightGate>

                            {!isDeleted && (
                              <RightGate
                                rightCode={RIGHTS.CUST_DEL}
                                fallback={false}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleDeleteClick(customer)}
                                  aria-label={`Delete ${displayName}`}
                                  className="inline-flex items-center rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 transition hover:bg-red-100"
                                >
                                  Delete
                                </button>
                              </RightGate>
                            )}

                            {canViewDeleted && isDeleted && (
                              <RightGate
                                rightCode={RIGHTS.ADM_USER}
                                fallback={false}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleRestoreClick(customer)}
                                  aria-label={`Restore ${displayName}`}
                                  className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100"
                                >
                                  Restore
                                </button>
                              </RightGate>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalCount > 0 && (
              <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
                <p>
                  Showing <span className="font-medium text-slate-900">{rangeStart}</span>
                  –<span className="font-medium text-slate-900">{rangeEnd}</span> of{' '}
                  <span className="font-medium text-slate-900">{totalCount}</span>{' '}
                  customers
                </p>

                <div className="flex items-center gap-2">
                  <span className="mr-1 text-xs font-medium text-slate-500">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                    disabled={loading || page <= 1}
                    className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPage((prev) => Math.min(totalPages, prev + 1))
                    }
                    disabled={loading || page >= totalPages}
                    className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        ) : null}
      </div>

      <CustomerFormModal
        isOpen={
          formModal.isOpen &&
          (formModal.mode === 'edit' ? canEdit : canAdd)
        }
        mode={formModal.mode}
        customer={formModal.customer}
        actorUsername={actorUsername}
        onClose={handleFormClose}
        onSuccess={handleFormSuccess}
      />

      <CustomerActionConfirmModal
        isOpen={
          confirmModal.isOpen &&
          (confirmModal.action === 'DELETE'
            ? canDelete
            : confirmModal.action === 'RESTORE'
              ? canRestore
              : false)
        }
        action={confirmModal.action}
        customer={confirmModal.customer}
        loading={confirmLoading}
        error={confirmError}
        onCancel={handleConfirmCancel}
        onConfirm={handleConfirmAction}
      />
    </section>
  );
}
