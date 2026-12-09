import { Navigate, Outlet, useLocation } from 'react-router-dom';
import {
  RECORD_STATUS,
  RIGHTS,
  ROUTES,
  USER_TYPES,
} from '../constants/cmsContract';
import { useAuth } from '../context/AuthContext';
import { useRights } from '../context/UserRightsContext';

const VALID_USER_TYPES = new Set(Object.values(USER_TYPES));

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

function resolveUserType(auth) {
  const profileType = auth?.profile?.user_type;
  if (typeof profileType === 'string' && VALID_USER_TYPES.has(profileType)) {
    return profileType;
  }
  if (auth?.isSuperAdmin === true) {
    return USER_TYPES.SUPERADMIN;
  }
  return null;
}

function useSafeAuth() {
  try {
    return useAuth();
  } catch (err) {
    if (err instanceof Error && /AuthProvider/i.test(err.message)) {
      return {
        isAuthenticated: false,
        isActive: false,
        loading: false,
        profile: null,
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

function resolveIsSuperAdmin(auth, rightsContext) {
  if (rightsContext) {
    if (typeof rightsContext.isSuperAdmin === 'boolean') {
      return rightsContext.isSuperAdmin;
    }
    return auth?.profile?.user_type === USER_TYPES.SUPERADMIN;
  }
  if (typeof auth?.isSuperAdmin === 'boolean') {
    return auth.isSuperAdmin;
  }
  return auth?.profile?.user_type === USER_TYPES.SUPERADMIN;
}

function resolveHasRight(auth, rightsContext, rightCode) {
  if (resolveIsSuperAdmin(auth, rightsContext)) {
    return true;
  }
  if (!rightCode) {
    return false;
  }
  if (rightsContext) {
    if (typeof rightsContext.hasRight === 'function') {
      return Boolean(rightsContext.hasRight(rightCode));
    }
    if (rightsContext.rights && typeof rightsContext.rights === 'object') {
      return Number(rightsContext.rights[rightCode]) === 1;
    }
    return false;
  }
  if (typeof auth?.hasRight === 'function') {
    return Boolean(auth.hasRight(rightCode));
  }
  if (auth?.rights && typeof auth.rights === 'object') {
    return (
      Number(auth.rights[rightCode]) === 1 || auth.rights[rightCode] === true
    );
  }
  if (auth?.profile?.user_type === USER_TYPES.ADMIN) {
    return DEFAULT_ADMIN_RIGHTS.has(rightCode);
  }
  if (auth?.profile?.user_type === USER_TYPES.USER) {
    return DEFAULT_USER_RIGHTS.has(rightCode);
  }
  return false;
}

function LoadingSpinner() {
  return (
    <svg
      className="h-8 w-8 animate-spin text-slate-900"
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
 * Route guard enforcing authentication, active account status, optional
 * allowedRoles restriction, and optional requiredRight enforcement via
 * useAuth()/useRights(), with an optional boolean isAuthenticated prop override
 * for isolated tests.
 */
export function ProtectedRoute({
  isAuthenticated: isAuthenticatedOverride,
  redirectTo = ROUTES.LOGIN,
  allowedRoles,
  roleRedirectTo = ROUTES.CUSTOMERS,
  requiredRight,
  rightRedirectTo = ROUTES.CUSTOMERS,
  children,
}) {
  const location = useLocation();
  const auth = useSafeAuth();
  const rightsContext = useSafeRights();
  const hasOverride = typeof isAuthenticatedOverride === 'boolean';
  const hasRoleRestriction =
    Array.isArray(allowedRoles) && allowedRoles.length > 0;
  const hasRightRestriction =
    typeof requiredRight === 'string' && requiredRight.trim().length > 0;

  const renderLoadingCard = (message) => (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-8 text-slate-900">
      <div
        role="status"
        aria-live="polite"
        className="flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm"
      >
        <LoadingSpinner />
        <p className="text-sm font-medium text-slate-700">{message}</p>
      </div>
    </main>
  );

  if (hasOverride) {
    if (!isAuthenticatedOverride) {
      return <Navigate to={redirectTo} state={{ from: location }} replace />;
    }
    if (hasRoleRestriction) {
      const userType = resolveUserType(auth);
      if (!userType || !allowedRoles.includes(userType)) {
        return (
          <Navigate to={roleRedirectTo} state={{ from: location }} replace />
        );
      }
    }
    if (hasRightRestriction) {
      if (rightsContext?.loading) {
        return renderLoadingCard('Checking permissions...');
      }
      if (!resolveHasRight(auth, rightsContext, requiredRight)) {
        return (
          <Navigate to={rightRedirectTo} state={{ from: location }} replace />
        );
      }
    }
    return children ?? <Outlet />;
  }

  const { isAuthenticated, isActive, loading, profile } = auth;

  if (loading) {
    return renderLoadingCard('Checking authentication...');
  }

  const resolvedIsActive =
    typeof isActive === 'boolean'
      ? isActive
      : typeof profile?.record_status === 'string'
        ? profile.record_status === RECORD_STATUS.ACTIVE
        : Boolean(isAuthenticated);

  if (!isAuthenticated || !resolvedIsActive) {
    return <Navigate to={redirectTo} state={{ from: location }} replace />;
  }

  if (hasRoleRestriction) {
    const userType = resolveUserType(auth);
    if (!userType || !allowedRoles.includes(userType)) {
      return (
        <Navigate to={roleRedirectTo} state={{ from: location }} replace />
      );
    }
  }

  if (hasRightRestriction) {
    if (rightsContext?.loading) {
      return renderLoadingCard('Checking permissions...');
    }
    if (!resolveHasRight(auth, rightsContext, requiredRight)) {
      return (
        <Navigate to={rightRedirectTo} state={{ from: location }} replace />
      );
    }
  }

  return children ?? <Outlet />;
}

export default ProtectedRoute;
