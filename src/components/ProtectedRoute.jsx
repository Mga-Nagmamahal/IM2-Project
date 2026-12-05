import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { RECORD_STATUS, ROUTES } from '../constants/cmsContract';
import { useAuth } from '../context/AuthContext';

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
 * Route guard enforcing authentication and active account status via useAuth(),
 * with an optional boolean isAuthenticated prop override for isolated tests.
 */
export function ProtectedRoute({
  isAuthenticated: isAuthenticatedOverride,
  redirectTo = ROUTES.LOGIN,
  children,
}) {
  const location = useLocation();
  const auth = useSafeAuth();
  const hasOverride = typeof isAuthenticatedOverride === 'boolean';

  if (hasOverride) {
    if (!isAuthenticatedOverride) {
      return <Navigate to={redirectTo} state={{ from: location }} replace />;
    }
    return children ?? <Outlet />;
  }

  const { isAuthenticated, isActive, loading, profile } = auth;

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-8 text-slate-900">
        <div
          role="status"
          aria-live="polite"
          className="flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm"
        >
          <LoadingSpinner />
          <p className="text-sm font-medium text-slate-700">
            Checking authentication...
          </p>
        </div>
      </main>
    );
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

  return children ?? <Outlet />;
}

export default ProtectedRoute;
