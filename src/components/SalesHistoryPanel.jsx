import { useCallback, useEffect, useRef, useState } from 'react';
import LoadingSpinner from './LoadingSpinner';
import SalesDetailModal from './SalesDetailModal';
import { getSalesByCustomer } from '../services/salesService';
import { useCanViewAuditStamp } from '../utils/auditStampVisibility';

/**
 * Read-only sales history panel for a single customer, supporting drilldown
 * into SalesDetailModal via row click or the View Items button.
 */
export function SalesHistoryPanel({ custno } = {}) {
  const canViewAuditStamp = useCanViewAuditStamp();
  const resolvedCustno = typeof custno === 'string' ? custno.trim() : '';

  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(Boolean(resolvedCustno));
  const [error, setError] = useState('');
  const [selectedSale, setSelectedSale] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (!resolvedCustno) {
      setSales([]);
      setError('');
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    const requestId = ++requestIdRef.current;

    setLoading(true);
    setError('');

    Promise.resolve(getSalesByCustomer(resolvedCustno))
      .then((result) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        if (result?.error) {
          setSales([]);
          setError(
            result.error.message || 'Unable to load customer sales history.'
          );
          setLoading(false);
          return;
        }

        setSales(Array.isArray(result?.data) ? result.data : []);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        setSales([]);
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load customer sales history.'
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [resolvedCustno, reloadToken]);

  const handleRetry = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  const handleCloseModal = useCallback(() => {
    setSelectedSale(null);
  }, []);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-base font-semibold text-slate-900">
            Sales History
          </h3>
          {!loading && !error && (
            <span className="inline-flex items-center rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              {sales.length} {sales.length === 1 ? 'transaction' : 'transactions'}
            </span>
          )}
        </div>

        <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
          Read-Only
        </span>
      </div>

      {loading ? (
        <div className="flex min-h-[10rem] items-center justify-center p-6">
          <LoadingSpinner label="Loading sales history..." />
        </div>
      ) : error ? (
        <div
          role="alert"
          className="m-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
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
      ) : sales.length === 0 ? (
        <div className="flex min-h-[10rem] flex-col items-center justify-center p-6 text-center">
          <p className="text-sm font-semibold text-slate-900">
            No sales recorded
          </p>
          <p className="mt-1 text-xs text-slate-600">
            No sales transactions recorded for this customer.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th scope="col" className="px-6 py-3 whitespace-nowrap">
                  Transaction No
                </th>
                <th scope="col" className="px-6 py-3 whitespace-nowrap">
                  Sales Date
                </th>
                <th scope="col" className="px-6 py-3 whitespace-nowrap">
                  Employee No
                </th>
                {canViewAuditStamp && (
                  <th scope="col" className="px-6 py-3 whitespace-nowrap">
                    Audit Stamp
                  </th>
                )}
                <th
                  scope="col"
                  className="px-6 py-3 text-right whitespace-nowrap"
                >
                  Action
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
                  <td className="px-6 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                    {sale.transno}
                  </td>
                  <td className="px-6 py-3 text-slate-700 whitespace-nowrap">
                    {sale.salesdate || '—'}
                  </td>
                  <td className="px-6 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                    {sale.empno || '—'}
                  </td>
                  {canViewAuditStamp && (
                    <td className="px-6 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {sale.stamp || '—'}
                    </td>
                  )}
                  <td className="px-6 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelectedSale(sale);
                      }}
                      aria-label={`View Items for ${sale.transno}`}
                      className="inline-flex items-center rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
                    >
                      View Items
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <SalesDetailModal
        isOpen={Boolean(selectedSale)}
        transno={selectedSale?.transno ?? null}
        sale={selectedSale}
        onClose={handleCloseModal}
      />
    </div>
  );
}

export default SalesHistoryPanel;
