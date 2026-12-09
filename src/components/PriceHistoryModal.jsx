import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MODULES, USER_TYPES } from '../constants/cmsContract';
import { useAuth } from '../context/AuthContext';
import { useRights } from '../context/UserRightsContext';
import LoadingSpinner from './LoadingSpinner';
import {
  addPriceHistory,
  getPriceHistory,
  updatePriceHistory,
} from '../services/productService';
import { useCanViewAuditStamp } from '../utils/auditStampVisibility';
import { formatCurrency } from '../utils/reportExport';

const PRODUCT_ADD_RIGHT_CODES = ['PROD_ADD', 'PRICE_ADD', 'CAN_ADD', 'can_add'];
const PRODUCT_EDIT_RIGHT_CODES = [
  'PROD_EDIT',
  'PRICE_EDIT',
  'CAN_EDIT',
  'can_edit',
];

function isTruthyRightValue(value) {
  return value === true || Number(value) === 1;
}

function hasExplicitProductRight(source, rightCodes, nestedKey) {
  if (!source) {
    return false;
  }

  if (
    typeof source.hasRight === 'function' &&
    rightCodes.some((code) => Boolean(source.hasRight(code)))
  ) {
    return true;
  }

  if (source.rights && typeof source.rights === 'object') {
    if (rightCodes.some((code) => isTruthyRightValue(source.rights[code]))) {
      return true;
    }

    const moduleRights = source.rights[MODULES.PROD] ?? source.rights.products;
    if (
      moduleRights &&
      typeof moduleRights === 'object' &&
      isTruthyRightValue(moduleRights[nestedKey])
    ) {
      return true;
    }
  }

  return false;
}

