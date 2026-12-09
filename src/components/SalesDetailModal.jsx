import { useCallback, useEffect, useRef, useState } from 'react';
import LoadingSpinner from './LoadingSpinner';
import { getSalesDetail } from '../services/salesService';
import { useCanViewAuditStamp } from '../utils/auditStampVisibility';
import { formatCurrency } from '../utils/reportExport';

function formatQuantity(value) {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return '—';
  }
  return num.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

/**
 * Read-only modal displaying a sales transaction header, audit stamp, itemized
 * line items with effective unit prices from pricehist, line subtotals, and
 * grand total.
 */
export function SalesDetailModal({
  isOpen = false,
  transno = null,
  sale = null,
  onClose,
}) {
  const canViewAuditStamp = useCanViewAuditStamp();
  const resolvedTransno =
    (typeof transno === 'string' && transno.trim()) ||
    (typeof sale?.transno === 'string' && sale.transno.trim()) ||
    '';

  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestIdRef = useRef(0);

  const handleClose = useCallback(() => {
    onClose?.();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen || !resolvedTransno) {
      setDetail(null);
      setError('');
      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    const requestId = ++requestIdRef.current;

    setLoading(true);
    setError('');
    setDetail(null);

    Promise.resolve(getSalesDetail(resolvedTransno))
      .then((result) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        if (result?.error) {
          setDetail(null);
          setError(
            result.error.message || 'Unable to load sales transaction details.'
          );
          setLoading(false);
          return;
        }

        setDetail(result?.data ?? null);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        setDetail(null);
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load sales transaction details.'
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, resolvedTransno]);

  useEffect(() => {
    if (!isOpen || !resolvedTransno) {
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
  }, [isOpen, resolvedTransno, handleClose]);

  if (!isOpen || !resolvedTransno) {
    return null;
  }

  const header = {
    transno: detail?.transno ?? sale?.transno ?? resolvedTransno,
    salesdate: detail?.salesdate ?? sale?.salesdate ?? '—',
    custno: detail?.custno ?? sale?.custno ?? '—',
    empno: detail?.empno ?? sale?.empno ?? '—',
    stamp: detail?.stamp ?? sale?.stamp ?? '—',
  };

  const items = Array.isArray(detail?.items) ? detail.items : [];
  const grandTotal =
    detail?.invoiceTotal ??
    items.reduce((sum, item) => sum + (Number(item.subtotal) || 0), 0);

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
        aria-labelledby="sales-detail-modal-title"
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3
              id="sales-detail-modal-title"
              className="text-lg font-semibold text-slate-900"
            >
              Sales Transaction Details
            </h3>
            <span className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-0.5 font-mono text-xs font-semibold text-slate-800">
              {resolvedTransno}
            </span>
          </div>

          <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
            Read-Only
          </span>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <dl className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-4">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Transaction No
              </dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {header.transno || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Sales Date
              </dt>
              <dd className="mt-1 text-sm font-medium text-slate-900">
                {header.salesdate || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Customer No
              </dt>
              <dd className="mt-1 font-mono text-sm font-medium text-slate-900">
                {header.custno || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Employee No
              </dt>
              <dd className="mt-1 font-mono text-sm font-medium text-slate-900">
                {header.empno || '—'}
              </dd>
            </div>
            {canViewAuditStamp && (
              <div className="col-span-2 border-t border-slate-200 pt-3 sm:col-span-4">
                <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Audit Stamp
                </dt>
                <dd className="mt-1 font-mono text-xs text-slate-600">
                  {header.stamp || '—'}
                </dd>
              </div>
            )}
          </dl>

          {loading ? (
            <div className="flex min-h-[10rem] items-center justify-center rounded-lg border border-slate-200 bg-white p-6">
              <LoadingSpinner label="Loading sales details..." />
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          ) : !detail ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
              Sales transaction not found.
            </div>
          ) : items.length === 0 ? (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-6 text-center">
              <p className="text-sm font-medium text-slate-700">
                No line items recorded for this transaction.
              </p>
              <p className="text-sm font-semibold text-slate-900">
                Grand Total: {formatCurrency(grandTotal)}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">
                      Product Code
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Description
                    </th>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">
                      Unit
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-right whitespace-nowrap"
                    >
                      Quantity
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-right whitespace-nowrap"
                    >
                      Unit Price
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-right whitespace-nowrap"
                    >
                      Subtotal
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {items.map((item) => (
                    <tr key={`${item.transno}-${item.prodcode}`}>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {item.prodcode}
                      </td>
                      <td className="px-4 py-3 text-slate-800">
                        {item.description || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                        {item.unit || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-900 whitespace-nowrap">
                        {formatQuantity(item.quantity)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="font-mono text-slate-900">
                          {formatCurrency(item.unitprice)}
                        </div>
                        {item.effdate && (
                          <div className="text-[11px] text-slate-500">
                            Eff. {item.effdate}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(item.subtotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-slate-200 bg-slate-50">
                  <tr>
                    <th
                      scope="row"
                      colSpan={5}
                      className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wider text-slate-600"
                    >
                      Grand Total
                    </th>
                    <td className="px-4 py-3 text-right font-mono text-sm font-bold text-slate-900 whitespace-nowrap">
                      {formatCurrency(grandTotal)}
                    </td>
                  </tr>
                </tfoot>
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

export default SalesDetailModal;
