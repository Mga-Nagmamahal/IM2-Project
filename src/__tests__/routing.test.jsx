import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import {
  RECORD_STATUS,
  RIGHTS,
  ROUTES,
  USER_TYPES,
} from '../constants/cmsContract';

const { useAuthMock, exchangeOAuthSessionMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  exchangeOAuthSessionMock: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

vi.mock('../services/authService', () => ({
  signInWithEmail: vi.fn(),
  signInWithGoogle: vi.fn(),
  signUpWithEmail: vi.fn(),
  exchangeOAuthSession: exchangeOAuthSessionMock,
}));

import App from '../App.jsx';
import ProtectedRoute from '../components/ProtectedRoute.jsx';

function setAuthState({
  isAuthenticated = true,
  isActive = true,
  loading = false,
  userType = USER_TYPES.ADMIN,
  recordStatus = RECORD_STATUS.ACTIVE,
  isSuperAdmin = false,
  hasRight,
  email = 'admin@hope.com',
} = {}) {
  const defaultHasRight = () =>
    userType === USER_TYPES.ADMIN || userType === USER_TYPES.SUPERADMIN;

  useAuthMock.mockReturnValue({
    session: isAuthenticated ? { access_token: 'token-123' } : null,
    user: isAuthenticated ? { id: 'user-1', email } : null,
    profile: isAuthenticated
      ? {
          userId: 'user-1',
          email,
          user_type: userType,
          record_status: recordStatus,
        }
      : null,
    loading,
    isAuthenticated,
    isActive,
    isSuperAdmin,
    hasRight: hasRight ?? defaultHasRight,
    signOut: vi.fn().mockResolvedValue({ error: null }),
  });
}

function renderAt(initialEntry, props = {}) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <App {...props} />
    </MemoryRouter>
  );
}

