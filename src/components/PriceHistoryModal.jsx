import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import LoadingSpinner from './LoadingSpinner';
import { getPriceHistory } from '../services/productService';

function formatCurrency(value) {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return '—';
  }
  return `PHP ${num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Read-only modal displaying historical effective dates and unit prices for a
 * product ordered newest first. Contains only a Close action.
 */
export function PriceHistoryModal({
  isOpen = false,
  prodCode = null,
  product = null,
  onClose,
}) {
  const resolvedProdCode =
    (typeof prodCode === 'string' && prodCode.trim()) ||
    (typeof product?.prodCode === 'string' && product.prodCode.trim()) ||
    '';

  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestIdRef = useRef(0);

  const handleClose = useCallback(() => {
    onClose?.();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen || !resolvedProdCode) {
      setEntries([]);
      setError('');
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    const requestId = ++requestIdRef.current;

    setLoading(true);
    setError('');
    setEntries([]);

    Promise.resolve(getPriceHistory(resolvedProdCode))
      .then((result) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        if (result?.error) {
          setEntries([]);
          setError(
            result.error.message || 'Unable to load product price history.'
          );
          setLoading(false);
          return;
        }

        setEntries(Array.isArray(result?.data) ? result.data : []);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        setEntries([]);
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load product price history.'
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, resolvedProdCode]);

  useEffect(() => {
    if (!isOpen || !resolvedProdCode) {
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
  }, [isOpen, resolvedProdCode, handleClose]);

  const sortedEntries = useMemo(() => {
    return [...entries].sort((a, b) =>
      String(b?.effDate || '').localeCompare(String(a?.effDate || ''))
    );
  }, [entries]);

  if (!isOpen || !resolvedProdCode) {
    return null;
  }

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
        aria-labelledby="price-history-modal-title"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3
              id="price-history-modal-title"
              className="text-lg font-semibold text-slate-900"
            >
              Price History
            </h3>
            <span className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-800">
              {resolvedProdCode}
            </span>
          </div>

          <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
            Read-Only
          </span>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <dl className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-3">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Product Code
              </dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {resolvedProdCode}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Description
              </dt>
              <dd className="mt-1 text-sm font-medium text-slate-900">
                {product?.description || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Unit
              </dt>
              <dd className="mt-1 text-sm font-medium text-slate-900">
                {product?.unit || '—'}
              </dd>
            </div>
          </dl>

          {loading ? (
            <div className="flex min-h-[10rem] items-center justify-center rounded-lg border border-slate-200 bg-white p-6">
              <LoadingSpinner label="Loading price history..." />
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          ) : sortedEntries.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
              No price history recorded for this product.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">
                      Effective Date
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-right whitespace-nowrap"
                    >
                      Unit Price
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {sortedEntries.map((entry, index) => (
                    <tr
                      key={`${entry.prodCode || resolvedProdCode}-${entry.effDate || index}`}
                    >
                      <td className="px-4 py-3 text-slate-900 whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <span className="font-mono text-xs font-medium text-slate-900">
                            {entry.effDate || '—'}
                          </span>
                          {index === 0 && (
                            <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                              Current
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(entry.unitPrice)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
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

export default PriceHistoryModal;
