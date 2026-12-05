import { Link, Navigate, Outlet, useInRouterContext } from 'react-router-dom';
import { RIGHTS, ROUTES, USER_TYPES } from '../constants/cmsContract';
import { useAuth } from '../context/AuthContext';

const DEFAULT_USER_RIGHTS = new Set([
  RIGHTS.CUST_VIEW,
  RIGHTS.SALES_VIEW,
  RIGHTS.SD_VIEW,
  RIGHTS.PROD_VIEW,
  RIGHTS.PRICE_VIEW,
]);

const DEFAULT_ADMIN_RIGHTS = new Set([
  ...DEFAULT_USER_RIGHTS,
  RIGHTS.CUST_ADD,
  RIGHTS.CUST_EDIT,
  RIGHTS.CUST_DEL,
  RIGHTS.ADM_USER,
]);

function useSafeAuth() {
  try {
    return useAuth();
  } catch (err) {
    if (err instanceof Error && /AuthProvider/i.test(err.message)) {
      return {
        hasRight: undefined,
        isSuperAdmin: false,
        loading: false,
        profile: null,
        rights: null,
      };
    }
    throw err;
  }
}

function LoadingSpinner() {
  return (
    <svg
      className="h-6 w-6 animate-spin text-slate-900"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4Z"
      />
    </svg>
  );
}

/**
 * Right-based authorization gate reading hasRight(rightCode) and isSuperAdmin from useAuth().
 */
export function RightGate({
  rightCode,
  right,
  fallback = null,
  redirectTo = null,
  children,
}) {
  const { hasRight, isSuperAdmin, loading, profile, rights } = useSafeAuth();
  const inRouter = useInRouterContext();
  const requiredRight = rightCode ?? right;

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-[12rem] items-center justify-center rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="flex flex-col items-center gap-3 text-center">
          <LoadingSpinner />
          <p className="text-sm font-medium text-slate-700">
            Checking permissions...
          </p>
        </div>
      </div>
    );
  }

  const resolvedIsSuperAdmin =
    typeof isSuperAdmin === 'boolean'
      ? isSuperAdmin
      : profile?.user_type === USER_TYPES.SUPERADMIN;

  let isAuthorized = false;
  if (resolvedIsSuperAdmin) {
    isAuthorized = true;
  } else if (!requiredRight) {
    isAuthorized = false;
  } else if (typeof hasRight === 'function') {
    isAuthorized = Boolean(hasRight(requiredRight));
  } else if (rights && typeof rights === 'object') {
    isAuthorized = Boolean(rights[requiredRight]);
  } else if (profile?.user_type === USER_TYPES.ADMIN) {
    isAuthorized = DEFAULT_ADMIN_RIGHTS.has(requiredRight);
  } else if (profile?.user_type === USER_TYPES.USER) {
    isAuthorized = DEFAULT_USER_RIGHTS.has(requiredRight);
  }

  if (isAuthorized) {
    return children ?? <Outlet />;
  }

  if (redirectTo && inRouter) {
    return <Navigate to={redirectTo} replace />;
  }

  if (fallback !== null && fallback !== undefined) {
    return fallback;
  }

  return (
    <section
      role="alert"
      aria-labelledby="access-denied-heading"
      className="mx-auto max-w-lg rounded-xl border border-red-200 bg-white p-6 shadow-sm"
    >
      <p className="text-xs font-semibold uppercase tracking-wider text-red-600">
        403 Forbidden
      </p>
      <h2
        id="access-denied-heading"
        className="mt-1 text-lg font-semibold text-slate-900"
      >
        Access Denied
      </h2>
      <p className="mt-2 text-sm text-slate-600">
        You do not have permission to access this resource.
      </p>
      {inRouter && (
        <div className="mt-5">
          <Link
            to={ROUTES.CUSTOMERS}
            className="inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2"
          >
            Return to Customers
          </Link>
        </div>
      )}
    </section>
  );
}

export default RightGate;
