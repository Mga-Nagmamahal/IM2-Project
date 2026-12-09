import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ROUTES } from '../constants/cmsContract';
import LoadingSpinner from '../components/LoadingSpinner';
import SalesDetailModal from '../components/SalesDetailModal';
import { getAllSales } from '../services/salesService';
import { useCanViewAuditStamp } from '../utils/auditStampVisibility';

const DEFAULT_PAGE_SIZE = 20;
const DEFAULT_SEARCH_DEBOUNCE_MS = 200;

/**
 * View-only Sales Directory page displaying all active sales transactions with
 * search/filter by transaction number or customer number, audit stamp,
 * pagination, and drilldown into SalesDetailModal.
 */
export default function SalesPage({
  pageSize = DEFAULT_PAGE_SIZE,
  searchDebounceMs = DEFAULT_SEARCH_DEBOUNCE_MS,
} = {}) {
  const canViewAuditStamp = useCanViewAuditStamp();
  const [sales, setSales] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [custnoInput, setCustnoInput] = useState('');
  const [debouncedCustno, setDebouncedCustno] = useState('');
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);
  const [selectedSale, setSelectedSale] = useState(null);

  const requestIdRef = useRef(0);

  useEffect(() => {
    const trimmedSearch = searchInput.trim();
    const trimmedCustno = custnoInput.trim();
    if (
      trimmedSearch === debouncedSearch &&
      trimmedCustno === debouncedCustno
    ) {
      return undefined;
    }

    const timerId = setTimeout(() => {
      setDebouncedSearch(trimmedSearch);
      setDebouncedCustno(trimmedCustno);
      setPage(1);
    }, searchDebounceMs);

    return () => {
      clearTimeout(timerId);
    };
  }, [
    searchInput,
    custnoInput,
    debouncedSearch,
    debouncedCustno,
    searchDebounceMs,
  ]);

  useEffect(() => {
    let cancelled = false;
    const requestId = ++requestIdRef.current;

    setLoading(true);
    setError('');

    Promise.resolve(
      getAllSales({
        search: debouncedSearch,
        custno: debouncedCustno,
        page,
        pageSize,
      })
    )
      .then((result) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        if (result?.error) {
          setSales([]);
          setTotalCount(0);
          setError(
            result.error.message || 'Unable to load sales transactions.'
          );
          setLoading(false);
          return;
        }

        const rows = Array.isArray(result?.data) ? result.data : [];
        const resolvedCount =
          typeof result?.count === 'number' ? result.count : rows.length;

        setSales(rows);
        setTotalCount(resolvedCount);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        setSales([]);
        setTotalCount(0);
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load sales transactions.'
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, debouncedCustno, page, pageSize, reloadToken]);

  const totalPages = useMemo(() => {
    if (totalCount <= 0) {
      return 1;
    }
    return Math.max(1, Math.ceil(totalCount / pageSize));
  }, [totalCount, pageSize]);

  const rangeStart = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(page * pageSize, totalCount);
  const hasActiveFilters = Boolean(debouncedSearch || debouncedCustno);

  const handleFilterSubmit = useCallback(
    (event) => {
      event.preventDefault();
      setDebouncedSearch(searchInput.trim());
      setDebouncedCustno(custnoInput.trim());
      setPage(1);
    },
    [searchInput, custnoInput]
  );

  const handleClearFilters = useCallback(() => {
    setSearchInput('');
    setDebouncedSearch('');
    setCustnoInput('');
    setDebouncedCustno('');
    setPage(1);
  }, []);

  const handleRetry = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  const handleCloseModal = useCallback(() => {
    setSelectedSale(null);
  }, []);

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Sales
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Browse read-only HOPE, Inc. sales transactions and inspect line-item
            details.
          </p>
        </div>

        <span className="inline-flex w-fit items-center rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
          View-Only
        </span>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <form
          onSubmit={handleFilterSubmit}
          className="flex flex-col gap-2 sm:flex-row sm:items-center"
        >
          <div className="flex-1">
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              aria-label="Search sales"
              placeholder="Search by transaction no or customer no..."
              className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 shadow-xs transition focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            />
          </div>

          <div className="sm:w-64">
            <input
              type="text"
              value={custnoInput}
              onChange={(event) => setCustnoInput(event.target.value)}
              maxLength={5}
              aria-label="Filter by customer no"
              placeholder="Filter by customer no (e.g. C0001)"
              className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 placeholder-slate-400 shadow-xs transition focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            />
          </div>

          {(searchInput || custnoInput) && (
            <button
              type="button"
              onClick={handleClearFilters}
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

      {(loading || !error || sales.length > 0) && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {loading ? (
            <div className="flex min-h-[14rem] items-center justify-center p-8">
              <LoadingSpinner label="Loading sales transactions..." />
            </div>
          ) : !error && sales.length === 0 ? (
            <div className="flex min-h-[14rem] flex-col items-center justify-center p-8 text-center">
              <p className="text-base font-semibold text-slate-900">
                No sales recorded
              </p>
              <p className="mt-1 max-w-md text-sm text-slate-600">
                {hasActiveFilters
                  ? 'No sales transactions match your current search or customer filter.'
                  : 'There are currently no sales transactions available to display.'}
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
          ) : sales.length > 0 ? (
            <>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">
                        Transaction No
                      </th>
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">
                        Sales Date
                      </th>
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">
                        Customer No
                      </th>
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">
                        Employee No
                      </th>
                      {canViewAuditStamp && (
                        <th scope="col" className="px-4 py-3 whitespace-nowrap">
                          Audit Stamp
                        </th>
                      )}
                      <th
                        scope="col"
                        className="px-4 py-3 text-right whitespace-nowrap"
                      >
                        Details
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {sales.map((sale) => (
                      <tr
                        key={sale.transno}
                        onClick={() => setSelectedSale(sale)}
                        className="cursor-pointer transition hover:bg-slate-50/80"
                      >
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                          {sale.transno}
                        </td>
                        <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                          {sale.salesdate || '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                          {sale.custno ? (
                            <Link
                              to={`${ROUTES.CUSTOMERS}/${encodeURIComponent(
                                sale.custno
                              )}`}
                              onClick={(event) => event.stopPropagation()}
                              className="underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900"
                            >
                              {sale.custno}
                            </Link>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                          {sale.empno || '—'}
                        </td>
                        {canViewAuditStamp && (
                          <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                            {sale.stamp || '—'}
                          </td>
                        )}
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelectedSale(sale);
                            }}
                            aria-label={`View Details for ${sale.transno}`}
                            className="inline-flex items-center rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
                          >
                            View Details
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalCount > 0 && (
                <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
                  <p>
                    Showing{' '}
                    <span className="font-medium text-slate-900">
                      {rangeStart}
                    </span>
                    –
                    <span className="font-medium text-slate-900">{rangeEnd}</span>{' '}
                    of{' '}
                    <span className="font-medium text-slate-900">
                      {totalCount}
                    </span>{' '}
                    sales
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
      )}

      <SalesDetailModal
        isOpen={Boolean(selectedSale)}
        transno={selectedSale?.transno ?? null}
        sale={selectedSale}
        onClose={handleCloseModal}
      />
    </section>
  );
}
