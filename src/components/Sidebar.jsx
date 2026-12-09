import { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  RECORD_STATUS,
  RIGHTS,
  ROUTES,
  USER_TYPES,
} from '../constants/cmsContract';
import { useAuth } from '../context/AuthContext';
import { useRights } from '../context/UserRightsContext';

const ADMIN_ROLES = [USER_TYPES.ADMIN, USER_TYPES.SUPERADMIN];
const REPORT_VIEW_RIGHTS = [
  RIGHTS.CUST_VIEW,
  RIGHTS.SALES_VIEW,
  RIGHTS.PROD_VIEW,
];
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
const SECTION_ORDER = ['Core', 'Reports', 'Administration'];

export const NAV_ITEMS = [
  {
    to: ROUTES.CUSTOMERS,
    label: 'Customers',
    section: 'Core',
    end: true,
    requiredRight: RIGHTS.CUST_VIEW,
  },
  {
    to: ROUTES.SALES,
    label: 'Sales',
    section: 'Core',
    requiredRight: RIGHTS.SALES_VIEW,
  },
  {
    to: ROUTES.PRODUCTS,
    label: 'Products',
    section: 'Core',
    requiredRight: RIGHTS.PROD_VIEW,
  },
  {
    to: ROUTES.REPORTS_CUSTOMER_SALES,
    label: 'Customer Sales Report',
    section: 'Reports',
    requiredAnyRights: REPORT_VIEW_RIGHTS,
  },
  {
    to: ROUTES.REPORTS_TOP_CUSTOMERS,
    label: 'Top Customers Report',
    section: 'Reports',
    requiredAnyRights: REPORT_VIEW_RIGHTS,
  },
  {
    to: ROUTES.REPORTS_PRODUCT_REVENUE,
    label: 'Product Revenue',
    section: 'Reports',
    requiredAnyRights: REPORT_VIEW_RIGHTS,
  },
  {
    to: ROUTES.DELETED_CUSTOMERS,
    label: 'Deleted Customers',
    section: 'Administration',
    allowedRoles: ADMIN_ROLES,
  },
  {
    to: ROUTES.ADMIN,
    label: 'Admin',
    section: 'Administration',
    requiredRight: RIGHTS.ADM_USER,
  },
];

