import { useCallback, useEffect, useState } from 'react';
import { PAY_TERMS } from '../../constants/cmsContract';
import { useAuth } from '../../context/AuthContext';
import { createCustomer, updateCustomer } from '../../services/customerService';

const MAX_CUSTNO_LENGTH = 5;
const MAX_CUSTNAME_LENGTH = 20;
const MAX_ADDRESS_LENGTH = 50;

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

function normalizeTrimmed(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function resolveActorUsername(auth, explicitActor) {
  return (
    normalizeTrimmed(explicitActor) ||
    normalizeTrimmed(auth?.profile?.username) ||
    normalizeTrimmed(auth?.profile?.email) ||
    normalizeTrimmed(auth?.user?.email) ||
    'system'
  );
}

function getInitialPayterm(customer) {
  const rawPayterm = normalizeTrimmed(customer?.payterm ?? '').toUpperCase();
  if (PAY_TERMS.includes(rawPayterm)) {
    return rawPayterm;
  }
  return PAY_TERMS[0];
}

function validateCustomerForm({ isEdit, custno, custname, address, payterm }) {
  const errors = {};

  if (!isEdit) {
    const cleanCustno = normalizeTrimmed(custno);
    if (!cleanCustno) {
      errors.custno = 'Customer number (custno) is required.';
    } else if (cleanCustno.length > MAX_CUSTNO_LENGTH) {
      errors.custno = `Customer number (custno) must be ${MAX_CUSTNO_LENGTH} characters or fewer.`;
    }
  }

  const cleanCustname = normalizeTrimmed(custname);
  if (!cleanCustname) {
    errors.custname = 'Customer name (custname) is required.';
  } else if (cleanCustname.length > MAX_CUSTNAME_LENGTH) {
    errors.custname = `Customer name (custname) must be ${MAX_CUSTNAME_LENGTH} characters or fewer.`;
  }

  const cleanAddress = normalizeTrimmed(address);
  if (cleanAddress.length > MAX_ADDRESS_LENGTH) {
    errors.address = `Address must be ${MAX_ADDRESS_LENGTH} characters or fewer.`;
  }

  const cleanPayterm = normalizeTrimmed(payterm).toUpperCase();
  if (!cleanPayterm || !PAY_TERMS.includes(cleanPayterm)) {
    errors.payterm = `Payment term (payterm) must be one of: ${PAY_TERMS.join(', ')}.`;
  }

  return {
    errors,
    values: {
      custno: normalizeTrimmed(custno),
      custname: cleanCustname,
      address: cleanAddress,
      payterm: cleanPayterm,
    },
  };
}

/**
 * Reusable modal for creating a new customer or editing an existing customer.
 */
export function CustomerFormModal({
  isOpen = false,
  mode,
  customer = null,
  actorUsername,
  onClose,
  onSuccess,
}) {
  const auth = useSafeAuth();
  const resolvedMode =
    mode === 'edit' || (mode !== 'create' && Boolean(customer))
      ? 'edit'
      : 'create';
  const isEdit = resolvedMode === 'edit';
  const resolvedActor = resolveActorUsername(auth, actorUsername);

  const [custno, setCustno] = useState('');
  const [custname, setCustname] = useState('');
  const [address, setAddress] = useState('');
  const [payterm, setPayterm] = useState(PAY_TERMS[0]);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setCustno(isEdit ? normalizeTrimmed(customer?.custno ?? '') : '');
    setCustname(isEdit ? normalizeTrimmed(customer?.custname ?? '') : '');
    setAddress(isEdit ? normalizeTrimmed(customer?.address ?? '') : '');
    setPayterm(isEdit ? getInitialPayterm(customer) : PAY_TERMS[0]);
    setFieldErrors({});
    setSubmitError('');
    setSubmitting(false);
  }, [isOpen, isEdit, customer]);

  const handleClose = useCallback(() => {
    if (submitting) {
      return;
    }
    onClose?.();
  }, [submitting, onClose]);

  useEffect(() => {
    if (!isOpen) {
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
  }, [isOpen, handleClose]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) {
      return;
    }

    const { errors, values } = validateCustomerForm({
      isEdit,
      custno,
      custname,
      address,
      payterm,
    });

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setSubmitError('');
      return;
    }

    setFieldErrors({});
    setSubmitError('');
    setSubmitting(true);

    try {
      const targetCustno = normalizeTrimmed(customer?.custno ?? values.custno);
      const result = isEdit
        ? await updateCustomer(
            targetCustno,
            {
              custname: values.custname,
              address: values.address,
              payterm: values.payterm,
            },
            resolvedActor
          )
        : await createCustomer(
            {
              custno: values.custno,
              custname: values.custname,
              address: values.address,
              payterm: values.payterm,
            },
            resolvedActor
          );

      if (result?.error) {
        setSubmitError(
          result.error.message ||
            (isEdit
              ? 'Unable to update customer.'
              : 'Unable to create customer.')
        );
        setSubmitting(false);
        return;
      }

      setSubmitting(false);
      onSuccess?.(result?.data ?? null);
      onClose?.();
    } catch (err) {
      setSubmitError(
        err instanceof Error && err.message
          ? err.message
          : isEdit
            ? 'Unable to update customer.'
            : 'Unable to create customer.'
      );
      setSubmitting(false);
    }
  };

  if (!isOpen) {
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
        aria-labelledby="customer-form-modal-title"
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h3
              id="customer-form-modal-title"
              className="text-lg font-semibold text-slate-900"
            >
              {isEdit ? 'Edit Customer' : 'Add Customer'}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {isEdit
                ? 'Update customer profile details and payment term.'
                : 'Create a new customer record in the directory.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            aria-label="Close modal"
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            &times;
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            >
              {submitError}
            </div>
          )}

          <div>
            <label
              htmlFor="customer-custno"
              className="block text-sm font-medium text-slate-700"
            >
              Customer No
            </label>
            <input
              id="customer-custno"
              name="custno"
              type="text"
              value={custno}
              onChange={(event) => {
                setCustno(event.target.value);
                if (fieldErrors.custno) {
                  setFieldErrors((prev) => ({ ...prev, custno: '' }));
                }
              }}
              readOnly={isEdit}
              disabled={isEdit || submitting}
              aria-invalid={fieldErrors.custno ? 'true' : undefined}
              aria-describedby={
                fieldErrors.custno ? 'customer-custno-error' : undefined
              }
              placeholder="e.g. C0100"
              className={`mt-1 block w-full rounded-lg border px-3 py-2 font-mono text-sm shadow-xs focus:outline-none focus:ring-2 ${
                isEdit
                  ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500'
                  : fieldErrors.custno
                    ? 'border-red-300 bg-white text-slate-900 focus:border-red-500 focus:ring-red-500/20'
                    : 'border-slate-300 bg-white text-slate-900 focus:border-slate-900 focus:ring-slate-900/15'
              }`}
            />
            {fieldErrors.custno && (
              <p
                id="customer-custno-error"
                className="mt-1 text-xs font-medium text-red-600"
              >
                {fieldErrors.custno}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="customer-custname"
              className="block text-sm font-medium text-slate-700"
            >
              Customer Name
            </label>
            <input
              id="customer-custname"
              name="custname"
              type="text"
              value={custname}
              onChange={(event) => {
                setCustname(event.target.value);
                if (fieldErrors.custname) {
                  setFieldErrors((prev) => ({ ...prev, custname: '' }));
                }
              }}
              disabled={submitting}
              aria-invalid={fieldErrors.custname ? 'true' : undefined}
              aria-describedby={
                fieldErrors.custname ? 'customer-custname-error' : undefined
              }
              placeholder="e.g. Acme Trading"
              className={`mt-1 block w-full rounded-lg border px-3 py-2 text-sm shadow-xs focus:outline-none focus:ring-2 ${
                fieldErrors.custname
                  ? 'border-red-300 bg-white text-slate-900 focus:border-red-500 focus:ring-red-500/20'
                  : 'border-slate-300 bg-white text-slate-900 focus:border-slate-900 focus:ring-slate-900/15'
              }`}
            />
            {fieldErrors.custname && (
              <p
                id="customer-custname-error"
                className="mt-1 text-xs font-medium text-red-600"
              >
                {fieldErrors.custname}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="customer-address"
              className="block text-sm font-medium text-slate-700"
            >
              Address
            </label>
            <input
              id="customer-address"
              name="address"
              type="text"
              value={address}
              onChange={(event) => {
                setAddress(event.target.value);
                if (fieldErrors.address) {
                  setFieldErrors((prev) => ({ ...prev, address: '' }));
                }
              }}
              disabled={submitting}
              aria-invalid={fieldErrors.address ? 'true' : undefined}
              aria-describedby={
                fieldErrors.address ? 'customer-address-error' : undefined
              }
              placeholder="e.g. 123 Rizal Ave, Manila"
              className={`mt-1 block w-full rounded-lg border px-3 py-2 text-sm shadow-xs focus:outline-none focus:ring-2 ${
                fieldErrors.address
                  ? 'border-red-300 bg-white text-slate-900 focus:border-red-500 focus:ring-red-500/20'
                  : 'border-slate-300 bg-white text-slate-900 focus:border-slate-900 focus:ring-slate-900/15'
              }`}
            />
            {fieldErrors.address && (
              <p
                id="customer-address-error"
                className="mt-1 text-xs font-medium text-red-600"
              >
                {fieldErrors.address}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="customer-payterm"
              className="block text-sm font-medium text-slate-700"
            >
              Payment Term
            </label>
            <select
              id="customer-payterm"
              name="payterm"
              value={payterm}
              onChange={(event) => {
                setPayterm(event.target.value);
                if (fieldErrors.payterm) {
                  setFieldErrors((prev) => ({ ...prev, payterm: '' }));
                }
              }}
              disabled={submitting}
              aria-invalid={fieldErrors.payterm ? 'true' : undefined}
              aria-describedby={
                fieldErrors.payterm ? 'customer-payterm-error' : undefined
              }
              className={`mt-1 block w-full rounded-lg border px-3 py-2 text-sm shadow-xs focus:outline-none focus:ring-2 ${
                fieldErrors.payterm
                  ? 'border-red-300 bg-white text-slate-900 focus:border-red-500 focus:ring-red-500/20'
                  : 'border-slate-300 bg-white text-slate-900 focus:border-slate-900 focus:ring-slate-900/15'
              }`}
            >
              {PAY_TERMS.map((term) => (
                <option key={term} value={term}>
                  {term}
                </option>
              ))}
            </select>
            {fieldErrors.payterm && (
              <p
                id="customer-payterm-error"
                className="mt-1 text-xs font-medium text-red-600"
              >
                {fieldErrors.payterm}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? isEdit
                  ? 'Saving...'
                  : 'Creating...'
                : isEdit
                  ? 'Save Changes'
                  : 'Create Customer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/**
 * Confirmation dialog for soft-deleting or restoring a customer record.
 */
export function CustomerActionConfirmModal({
  isOpen = false,
  action,
  customer = null,
  loading = false,
  error = '',
  onCancel,
  onConfirm,
}) {
  const handleCancel = useCallback(() => {
    if (loading) {
      return;
    }
    onCancel?.();
  }, [loading, onCancel]);

  useEffect(() => {
    if (!isOpen || !customer) {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        handleCancel();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, customer, handleCancel]);

  if (!isOpen || !customer) {
    return null;
  }

  const isDelete = action === 'DELETE';
  const displayName = customer.custname || customer.custno;
  const isChildRecordBlock = /active related record/i.test(error || '');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleCancel();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-confirm-modal-title"
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4">
          <h3
            id="customer-confirm-modal-title"
            className="text-lg font-semibold text-slate-900"
          >
            {isDelete ? 'Soft Delete Customer' : 'Restore Customer'}
          </h3>
          <button
            type="button"
            onClick={handleCancel}
            disabled={loading}
            aria-label="Close confirmation dialog"
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            &times;
          </button>
        </div>

        <p className="mt-2 text-sm text-slate-600">
          {isDelete
            ? `Are you sure you want to soft-delete ${displayName} (${customer.custno})? The customer record will be marked Deleted (is_deleted = true) and can be restored later by an administrator.`
            : `Are you sure you want to restore ${displayName} (${customer.custno}) to Active status (is_deleted = false)?`}
        </p>

        {error && (
          <div
            role="alert"
            className={`mt-4 rounded-lg border px-3 py-2 text-sm ${
              isChildRecordBlock
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            {isChildRecordBlock && (
              <p className="font-semibold">
                Cannot Delete Customer — Active Related Records
              </p>
            )}
            <p className={isChildRecordBlock ? 'mt-0.5' : undefined}>{error}</p>
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleCancel}
            disabled={loading}
            className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm?.()}
            disabled={loading}
            className={`inline-flex items-center rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-xs transition disabled:cursor-not-allowed disabled:opacity-60 ${
              isDelete
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {loading
              ? isDelete
                ? 'Deleting...'
                : 'Restoring...'
              : isDelete
                ? 'Confirm Delete'
                : 'Confirm Restore'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default CustomerFormModal;
