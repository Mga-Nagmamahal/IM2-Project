import { Link, Navigate, Outlet, useInRouterContext } from 'react-router-dom';
import { RIGHTS, ROUTES, USER_TYPES } from '../constants/cmsContract';
import { useAuth } from '../context/AuthContext';
import { useRights } from '../context/UserRightsContext';
import LoadingSpinner from './LoadingSpinner';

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

/**
 * Right-based authorization gate reading dynamic rights from useRights() when mounted
 * inside UserRightsProvider, with a safe fallback to useAuth() for isolated unit tests.
 */
export function RightGate({
  rightCode,
  right,
  fallback = null,
  redirectTo = null,
  children,
}) {
  const rightsContext = useSafeRights();
  const auth = useSafeAuth();
  const inRouter = useInRouterContext();
  const requiredRight = rightCode ?? right;

  const hasRightsContext = Boolean(rightsContext);
  const loading = Boolean(
    hasRightsContext ? rightsContext.loading || auth.loading : auth.loading
  );

  if (loading) {
    return (
      <div className="flex min-h-[12rem] items-center justify-center rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <LoadingSpinner label="Checking permissions..." />
      </div>
    );
  }

  const resolvedIsSuperAdmin = hasRightsContext
    ? typeof rightsContext.isSuperAdmin === 'boolean'
      ? rightsContext.isSuperAdmin
      : auth.profile?.user_type === USER_TYPES.SUPERADMIN
    : typeof auth.isSuperAdmin === 'boolean'
      ? auth.isSuperAdmin
      : auth.profile?.user_type === USER_TYPES.SUPERADMIN;

  const activeHasRight = hasRightsContext ? rightsContext.hasRight : auth.hasRight;
  const activeRights = hasRightsContext ? rightsContext.rights : auth.rights;

  let isAuthorized = false;
  if (resolvedIsSuperAdmin) {
    isAuthorized = true;
  } else if (!requiredRight) {
    isAuthorized = false;
  } else if (typeof activeHasRight === 'function') {
    isAuthorized = Boolean(activeHasRight(requiredRight));
  } else if (activeRights && typeof activeRights === 'object') {
    isAuthorized = Boolean(activeRights[requiredRight]);
  } else if (!hasRightsContext && auth.profile?.user_type === USER_TYPES.ADMIN) {
    isAuthorized = DEFAULT_ADMIN_RIGHTS.has(requiredRight);
  } else if (!hasRightsContext && auth.profile?.user_type === USER_TYPES.USER) {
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