function useSafeAuth() {
  try {
    return { ...useAuth(), hasAuthContext: true };
  } catch (err) {
    if (err instanceof Error && /AuthProvider/i.test(err.message)) {
      return {
        profile: null,
        hasRight: undefined,
        isSuperAdmin: false,
        hasAuthContext: false,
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

export function resolvePricePermissions({
  canAdd,
  canEdit,
  auth,
  rightsContext,
} = {}) {
  const hasExplicitAdd = typeof canAdd === 'boolean';
  const hasExplicitEdit = typeof canEdit === 'boolean';

  if (hasExplicitAdd && hasExplicitEdit) {
    return { canAddPrices: canAdd, canEditPrices: canEdit };
  }
  if (hasExplicitEdit && !hasExplicitAdd) {
    return { canAddPrices: canEdit, canEditPrices: canEdit };
  }

  if (!auth?.hasAuthContext && !rightsContext) {
    return {
      canAddPrices: hasExplicitAdd ? canAdd : false,
      canEditPrices: false,
    };
  }

  const isSuperAdmin =
    rightsContext && typeof rightsContext.isSuperAdmin === 'boolean'
      ? rightsContext.isSuperAdmin
      : Boolean(
          auth?.isSuperAdmin ||
            auth?.profile?.user_type === USER_TYPES.SUPERADMIN
        );

  if (isSuperAdmin) {
    return {
      canAddPrices: hasExplicitAdd ? canAdd : true,
      canEditPrices: true,
    };
  }

  const permissionSource = rightsContext || auth;
  return {
    canAddPrices: hasExplicitAdd
      ? canAdd
      : hasExplicitProductRight(
          permissionSource,
          PRODUCT_ADD_RIGHT_CODES,
          'can_add'
        ),
    canEditPrices: hasExplicitProductRight(
      permissionSource,
      PRODUCT_EDIT_RIGHT_CODES,
      'can_edit'
    ),
  };
}

export function usePricePermissions({ canAdd, canEdit } = {}) {
  const auth = useSafeAuth();
  const rightsContext = useSafeRights();
  return resolvePricePermissions({ canAdd, canEdit, auth, rightsContext });
}

/**
 * Modal displaying historical effective dates, unit prices, and audit stamps
 * for a product ordered newest first, with add/edit mutations on pricehist
 * restricted to SUPERADMIN or users with explicit Products add/edit rights.
 */
export function PriceHistoryModal({
  isOpen = false,
  prodcode = null,
  product = null,
  canAdd,
  canEdit,
  onClose,
  onPriceUpdated,
}) {
  const { canAddPrices, canEditPrices } = usePricePermissions({
    canAdd,
    canEdit,
  });
  const canManagePrices = canAddPrices || canEditPrices;
  const canViewAuditStamp = useCanViewAuditStamp();

  const resolvedProdcode =
    (typeof prodcode === 'string' && prodcode.trim()) ||
    (typeof product?.prodcode === 'string' && product.prodcode.trim()) ||
    '';

  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [newEffdate, setNewEffdate] = useState('');
  const [newUnitprice, setNewUnitprice] = useState('');
  const [addSubmitting, setAddSubmitting] = useState(false);

  const [editingEffdate, setEditingEffdate] = useState(null);
  const [editUnitprice, setEditUnitprice] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);

  const [mutationError, setMutationError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const requestIdRef = useRef(0);

  const handleClose = useCallback(() => {
    if (addSubmitting || editSubmitting) {
      return;
    }
    onClose?.();
  }, [addSubmitting, editSubmitting, onClose]);

  const loadHistory = useCallback(() => {
    if (!resolvedProdcode) {
      return;
    }

    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError('');

    Promise.resolve(getPriceHistory(resolvedProdcode))
      .then((result) => {
        if (requestId !== requestIdRef.current) {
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
        if (requestId !== requestIdRef.current) {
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
  }, [resolvedProdcode]);

  useEffect(() => {
    if (!isOpen || !resolvedProdcode) {
      setEntries([]);
      setError('');
      setLoading(false);
      setNewEffdate('');
      setNewUnitprice('');
      setEditingEffdate(null);
      setEditUnitprice('');
      setMutationError('');
      setStatusMessage('');
      return undefined;
    }

    setNewEffdate('');
    setNewUnitprice('');
    setEditingEffdate(null);
    setEditUnitprice('');
    setMutationError('');
    setStatusMessage('');
    loadHistory();

    return () => {
      requestIdRef.current += 1;
    };
  }, [isOpen, resolvedProdcode, loadHistory]);

  useEffect(() => {
    if (!isOpen || !resolvedProdcode) {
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
  }, [isOpen, resolvedProdcode, handleClose]);

  const sortedEntries = useMemo(() => {
    return [...entries].sort((a, b) =>
      String(b?.effdate || '').localeCompare(String(a?.effdate || ''))
    );
  }, [entries]);

  const handleAddSubmit = async (event) => {
    event.preventDefault();
    if (!canAddPrices || addSubmitting || editSubmitting) {
      return;
    }

    const cleanDate = newEffdate.trim();
    const parsedPrice = Number(newUnitprice);

    if (!cleanDate) {
      setMutationError('Effective date is required.');
      setStatusMessage('');
      return;
    }
    if (
      newUnitprice.trim() === '' ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice <= 0
    ) {
      setMutationError('Unit price must be greater than 0.');
      setStatusMessage('');
      return;
    }

    setAddSubmitting(true);
    setMutationError('');
    setStatusMessage('');

    try {
      const result = await addPriceHistory({
        prodcode: resolvedProdcode,
        effdate: cleanDate,
        unitprice: parsedPrice,
      });

      if (result?.error) {
        setMutationError(
          result.error.message || 'Unable to add price history entry.'
        );
        setAddSubmitting(false);
        return;
      }

      const inserted = result?.data ?? {
        prodcode: resolvedProdcode,
        effdate: cleanDate,
        unitprice: Math.round((parsedPrice + Number.EPSILON) * 100) / 100,
        stamp: null,
      };

      setEntries((prev) => {
        const filtered = prev.filter(
          (item) => item.effdate !== inserted.effdate
        );
        return [inserted, ...filtered];
      });
      setNewEffdate('');
      setNewUnitprice('');
      setAddSubmitting(false);
      setStatusMessage(
        `Added price ${formatCurrency(inserted.unitprice)} effective ${inserted.effdate}.`
      );
      onPriceUpdated?.(inserted);
    } catch (err) {
      setMutationError(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to add price history entry.'
      );
      setAddSubmitting(false);
    }
  };

  const handleStartEdit = (entry) => {
    if (!canEditPrices || addSubmitting || editSubmitting) {
      return;
    }
    setMutationError('');
    setStatusMessage('');
    setEditingEffdate(entry.effdate);
    setEditUnitprice(
      entry.unitprice !== null &&
        entry.unitprice !== undefined &&
        Number.isFinite(Number(entry.unitprice))
        ? Number(entry.unitprice).toFixed(2)
        : ''
    );
  };

  const handleCancelEdit = () => {
    if (editSubmitting) {
      return;
    }
    setEditingEffdate(null);
    setEditUnitprice('');
    setMutationError('');
  };

  const handleSaveEdit = async (effdate) => {
    if (!canEditPrices || editSubmitting || addSubmitting) {
      return;
    }

    const parsedPrice = Number(editUnitprice);
    if (
      editUnitprice.trim() === '' ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice <= 0
    ) {
      setMutationError('Unit price must be greater than 0.');
      setStatusMessage('');
      return;
    }

    setEditSubmitting(true);
    setMutationError('');
    setStatusMessage('');

    try {
      const result = await updatePriceHistory({
        prodcode: resolvedProdcode,
        effdate,
        unitprice: parsedPrice,
      });

      if (result?.error) {
        setMutationError(
          result.error.message || 'Unable to update price history entry.'
        );
        setEditSubmitting(false);
        return;
      }

      const updated = result?.data ?? {
        prodcode: resolvedProdcode,
        effdate,
        unitprice: Math.round((parsedPrice + Number.EPSILON) * 100) / 100,
        stamp: null,
      };

      setEntries((prev) =>
        prev.map((item) =>
          item.effdate === effdate ? { ...item, ...updated } : item
        )
      );
      setEditingEffdate(null);
      setEditUnitprice('');
      setEditSubmitting(false);
      setStatusMessage(
        `Updated price for ${effdate} to ${formatCurrency(updated.unitprice)}.`
      );
      onPriceUpdated?.(updated);
    } catch (err) {
      setMutationError(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to update price history entry.'
      );
      setEditSubmitting(false);
    }
  };

  if (!isOpen || !resolvedProdcode) {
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
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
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
              {resolvedProdcode}
            </span>
          </div>

          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
              canManagePrices
                ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                : 'border-slate-200 bg-slate-100 text-slate-600'
            }`}
          >
            {canManagePrices ? 'Price Management' : 'Read-Only'}
          </span>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <dl className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-3">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Product Code
              </dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-slate-900">
                {resolvedProdcode}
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

          {statusMessage && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
            >
              {statusMessage}
            </div>
          )}

          {mutationError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {mutationError}
            </div>
          )}

          {canAddPrices && (
            <form
              onSubmit={handleAddSubmit}
              noValidate
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-4"
            >
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Add New Price Entry
              </h4>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
                <div>
                  <label
                    htmlFor="new-price-effdate"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Effective Date
                  </label>
                  <input
                    id="new-price-effdate"
                    type="date"
                    aria-label="Effective Date"
                    value={newEffdate}
                    onChange={(event) => setNewEffdate(event.target.value)}
                    disabled={addSubmitting || editSubmitting}
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-price-unitprice"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Unit Price (PHP)
                  </label>
                  <input
                    id="new-price-unitprice"
                    type="number"
                    step="0.01"
                    min="0.01"
                    aria-label="Unit Price"
                    placeholder="e.g. 499.00"
                    value={newUnitprice}
                    onChange={(event) => setNewUnitprice(event.target.value)}
                    disabled={addSubmitting || editSubmitting}
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 shadow-xs focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                  />
                </div>
                <div>
                  <button
                    type="submit"
                    disabled={addSubmitting || editSubmitting}
                    className="inline-flex w-full items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {addSubmitting ? 'Adding...' : 'Add Price'}
                  </button>
                </div>
              </div>
            </form>
          )}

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
                    {canViewAuditStamp && (
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">
                        Audit Stamp
                      </th>
                    )}
                    {canEditPrices && (
                      <th
                        scope="col"
                        className="px-4 py-3 text-right whitespace-nowrap"
                      >
                        Actions
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {sortedEntries.map((entry, index) => {
                    const isEditingRow =
                      canEditPrices && editingEffdate === entry.effdate;

                    return (
                      <tr
                        key={`${entry.prodcode || resolvedProdcode}-${entry.effdate || index}`}
                      >
                        <td className="px-4 py-3 text-slate-900 whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <span className="font-mono text-xs font-medium text-slate-900">
                              {entry.effdate || '—'}
                            </span>
                            {index === 0 && (
                              <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                Current
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {isEditingRow ? (
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              aria-label={`Edit unit price for ${entry.effdate}`}
                              value={editUnitprice}
                              onChange={(event) =>
                                setEditUnitprice(event.target.value)
                              }
                              disabled={editSubmitting}
                              className="w-28 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-right font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                            />
                          ) : (
                            formatCurrency(entry.unitprice)
                          )}
                        </td>
                        {canViewAuditStamp && (
                          <td className="px-4 py-3 font-mono text-xs text-slate-500">
                            {entry.stamp || '—'}
                          </td>
                        )}
                        {canEditPrices && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {isEditingRow ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleSaveEdit(entry.effdate)}
                                  disabled={editSubmitting}
                                  className="inline-flex items-center rounded-md bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  {editSubmitting ? 'Saving...' : 'Save'}
                                </button>
                                <button
                                  type="button"
                                  onClick={handleCancelEdit}
                                  disabled={editSubmitting}
                                  className="inline-flex items-center rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleStartEdit(entry)}
                                aria-label={`Edit price for ${entry.effdate}`}
                                disabled={addSubmitting || editSubmitting}
                                className="inline-flex items-center rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Edit
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={handleClose}
            disabled={addSubmitting || editSubmitting}
            className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export default PriceHistoryModal;
