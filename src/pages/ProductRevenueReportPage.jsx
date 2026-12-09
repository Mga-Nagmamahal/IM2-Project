import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import LoadingSpinner from '../components/LoadingSpinner';
import { getProductRevenue } from '../services/reportsService';
import {
  downloadCsv,
  formatCurrency,
  formatInteger,
  formatNumber,
  sortReportRows,
} from '../utils/reportExport';

const NUMERIC_COLUMNS = new Set([
  'current_unit_price',
  'total_quantity_sold',
  'total_revenue',
]);

const COLUMNS = [
  { key: 'prodcode', label: 'Product Code', align: 'left' },
  { key: 'description', label: 'Description', align: 'left' },
  { key: 'unit', label: 'Unit', align: 'left' },
  { key: 'current_unit_price', label: 'Current Unit Price', align: 'right' },
  { key: 'total_quantity_sold', label: 'Total Quantity Sold', align: 'right' },
  { key: 'total_revenue', label: 'Total Revenue', align: 'right' },
];

/**
 * View-only Product Revenue Report displaying per-product current unit price,
 * total quantity sold, cumulative revenue, KPIs, search, sorting, and CSV export.
 */
export default function ProductRevenueReportPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [sortBy, setSortBy] = useState('total_revenue');
  const [ascending, setAscending] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const requestIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const requestId = ++requestIdRef.current;

    setLoading(true);
    setError('');

    Promise.resolve(getProductRevenue())
      .then((result) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        if (result?.error) {
          setRows([]);
          setError(
            result.error.message || 'Unable to load product revenue.'
          );
          setLoading(false);
          return;
        }

        setRows(Array.isArray(result?.data) ? result.data : []);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        setRows([]);
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load product revenue.'
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const trimmedSearch = searchInput.trim().toLowerCase();

  const filteredRows = useMemo(() => {
    if (!trimmedSearch) {
      return rows;
    }
    return rows.filter((row) => {
      const code = String(row?.prodcode || '').toLowerCase();
      const description = String(row?.description || '').toLowerCase();
      return code.includes(trimmedSearch) || description.includes(trimmedSearch);
    });
  }, [rows, trimmedSearch]);

  const sortedRows = useMemo(
    () =>
      sortReportRows(filteredRows, {
        sortBy,
        ascending,
        tieBreaker: 'prodcode',
        numericColumns: NUMERIC_COLUMNS,
      }),
    [filteredRows, sortBy, ascending]
  );

  const kpis = useMemo(() => {
    let totalUnitsSold = 0;
    let grandTotalRevenue = 0;
    for (const row of filteredRows) {
      totalUnitsSold += Number(row?.total_quantity_sold) || 0;
      grandTotalRevenue += Number(row?.total_revenue) || 0;
    }
    return {
      totalProducts: filteredRows.length,
      totalUnitsSold,
      grandTotalRevenue,
    };
  }, [filteredRows]);

  const handleSort = useCallback(
    (columnKey) => {
      if (sortBy === columnKey) {
        setAscending((prev) => !prev);
      } else {
        setSortBy(columnKey);
        setAscending(!NUMERIC_COLUMNS.has(columnKey));
      }
    },
    [sortBy]
  );

  const handleClearSearch = useCallback(() => {
    setSearchInput('');
  }, []);

  const handleRetry = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  const handleExportCsv = useCallback(() => {
    downloadCsv(
      'product-revenue-report.csv',
      [
        'Product Code',
        'Description',
        'Unit',
        'Current Unit Price',
        'Total Quantity Sold',
        'Total Revenue',
      ],
      sortedRows.map((row) => [
        row.prodcode || '',
        row.description || '',
        row.unit || '',
        row.current_unit_price !== null && row.current_unit_price !== undefined
          ? Number(row.current_unit_price).toFixed(2)
          : '',
        row.total_quantity_sold ?? 0,
        Number(row.total_revenue ?? 0).toFixed(2),
      ])
    );
  }, [sortedRows]);

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Product Revenue Report
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            View-only product performance showing current unit price, units
            sold, and total revenue.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex w-fit items-center rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
            View-Only
          </span>
          {!loading && !error && sortedRows.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 hover:text-slate-900"
            >
              Export CSV
            </button>
          )}
        </div>
      </div>

      {!loading && !error && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Products
            </p>
            <p className="mt-2 text-2xl font-semibold text-slate-900">
              {formatInteger(kpis.totalProducts)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Units Sold
            </p>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900">
              {formatNumber(kpis.totalUnitsSold)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Grand Total Revenue
            </p>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900">
              {formatCurrency(kpis.grandTotalRevenue)}
            </p>
          </div>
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
              aria-label="Search product revenue"
              placeholder="Search by product code or description..."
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

      {(loading || !error || sortedRows.length > 0) && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {loading ? (
            <div className="flex min-h-[14rem] items-center justify-center p-8">
              <LoadingSpinner label="Loading product revenue..." />
            </div>
          ) : !error && sortedRows.length === 0 ? (
            <div className="flex min-h-[14rem] flex-col items-center justify-center p-8 text-center">
              <p className="text-base font-semibold text-slate-900">
                No products found
              </p>
              <p className="mt-1 max-w-md text-sm text-slate-600">
                {trimmedSearch
                  ? 'No products match your current search criteria.'
                  : 'There are currently no product revenue records available to display.'}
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
          ) : sortedRows.length > 0 ? (
            <>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      {COLUMNS.map((col) => {
                        const isActive = sortBy === col.key;
                        const indicator = isActive
                          ? ascending
                            ? '▲'
                            : '▼'
                          : '↕';

                        return (
                          <th
                            key={col.key}
                            scope="col"
                            aria-sort={
                              isActive
                                ? ascending
                                  ? 'ascending'
                                  : 'descending'
                                : 'none'
                            }
                            className={`px-4 py-3 whitespace-nowrap ${
                              col.align === 'right' ? 'text-right' : 'text-left'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleSort(col.key)}
                              aria-label={`Sort by ${col.label}`}
                              className={`inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider transition hover:text-slate-900 ${
                                isActive ? 'text-slate-900' : 'text-slate-500'
                              }`}
                            >
                              <span>{col.label}</span>
                              <span aria-hidden="true" className="text-[10px]">
                                {indicator}
                              </span>
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {sortedRows.map((row) => (
                      <tr
                        key={row.prodcode}
                        className="transition hover:bg-slate-50/80"
                      >
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                          {row.prodcode || '—'}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800">
                          {row.description || '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          {row.unit || '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-700 whitespace-nowrap">
                          {formatCurrency(row.current_unit_price)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-700 whitespace-nowrap">
                          {formatNumber(row.total_quantity_sold)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {formatCurrency(row.total_revenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
                <p>
                  Showing{' '}
                  <span className="font-medium text-slate-900">
                    {sortedRows.length}
                  </span>{' '}
                  of{' '}
                  <span className="font-medium text-slate-900">
                    {rows.length}
                  </span>{' '}
                  products
                </p>
              </div>
            </>
          ) : null}
        </div>
      )}
    </section>
  );
}