describe('PR #17 Protected Routes, RightGate, AppShell, and Auth Wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    exchangeOAuthSessionMock.mockImplementation(() => new Promise(() => {}));
    setAuthState();
  });

  it.each([
    [ROUTES.LOGIN, /Login/i],
    [ROUTES.REGISTER, /Register/i],
    [ROUTES.AUTH_CALLBACK, /Auth Callback/i],
  ])(
    'renders public route %s without AppShell when unauthenticated',
    (path, headingPattern) => {
      setAuthState({
        isAuthenticated: false,
        isActive: false,
        loading: false,
      });
      renderAt(path);

      expect(
        screen.getByRole('heading', { name: headingPattern })
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('navigation', { name: /Primary navigation/i })
      ).not.toBeInTheDocument();
    }
  );

  it('redirects authenticated active user visiting ROUTES.LOGIN to ROUTES.CUSTOMERS', () => {
    setAuthState({
      isAuthenticated: true,
      isActive: true,
      userType: USER_TYPES.USER,
      hasRight: (code) => code === RIGHTS.CUST_VIEW,
    });
    renderAt(ROUTES.LOGIN);

    expect(
      screen.getByRole('heading', { name: /^Customers$/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('navigation', { name: /Primary navigation/i })
    ).toBeInTheDocument();
  });

  it.each([
    [ROUTES.CUSTOMERS, /^Customers$/i],
    [ROUTES.SALES, /^Sales$/i],
    [ROUTES.PRODUCTS, /^Product Catalogue$/i],
    [ROUTES.DELETED_CUSTOMERS, /^Deleted Customers$/i],
    [ROUTES.ADMIN, /^Admin$/i],
    [ROUTES.AUDIT_LOG, /^Audit Log$/i],
    [ROUTES.REPORTS_CUSTOMER_SALES, /^Customer Sales Report$/i],
    [ROUTES.REPORTS_TOP_CUSTOMERS, /^Top Customers Report$/i],
    [ROUTES.REPORTS_PRODUCT_REVENUE, /^Product Revenue Report$/i],
  ])(
    'renders protected route %s inside AppShell when authenticated, active, and authorized',
    (path, headingPattern) => {
      renderAt(path);

      expect(
        screen.getByRole('heading', { name: /HOPE, Inc\. CMS/i })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('navigation', { name: /Primary navigation/i })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: headingPattern })
      ).toBeInTheDocument();
    }
  );

  it('renders CustomerDetailPage with the custno route param', () => {
    renderAt('/customers/C0001');

    expect(
      screen.getByRole('heading', { name: /^Customer Detail$/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/C0001/)).toBeInTheDocument();
  });

  it.each(['/', '/does-not-exist'])(
    'redirects %s to CustomerListPage when authenticated',
    (path) => {
      renderAt(path);
      expect(
        screen.getByRole('heading', { name: /^Customers$/i })
      ).toBeInTheDocument();
    }
  );

  it('renders LandingPage on / without AppShell when unauthenticated', () => {
    setAuthState({ isAuthenticated: false, isActive: false });
    renderAt('/');

    expect(
      screen.getByRole('heading', {
        name: /Run your entire business with confidence/i,
      })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('navigation', { name: /Primary navigation/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /Login/i })
    ).not.toBeInTheDocument();
  });

  it('redirects /does-not-exist to LoginPage when unauthenticated', () => {
    setAuthState({ isAuthenticated: false, isActive: false });
    renderAt('/does-not-exist');
    expect(screen.getByRole('heading', { name: /Login/i })).toBeInTheDocument();
  });

  it.each([ROUTES.CUSTOMERS, ROUTES.ADMIN, ROUTES.SALES])(
    'redirects unauthenticated access on %s via useAuth() to LoginPage with replace and from state',
    (path) => {
      setAuthState({ isAuthenticated: false, isActive: false });
      let observedLocation;

      function LocationSpy() {
        observedLocation = useLocation();
        return null;
      }

      render(
        <MemoryRouter initialEntries={[path]}>
          <App />
          <LocationSpy />
        </MemoryRouter>
      );

      expect(screen.getByRole('heading', { name: /Login/i })).toBeInTheDocument();
      expect(
        screen.queryByRole('navigation', { name: /Primary navigation/i })
      ).not.toBeInTheDocument();
      expect(observedLocation.pathname).toBe(ROUTES.LOGIN);
      expect(observedLocation.state?.from?.pathname).toBe(path);
    }
  );

  it('redirects inactive users (isActive=false) to ROUTES.LOGIN', () => {
    setAuthState({
      isAuthenticated: true,
      isActive: false,
      recordStatus: RECORD_STATUS.INACTIVE,
    });

    render(
      <MemoryRouter initialEntries={[ROUTES.CUSTOMERS]}>
        <Routes>
          <Route path={ROUTES.LOGIN} element={<div>Login Target</div>} />
          <Route
            path={ROUTES.CUSTOMERS}
            element={
              <ProtectedRoute>
                <div>Protected Customers</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Login Target')).toBeInTheDocument();
    expect(screen.queryByText('Protected Customers')).not.toBeInTheDocument();
  });

  it('redirects users with INACTIVE profile.record_status when isActive is omitted', () => {
    useAuthMock.mockReturnValue({
      session: { access_token: 'token-123' },
      user: { id: 'user-1', email: 'inactive@hope.com' },
      profile: {
        userId: 'user-1',
        email: 'inactive@hope.com',
        user_type: USER_TYPES.USER,
        record_status: RECORD_STATUS.INACTIVE,
      },
      loading: false,
      isAuthenticated: true,
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={[ROUTES.CUSTOMERS]}>
        <Routes>
          <Route path={ROUTES.LOGIN} element={<div>Login Target</div>} />
          <Route
            path={ROUTES.CUSTOMERS}
            element={
              <ProtectedRoute>
                <div>Protected Customers</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Login Target')).toBeInTheDocument();
    expect(screen.queryByText('Protected Customers')).not.toBeInTheDocument();
  });

  it('renders loading state while auth loading is true and hides protected content', () => {
    setAuthState({
      isAuthenticated: false,
      isActive: false,
      loading: true,
    });
    renderAt(ROUTES.CUSTOMERS);

    expect(screen.getByRole('status')).toHaveTextContent(
      /Checking authentication/i
    );
    expect(
      screen.queryByRole('heading', { name: /^Customers$/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('navigation', { name: /Primary navigation/i })
    ).not.toBeInTheDocument();
  });

  it('supports explicit boolean isAuthenticated prop overrides on ProtectedRoute for tests', () => {
    const { rerender } = render(
      <MemoryRouter initialEntries={['/protected']}>
        <Routes>
          <Route path={ROUTES.LOGIN} element={<div>Login Target</div>} />
          <Route
            path="/protected"
            element={
              <ProtectedRoute isAuthenticated={true}>
                <div>Protected Child</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText('Protected Child')).toBeInTheDocument();

    rerender(
      <MemoryRouter initialEntries={['/protected']}>
        <Routes>
          <Route path={ROUTES.LOGIN} element={<div>Login Target</div>} />
          <Route
            path="/protected"
            element={
              <ProtectedRoute isAuthenticated={false}>
                <div>Protected Child</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText('Login Target')).toBeInTheDocument();
  });

  it('redirects USER without ADM_USER from ADMIN and DELETED_CUSTOMERS to CUSTOMERS', () => {
    const userRights = new Set([
      RIGHTS.CUST_VIEW,
      RIGHTS.SALES_VIEW,
      RIGHTS.PROD_VIEW,
    ]);
    setAuthState({
      isAuthenticated: true,
      isActive: true,
      userType: USER_TYPES.USER,
      hasRight: (code) => userRights.has(code),
    });

    const { unmount } = renderAt(ROUTES.ADMIN);
    expect(
      screen.getByRole('heading', { name: /^Customers$/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /^Admin$/i })
    ).not.toBeInTheDocument();
    unmount();

    const { unmount: unmountDeleted } = renderAt(ROUTES.DELETED_CUSTOMERS);
    expect(
      screen.getByRole('heading', { name: /^Customers$/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /^Deleted Customers$/i })
    ).not.toBeInTheDocument();
    unmountDeleted();

    renderAt(ROUTES.CUSTOMERS);
    expect(
      screen.getByRole('heading', { name: /^Customers$/i })
    ).toBeInTheDocument();
  });

  it.each([
    ROUTES.SALES,
    ROUTES.PRODUCTS,
    ROUTES.REPORTS_CUSTOMER_SALES,
    ROUTES.REPORTS_TOP_CUSTOMERS,
    ROUTES.REPORTS_PRODUCT_REVENUE,
  ])(
    'renders zero button elements inside main content on view-only route %s',
    (path) => {
      renderAt(path);
      const main = screen.getByRole('main');
      expect(within(main).queryAllByRole('button')).toHaveLength(0);
    }
  );
});
