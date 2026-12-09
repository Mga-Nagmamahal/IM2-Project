import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ROUTES, USER_TYPES } from '../constants/cmsContract';
import { useAuth } from '../context/AuthContext';

function useSafeAuth() {
  try {
    return useAuth();
  } catch (err) {
    if (err instanceof Error && /AuthProvider/i.test(err.message)) {
      return {
        user: null,
        profile: null,
        signOut: async () => ({ error: null }),
      };
    }
    throw err;
  }
}

function getRoleBadgeClasses(userType) {
  switch (userType) {
    case USER_TYPES.SUPERADMIN:
      return 'border-purple-200 bg-purple-100 text-purple-800';
    case USER_TYPES.ADMIN:
      return 'border-blue-200 bg-blue-100 text-blue-800';
    case USER_TYPES.USER:
    default:
      return 'border-slate-200 bg-slate-100 text-slate-700';
  }
}

function MenuIcon({ isOpen }) {
  if (isOpen) {
    return (
      <svg
        className="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M18 6 6 18" />
        <path d="m6 6 12 12" />
      </svg>
    );
  }

  return (
    <svg
      className="h-5 w-5"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 6h16" />
      <path d="M4 12h16" />
      <path d="M4 18h16" />
    </svg>
  );
}

/**
 * Top application bar with brand header, mobile drawer toggle, active user badge, and Sign Out action.
 */
export function Navbar({ onMenuToggle, isMobileMenuOpen = false }) {
  const { user, profile, signOut } = useSafeAuth();
  const navigate = useNavigate();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const activeEmail = profile?.email || user?.email || '';
  const activeRole = profile?.user_type || '';

  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      await signOut();
      navigate(ROUTES.LOGIN, { replace: true });
    } catch {
      // Keep UI responsive without leaking errors to console.
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onMenuToggle}
            aria-label={
              isMobileMenuOpen
                ? 'Close navigation menu'
                : 'Open navigation menu'
            }
            aria-expanded={isMobileMenuOpen}
            aria-controls="mobile-sidebar-drawer"
            className="inline-flex items-center justify-center rounded-lg p-2 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 md:hidden"
          >
            <MenuIcon isOpen={isMobileMenuOpen} />
          </button>

          <Link
            to={ROUTES.CUSTOMERS}
            className="flex min-w-0 items-center gap-2.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold tracking-wider text-white">
              H
            </span>
            <h1 className="truncate text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
              HOPE, Inc. CMS
            </h1>
          </Link>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {(activeEmail || activeRole) && (
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
              {activeEmail && (
                <span
                  className="max-w-[110px] truncate text-sm font-medium text-slate-700 sm:max-w-[220px]"
                  title={activeEmail}
                >
                  {activeEmail}
                </span>
              )}
              {activeRole && (
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${getRoleBadgeClasses(
                    activeRole
                  )}`}
                >
                  {activeRole}
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleSignOut}
            disabled={isSigningOut}
            className="inline-flex items-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSigningOut ? 'Signing out...' : 'Sign Out'}
          </button>
        </div>
      </div>
    </header>
  );
}

export default Navbar;
