import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import LoadingSpinner from '../components/LoadingSpinner';
import { ROUTES } from '../constants/cmsContract';
import { getTopCustomers } from '../services/reportsService';
import {
  downloadCsv,
  formatCurrency,
  formatInteger,
} from '../utils/reportExport';

const TOP_CUSTOMERS_LIMIT = 10;

/**
 * View-only Top Customers Report displaying the #1-#10 active customers ranked
 * by total spend with visual horizontal comparison bars and CSV export.
 */
export default function TopCustomersReportPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);

  const requestIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const requestId = ++requestIdRef.current;

    setLoading(true);
    setError('');

    Promise.resolve(getTopCustomers(TOP_CUSTOMERS_LIMIT))
      .then((result) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        if (result?.error) {
          setRows([]);
          setError(result.error.message || 'Unable to load top customers.');
          setLoading(false);
          return;
        }

        const raw = Array.isArray(result?.data) ? result.data : [];
        const sorted = [...raw]
          .sort(
            (a, b) =>
              (Number(b?.total_spend) || 0) - (Number(a?.total_spend) || 0) ||
              String(a?.custno || '').localeCompare(String(b?.custno || ''))
          )
          .slice(0, TOP_CUSTOMERS_LIMIT);

        setRows(sorted);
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
            : 'Unable to load top customers.'
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const { maxSpend, combinedSpend, topCustomerLabel } = useMemo(() => {
    if (rows.length === 0) {
      return { maxSpend: 0, combinedSpend: 0, topCustomerLabel: '—' };
    }
    const max = Number(rows[0]?.total_spend) || 0;
    const sum = rows.reduce(
      (acc, row) => acc + (Number(row?.total_spend) || 0),
      0
    );
    const topLabel = rows[0]?.custname || rows[0]?.custno || '—';
    return {
      maxSpend: max,
      combinedSpend: sum,
      topCustomerLabel: topLabel,
    };
  }, [rows]);

  const handleRetry = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  const handleExportCsv = useCallback(() => {
    downloadCsv(
      'top-customers-report.csv',
      [
        'Rank',
        'Customer No',
        'Customer Name',
        'Total Transactions',
        'Total Spend',
        'Last Sale Date',
      ],
      rows.map((row, index) => [
        `#${index + 1}`,
        row.custno || '',
        row.custname || '',
        row.total_transactions ?? 0,
        Number(row.total_spend ?? 0).toFixed(2),
        row.last_sale_date || '',
      ])
    );
  }, [rows]);

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Top Customers Report
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            View-only leaderboard of the top 10 HOPE, Inc. customers ranked by
            cumulative spend.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex w-fit items-center rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
            View-Only
          </span>
          {!loading && !error && rows.length > 0 && (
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

      {!loading && !error && rows.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Ranked Customers
            </p>
            <p className="mt-2 text-2xl font-semibold text-slate-900">
              {formatInteger(rows.length)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Top Customer Spend
            </p>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900">
              {formatCurrency(maxSpend)}
            </p>
            <p className="mt-1 truncate text-xs text-slate-500">
              {topCustomerLabel}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Combined Top Spend
            </p>
            <p className="mt-2 font-mono text-2xl font-semibold text-slate-900">
              {formatCurrency(combinedSpend)}
            </p>
          </div>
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

      {(loading || !error || rows.length > 0) && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {loading ? (
            <div className="flex min-h-[14rem] items-center justify-center p-8">
              <LoadingSpinner label="Loading top customers..." />
            </div>
          ) : !error && rows.length === 0 ? (
            <div className="flex min-h-[14rem] flex-col items-center justify-center p-8 text-center">
              <p className="text-base font-semibold text-slate-900">
                No top customers found
              </p>
              <p className="mt-1 max-w-md text-sm text-slate-600">
                There are currently no ranked customer spend records available to
                display.
              </p>
            </div>
          ) : rows.length > 0 ? (
            <>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">
                        Rank
                      </th>
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">
                        Customer No
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Customer Name
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-3 text-right whitespace-nowrap"
                      >
                        Total Transactions
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-3 text-right whitespace-nowrap"
                      >
                        Total Spend
                      </th>
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">
                        Last Sale Date
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {rows.map((row, index) => {
                      const rank = index + 1;
                      const spend = Number(row?.total_spend) || 0;
                      const percent =
                        maxSpend > 0
                          ? Math.max(
                              0,
                              Math.min(100, Math.round((spend / maxSpend) * 100))
                            )
                          : 0;

                      return (
                        <tr
                          key={row.custno}
                          className="transition hover:bg-slate-50/80"
                        >
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold ${
                                rank === 1
                                  ? 'border-amber-300 bg-amber-50 text-amber-900'
                                  : rank <= 3
                                    ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                                    : 'border-slate-200 bg-slate-100 text-slate-700'
                              }`}
                            >
                              #{rank}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                            {row.custno ? (
                              <Link
                                to={`${ROUTES.CUSTOMERS}/${encodeURIComponent(
                                  row.custno
                                )}`}
                                className="underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900"
                              >
                                {row.custno}
                              </Link>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-800">
                            {row.custname || '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-700 whitespace-nowrap">
                            {formatInteger(row.total_transactions)}
                          </td>
                          <td className="min-w-[14rem] px-4 py-3 text-right whitespace-nowrap">
                            <div className="font-mono font-semibold text-slate-900">
                              {formatCurrency(spend)}
                            </div>
                            <div className="mt-1.5 flex items-center justify-end gap-2">
                              <div className="h-2 w-32 overflow-hidden rounded-full bg-slate-100">
                                <div
                                  role="progressbar"
                                  aria-label={`Spend comparison for ${row.custname || row.custno}`}
                                  aria-valuenow={percent}
                                  aria-valuemin={0}
                                  aria-valuemax={100}
                                  style={{ width: `${percent}%` }}
                                  className="h-full rounded-full bg-slate-800 transition-all"
                                />
                              </div>
                              <span className="w-9 text-right font-mono text-[11px] text-slate-500">
                                {percent}%
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                            {row.last_sale_date || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
                <p>
                  Showing top{' '}
                  <span className="font-medium text-slate-900">
                    {rows.length}
                  </span>{' '}
                  ranked customers
                </p>
              </div>
            </>
          ) : null}
        </div>
      )}
    </section>
  );
}