function useSafeAuth() {
  try {
    const auth = useAuth();
    return { ...auth, hasAuthContext: true };
  } catch (err) {
    if (err instanceof Error && /AuthProvider/i.test(err.message)) {
      return {
        profile: null,
        isAuthenticated: undefined,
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

/**
 * Returns navigation items visible for the given user role and RBAC rights (fail-closed to USER).
 */
export function getVisibleNavItems(userType, optionsOrItems = NAV_ITEMS) {
  const isArrayArg = Array.isArray(optionsOrItems);
  const items = isArrayArg
    ? optionsOrItems
    : optionsOrItems?.items ?? NAV_ITEMS;
  const options = isArrayArg ? {} : optionsOrItems ?? {};

  if (options.isActiveUser === false) {
    return [];
  }

  const validRoles = Object.values(USER_TYPES);
  const effectiveRole = validRoles.includes(userType)
    ? userType
    : USER_TYPES.USER;
  const isSuperAdminFlag = Boolean(
    options.isSuperAdmin ?? userType === USER_TYPES.SUPERADMIN
  );
  const hasRightFn =
    typeof options.hasRight === 'function' ? options.hasRight : null;

  const checkRight = (rightCode) => {
    if (isSuperAdminFlag) {
      return true;
    }
    if (hasRightFn) {
      return Boolean(hasRightFn(rightCode));
    }
    if (effectiveRole === USER_TYPES.ADMIN) {
      return DEFAULT_ADMIN_RIGHTS.has(rightCode);
    }
    return DEFAULT_USER_RIGHTS.has(rightCode);
  };

  return items.filter((item) => {
    if (item.allowedRoles && !item.allowedRoles.includes(effectiveRole)) {
      return false;
    }
    if (item.requiredRight && !checkRight(item.requiredRight)) {
      return false;
    }
    if (
      Array.isArray(item.requiredAnyRights) &&
      item.requiredAnyRights.length > 0 &&
      !item.requiredAnyRights.some((code) => checkRight(code))
    ) {
      return false;
    }
    return true;
  });
}

function NavItemIcon({ route }) {
  switch (route) {
    case ROUTES.CUSTOMERS:
      return (
        <svg
          className="h-4 w-4 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
          <path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case ROUTES.SALES:
      return (
        <svg
          className="h-4 w-4 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6" />
          <path d="M16 13H8" />
          <path d="M16 17H8" />
        </svg>
      );
    case ROUTES.PRODUCTS:
      return (
        <svg
          className="h-4 w-4 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m7.5 4.27 9 5.15" />
          <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
          <path d="m3.3 7 8.7 5 8.7-5" />
          <path d="M12 22V12" />
        </svg>
      );
    case ROUTES.DELETED_CUSTOMERS:
      return (
        <svg
          className="h-4 w-4 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 6h18" />
          <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
          <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
        </svg>
      );
    case ROUTES.ADMIN:
      return (
        <svg
          className="h-4 w-4 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      );
    default:
      return (
        <svg
          className="h-4 w-4 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 3v18h18" />
          <path d="m19 9-5 5-4-4-3 3" />
        </svg>
      );
  }
}

function CloseIcon() {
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

function NavList({ items, onItemClick, ariaLabel }) {
  const sections = SECTION_ORDER.map((sectionName) => ({
    sectionName,
    sectionItems: items.filter((item) => item.section === sectionName),
  })).filter((group) => group.sectionItems.length > 0);

  return (
    <nav aria-label={ariaLabel} className="flex flex-col gap-5">
      {sections.map(({ sectionName, sectionItems }) => (
        <div key={sectionName}>
          <p className="mb-1.5 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
            {sectionName}
          </p>
          <div className="flex flex-col gap-1">
            {sectionItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={Boolean(item.end)}
                onClick={onItemClick}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <NavItemIcon route={item.to} />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

/**
 * Responsive sidebar rendering desktop rail navigation and mobile slide-over drawer.
 */
export function Sidebar({ isOpen = false, onClose }) {
  const auth = useSafeAuth();
  const rightsContext = useSafeRights();
  const profile = auth?.profile ?? null;
  const isProfileInactive =
    Boolean(profile?.record_status) &&
    profile.record_status !== RECORD_STATUS.ACTIVE;
  const isActiveUser = auth?.hasAuthContext
    ? auth.isAuthenticated !== false && !isProfileInactive
    : true;
  const isSuperAdmin = rightsContext
    ? typeof rightsContext.isSuperAdmin === 'boolean'
      ? rightsContext.isSuperAdmin
      : profile?.user_type === USER_TYPES.SUPERADMIN
    : profile?.user_type === USER_TYPES.SUPERADMIN;
  const hasRight = rightsContext
    ? typeof rightsContext.hasRight === 'function'
      ? rightsContext.hasRight
      : (code) => Number(rightsContext.rights?.[code]) === 1
    : typeof auth?.hasRight === 'function'
      ? auth.hasRight
      : undefined;

  const visibleItems = getVisibleNavItems(profile?.user_type, {
    hasRight,
    isSuperAdmin,
    isActiveUser,
  });

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  return (
    <>
      <aside
        aria-label="Desktop sidebar"
        className="hidden md:flex md:w-64 md:shrink-0 md:flex-col border-r border-slate-200 bg-white p-4"
      >
        <NavList items={visibleItems} ariaLabel="Primary navigation" />
      </aside>

      {isOpen && (
        <div
          id="mobile-sidebar-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
          className="fixed inset-0 z-40 flex md:hidden"
        >
          <div
            data-testid="mobile-sidebar-backdrop"
            className="fixed inset-0 bg-slate-900/50"
            onClick={onClose}
            aria-hidden="true"
          />

          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-white p-4 shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
              <span className="text-sm font-semibold tracking-tight text-slate-900">
                HOPE, Inc. CMS
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close navigation menu"
                className="inline-flex items-center justify-center rounded-lg p-1.5 text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
              >
                <CloseIcon />
              </button>
            </div>

            <NavList
              items={visibleItems}
              onItemClick={onClose}
              ariaLabel="Mobile navigation"
            />
          </aside>
        </div>
      )}
    </>
  );
}

export default Sidebar;
