import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AUDIT_ACTIONS, HOPE_TABLES } from '../constants/cmsContract';
import LoadingSpinner from './LoadingSpinner';
import { listAuditLogs } from '../services/auditLogService';

const DEFAULT_PAGE_SIZE = 25;
const ACTION_OPTIONS = Object.values(AUDIT_ACTIONS);

function getActionBadgeClasses(action) {
  switch (action) {
    case AUDIT_ACTIONS.ADD:
      return 'border-emerald-200 bg-emerald-50 text-emerald-700';
    case AUDIT_ACTIONS.EDIT:
      return 'border-sky-200 bg-sky-50 text-sky-700';
    case AUDIT_ACTIONS.DELETE:
      return 'border-rose-200 bg-rose-50 text-rose-700';
    case AUDIT_ACTIONS.RESTORE:
      return 'border-amber-200 bg-amber-50 text-amber-800';
    default:
      return 'border-slate-200 bg-slate-100 text-slate-700';
  }
}

function summarizeChanges(entry) {
  const oldVals = entry?.old_values || {};
  const newVals = entry?.new_values || {};

  if (entry?.action === AUDIT_ACTIONS.ADD) {
    const keys = Object.keys(newVals).filter(
      (key) => key !== 'stamp' && key !== 'is_deleted'
    );
    return keys
      .slice(0, 4)
      .map((key) => `${key}=${String(newVals[key] ?? '∅')}`)
      .join(', ') || 'Inserted row';
  }

  const keys = Array.from(
    new Set([...Object.keys(oldVals), ...Object.keys(newVals)])
  ).filter((key) => key !== 'stamp');

  const changed = keys.filter(
    (key) => JSON.stringify(oldVals[key]) !== JSON.stringify(newVals[key])
  );

  if (changed.length === 0) {
    return '—';
  }

  return changed
    .map(
      (key) =>
        `${key}: ${String(oldVals[key] ?? '∅')} → ${String(newVals[key] ?? '∅')}`
    )
    .join(', ');
}

/**
 * Read-only Audit Log Viewer backed by public.audit_log via listAuditLogs().
 */
export function AuditLogViewer({ pageSize = DEFAULT_PAGE_SIZE } = {}) {
  const [entries, setEntries] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [tableFilter, setTableFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);

  const requestIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const requestId = ++requestIdRef.current;

    setLoading(true);
    setError('');

    Promise.resolve(
      listAuditLogs({
        tableName: tableFilter,
        action: actionFilter,
        search: searchInput.trim(),
        page,
        pageSize,
      })
    )
      .then((result) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        if (result?.error) {
          setEntries([]);
          setTotalCount(0);
          setError(result.error.message || 'Unable to load audit log.');
          setLoading(false);
          return;
        }

        const rows = Array.isArray(result?.data) ? result.data : [];
        setEntries(rows);
        setTotalCount(
          typeof result?.count === 'number' ? result.count : rows.length
        );
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        setEntries([]);
        setTotalCount(0);
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load audit log.'
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tableFilter, actionFilter, searchInput, page, pageSize, reloadToken]);

  const totalPages = useMemo(() => {
    if (totalCount <= 0) {
      return 1;
    }
    return Math.max(1, Math.ceil(totalCount / pageSize));
  }, [totalCount, pageSize]);

  const handleRetry = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="search"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(1);
            }}
            aria-label="Search audit log"
            placeholder="Search by record key or actor..."
            className="block w-full flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 shadow-xs transition focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
          />

          <select
            aria-label="Filter by table"
            value={tableFilter}
            onChange={(event) => {
              setTableFilter(event.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 shadow-xs transition focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
          >
            <option value="">All Tables</option>
            {HOPE_TABLES.map((tbl) => (
              <option key={tbl} value={tbl}>
                {tbl}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by action"
            value={actionFilter}
            onChange={(event) => {
              setActionFilter(event.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 shadow-xs transition focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
          >
            <option value="">All Actions</option>
            {ACTION_OPTIONS.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={handleRetry}
          className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          Refresh
        </button>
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

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="flex min-h-[12rem] items-center justify-center p-8">
            <LoadingSpinner label="Loading audit log..." />
          </div>
        ) : !error && entries.length === 0 ? (
          <div className="flex min-h-[12rem] flex-col items-center justify-center p-8 text-center">
            <p className="text-base font-semibold text-slate-900">
              No audit log entries found
            </p>
            <p className="mt-1 text-sm text-slate-600">
              No audit events match your current filters.
            </p>
          </div>
        ) : entries.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">
                      ID
                    </th>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">
                      Table
                    </th>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">
                      Action
                    </th>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">
                      Record Key
                    </th>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">
                      Action By
                    </th>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">
                      Timestamp
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Changes
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {entries.map((entry) => (
                    <tr key={entry.audit_id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {entry.audit_id}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {entry.table_name}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-semibold ${getActionBadgeClasses(
                            entry.action
                          )}`}
                        >
                          {entry.action}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-800 whitespace-nowrap">
                        {entry.record_key || '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                        {entry.action_by}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {entry.action_at
                          ? new Date(entry.action_at).toLocaleString()
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {summarizeChanges(entry)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
              <p>
                Total{' '}
                <span className="font-medium text-slate-900">{totalCount}</span>{' '}
                audit entries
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
          </>
        ) : null}
      </div>
    </div>
  );
}

export default AuditLogViewer;
