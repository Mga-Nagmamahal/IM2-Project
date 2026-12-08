import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import {
  RECORD_STATUS,
  RIGHTS,
  ROUTES,
  USER_TYPES,
} from '../constants/cmsContract';

const { useAuthMock, listCustomersMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  listCustomersMock: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

vi.mock('../services/customerService', () => ({
  listCustomers: listCustomersMock,
  getCustomers: listCustomersMock,
  softDeleteCustomer: vi.fn(),
  restoreCustomer: vi.fn(),
  recoverCustomer: vi.fn(),
}));

import App from '../App.jsx';
import ProtectedRoute from '../components/ProtectedRoute.jsx';

function setAuthState({
  isAuthenticated = true,
  isActive = true,
  loading = false,
  userType = USER_TYPES.USER,
  recordStatus = RECORD_STATUS.ACTIVE,
  isSuperAdmin = userType === USER_TYPES.SUPERADMIN,
  hasRight,
  email = 'user@hope.com',
} = {}) {
  const defaultHasRight = (code) => {
    if (userType === USER_TYPES.SUPERADMIN || userType === USER_TYPES.ADMIN) {
      return true;
    }
    return code === RIGHTS.CUST_VIEW;
  };

  useAuthMock.mockReturnValue({
    session: isAuthenticated ? { access_token: 'token-123' } : null,
    user: isAuthenticated ? { id: 'user-1', email } : null,
    profile: isAuthenticated
      ? {
          userId: 'user-1',
          username: 'hope_user',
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

function renderAppAt(initialEntry, appProps = {}) {
  let observedLocation;

  function LocationSpy() {
    observedLocation = useLocation();
    return null;
  }

  const utils = render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <App {...appProps} />
      <LocationSpy />
    </MemoryRouter>
  );

  return {
    ...utils,
    getLocation: () => observedLocation,
  };
}

describe('PR #30 /deleted-customers Route Guard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listCustomersMock.mockResolvedValue({ data: [], count: 0, error: null });
    setAuthState();
  });

  it('redirects USER visiting /deleted-customers immediately to /customers', async () => {
    setAuthState({
      userType: USER_TYPES.USER,
      hasRight: (code) => code === RIGHTS.CUST_VIEW,
    });

    const { getLocation } = renderAppAt(ROUTES.DELETED_CUSTOMERS);

    await waitFor(() => {
      expect(getLocation().pathname).toBe(ROUTES.CUSTOMERS);
    });
    expect(
      screen.getByRole('heading', { name: /^Customers$/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /^Deleted Customers$/i })
    ).not.toBeInTheDocument();
  });

  it('still redirects USER to /customers even if ADM_USER right is true', async () => {
    setAuthState({
      userType: USER_TYPES.USER,
      hasRight: () => true,
    });

    const { getLocation } = renderAppAt(ROUTES.DELETED_CUSTOMERS);

    await waitFor(() => {
      expect(getLocation().pathname).toBe(ROUTES.CUSTOMERS);
    });
    expect(
      screen.getByRole('heading', { name: /^Customers$/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /^Deleted Customers$/i })
    ).not.toBeInTheDocument();
  });

  it.each([null, undefined, 'GUEST'])(
    'redirects non-admin or missing user_type (%s) from /deleted-customers to /customers',
    async (role) => {
      setAuthState({
        userType: role,
        isSuperAdmin: false,
        hasRight: (code) => code === RIGHTS.CUST_VIEW,
      });

      const { getLocation } = renderAppAt(ROUTES.DELETED_CUSTOMERS);

      await waitFor(() => {
        expect(getLocation().pathname).toBe(ROUTES.CUSTOMERS);
      });
      expect(
        screen.getByRole('heading', { name: /^Customers$/i })
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: /^Deleted Customers$/i })
      ).not.toBeInTheDocument();
    }
  );

  it('blocks unauthenticated users visiting /deleted-customers in App and ProtectedRoute', () => {
    setAuthState({
      isAuthenticated: false,
      isActive: false,
      userType: null,
      isSuperAdmin: false,
    });

    const { getLocation, unmount } = renderAppAt(ROUTES.DELETED_CUSTOMERS);
    expect(getLocation().pathname).toBe(ROUTES.LOGIN);
    expect(
      screen.queryByRole('heading', { name: /^Deleted Customers$/i })
    ).not.toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter initialEntries={[ROUTES.DELETED_CUSTOMERS]}>
        <Routes>
          <Route path={ROUTES.CUSTOMERS} element={<div>Customers Redirect</div>} />
          <Route
            path={ROUTES.DELETED_CUSTOMERS}
            element={
              <ProtectedRoute
                allowedRoles={[USER_TYPES.ADMIN, USER_TYPES.SUPERADMIN]}
                redirectTo={ROUTES.CUSTOMERS}
                roleRedirectTo={ROUTES.CUSTOMERS}
              >
                <div>Deleted Customers Protected</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Customers Redirect')).toBeInTheDocument();
    expect(
      screen.queryByText('Deleted Customers Protected')
    ).not.toBeInTheDocument();
  });

  it('renders /deleted-customers when user_type is ADMIN', () => {
    setAuthState({
      userType: USER_TYPES.ADMIN,
      isSuperAdmin: false,
      email: 'admin@hope.com',
    });

    const { getLocation } = renderAppAt(ROUTES.DELETED_CUSTOMERS);

    expect(getLocation().pathname).toBe(ROUTES.DELETED_CUSTOMERS);
    expect(
      screen.getByRole('heading', { name: /^Deleted Customers$/i })
    ).toBeInTheDocument();
  });

  it('renders /deleted-customers when user_type is SUPERADMIN', () => {
    setAuthState({
      userType: USER_TYPES.SUPERADMIN,
      isSuperAdmin: true,
      email: 'superadmin@hope.com',
    });

    const { getLocation } = renderAppAt(ROUTES.DELETED_CUSTOMERS);

    expect(getLocation().pathname).toBe(ROUTES.DELETED_CUSTOMERS);
    expect(
      screen.getByRole('heading', { name: /^Deleted Customers$/i })
    ).toBeInTheDocument();
  });
});
