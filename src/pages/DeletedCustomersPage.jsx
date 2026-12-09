import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RECORD_STATUS } from '../constants/cmsContract';
import { useAuth } from '../context/AuthContext';
import LoadingSpinner from '../components/LoadingSpinner';
import { getCustomers, recoverCustomer } from '../services/customerService';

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

/**
 * Deleted Customers archive page displaying INACTIVE customer records
 * with search filtering, audit stamp visibility, and customer recovery.
 */
export default function DeletedCustomersPage() {
  const auth = useSafeAuth();
  const actorUsername = resolveActorUsername(auth);

  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [recoveringCustno, setRecoveringCustno] = useState(null);
  const [toastMessage, setToastMessage] = useState('');
  const [recoverError, setRecoverError] = useState('');

  const requestIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const requestId = ++requestIdRef.current;

    setLoading(true);
    setError('');

    Promise.resolve(
      getCustomers({
        status: RECORD_STATUS.INACTIVE,
        pageSize: 100,
      })
    )
      .then((result) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        if (result?.error) {
          setCustomers([]);
          setError(
            result.error.message || 'Unable to load deleted customer records.'
          );
          setLoading(false);
          return;
        }

        const rows = Array.isArray(result?.data) ? result.data : [];
        const inactiveRows = rows.filter(
          (customer) => customer?.record_status === RECORD_STATUS.INACTIVE
        );
        setCustomers(inactiveRows);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        setCustomers([]);
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load deleted customer records.'
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const trimmedSearch = searchInput.trim().toLowerCase();

  const filteredCustomers = useMemo(() => {
    if (!trimmedSearch) {
      return customers;
    }
    return customers.filter((customer) => {
      const custno = String(customer?.custno || '').toLowerCase();
      const custname = String(customer?.custname || '').toLowerCase();
      return (
        custno.includes(trimmedSearch) || custname.includes(trimmedSearch)
      );
    });
  }, [customers, trimmedSearch]);

  const handleClearSearch = useCallback(() => {
    setSearchInput('');
  }, []);

  const handleRetry = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  const handleDismissToast = useCallback(() => {
    setToastMessage('');
  }, []);

  const handleDismissRecoverError = useCallback(() => {
    setRecoverError('');
  }, []);

  const handleRecover = useCallback(
    async (customer) => {
      if (!customer?.custno || recoveringCustno) {
        return;
      }

      const targetCustno = customer.custno;
      const displayName = customer.custname || targetCustno;

      setRecoveringCustno(targetCustno);
      setRecoverError('');

      try {
        const result = await recoverCustomer(targetCustno, actorUsername);
        if (result?.error) {
          setRecoverError(
            result.error.message ||
              `Unable to recover customer ${displayName} (${targetCustno}).`
          );
          setRecoveringCustno(null);
          return;
        }

        setCustomers((prev) =>
          prev.filter((item) => item.custno !== targetCustno)
        );
        setRecoveringCustno(null);
        setToastMessage(
          `Customer ${displayName} (${targetCustno}) has been recovered and restored to ${RECORD_STATUS.ACTIVE} status.`
        );
      } catch (err) {
        setRecoverError(
          err instanceof Error && err.message
            ? err.message
            : `Unable to recover customer ${displayName} (${targetCustno}).`
        );
        setRecoveringCustno(null);
      }
    },
    [actorUsername, recoveringCustno]
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Deleted Customers
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Review deactivated HOPE, Inc. customer records and restore them to
            active status.
          </p>
        </div>

        {!loading && !error && (
          <span className="inline-flex w-fit items-center rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">
            {customers.length} Inactive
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

      {recoverError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span>{recoverError}</span>
          <button
            type="button"
            onClick={handleDismissRecoverError}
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
              aria-label="Search deleted customers"
              placeholder="Search by customer no or name..."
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

      {(loading || !error || filteredCustomers.length > 0) && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {loading ? (
          <div className="flex min-h-[14rem] items-center justify-center p-8">
            <LoadingSpinner label="Loading deleted customers..." />
          </div>
        ) : !error && filteredCustomers.length === 0 ? (
          <div className="flex min-h-[14rem] flex-col items-center justify-center p-8 text-center">
            <p className="text-base font-semibold text-slate-900">
              No deleted customers found
            </p>
            <p className="mt-1 max-w-md text-sm text-slate-600">
              {trimmedSearch
                ? 'No deleted customer records match your current search criteria.'
                : 'There are currently no inactive customer records to recover.'}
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
        ) : filteredCustomers.length > 0 ? (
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
                  {filteredCustomers.map((customer) => {
                    const payterm = getCustomerPayterm(customer);
                    const displayName = customer.custname || customer.custno;
                    const isRecovering = recoveringCustno === customer.custno;

                    return (
                      <tr
                        key={customer.custno}
                        className="transition hover:bg-slate-50/80"
                      >
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                          {customer.custno}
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
                        <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                          {customer.stamp || '—'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleRecover(customer)}
                            disabled={Boolean(recoveringCustno)}
                            title={`Recover ${displayName} (${customer.custno})`}
                            className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {isRecovering ? 'Recovering...' : 'Recover'}
                          </button>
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
                  {filteredCustomers.length}
                </span>{' '}
                of{' '}
                <span className="font-medium text-slate-900">
                  {customers.length}
                </span>{' '}
                deleted customers
              </p>
            </div>
          </>
        ) : null}
        </div>
      )}
    </section>
  );
}
