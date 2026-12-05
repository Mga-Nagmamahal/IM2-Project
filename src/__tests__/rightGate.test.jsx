import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { RIGHTS, ROUTES, USER_TYPES } from '../constants/cmsContract';

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

import RightGate from '../components/RightGate.jsx';

describe('PR #17 RightGate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders children when hasRight(rightCode) returns true', () => {
    const hasRightSpy = vi.fn((code) => code === RIGHTS.CUST_ADD);
    useAuthMock.mockReturnValue({
      loading: false,
      isSuperAdmin: false,
      hasRight: hasRightSpy,
      profile: { user_type: USER_TYPES.USER },
    });

    render(
      <MemoryRouter>
        <RightGate rightCode={RIGHTS.CUST_ADD}>
          <button type="button">Add Customer</button>
        </RightGate>
      </MemoryRouter>
    );

    expect(hasRightSpy).toHaveBeenCalledWith(RIGHTS.CUST_ADD);
    expect(
      screen.getByRole('button', { name: 'Add Customer' })
    ).toBeInTheDocument();
  });

  it('renders default Access Denied alert with return link when lacking right', () => {
    useAuthMock.mockReturnValue({
      loading: false,
      isSuperAdmin: false,
      hasRight: () => false,
      profile: { user_type: USER_TYPES.USER },
    });

    render(
      <MemoryRouter>
        <RightGate rightCode={RIGHTS.ADM_USER}>
          <div>Admin Secret Panel</div>
        </RightGate>
      </MemoryRouter>
    );

    expect(screen.queryByText('Admin Secret Panel')).not.toBeInTheDocument();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/403 Forbidden/i);
    expect(
      screen.getByRole('heading', { name: /Access Denied/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Return to Customers/i })
    ).toHaveAttribute('href', ROUTES.CUSTOMERS);
  });

  it('grants access when isSuperAdmin is true even if hasRight returns false', () => {
    const hasRightSpy = vi.fn(() => false);
    useAuthMock.mockReturnValue({
      loading: false,
      isSuperAdmin: true,
      hasRight: hasRightSpy,
      profile: { user_type: USER_TYPES.SUPERADMIN },
    });

    render(
      <MemoryRouter>
        <RightGate rightCode={RIGHTS.ADM_USER}>
          <div>Superadmin Content</div>
        </RightGate>
      </MemoryRouter>
    );

    expect(screen.getByText('Superadmin Content')).toBeInTheDocument();
    expect(hasRightSpy).not.toHaveBeenCalled();
  });

  it('derives isSuperAdmin from profile.user_type when isSuperAdmin flag is omitted', () => {
    useAuthMock.mockReturnValue({
      loading: false,
      hasRight: () => false,
      profile: { user_type: USER_TYPES.SUPERADMIN },
    });

    render(
      <MemoryRouter>
        <RightGate rightCode={RIGHTS.ADM_USER}>
          <div>Derived Superadmin Content</div>
        </RightGate>
      </MemoryRouter>
    );

    expect(screen.getByText('Derived Superadmin Content')).toBeInTheDocument();
  });

  it('renders custom fallback when unauthorized and fallback prop is provided', () => {
    useAuthMock.mockReturnValue({
      loading: false,
      isSuperAdmin: false,
      hasRight: () => false,
      profile: { user_type: USER_TYPES.USER },
    });

    render(
      <MemoryRouter>
        <RightGate
          rightCode={RIGHTS.CUST_EDIT}
          fallback={<span>Read-only mode</span>}
        >
          <div>Editable Form</div>
        </RightGate>
      </MemoryRouter>
    );

    expect(screen.queryByText('Editable Form')).not.toBeInTheDocument();
    expect(screen.getByText('Read-only mode')).toBeInTheDocument();
  });

  it('redirects to redirectTo when unauthorized and redirectTo is provided', () => {
    useAuthMock.mockReturnValue({
      loading: false,
      isSuperAdmin: false,
      hasRight: () => false,
      profile: { user_type: USER_TYPES.USER },
    });

    render(
      <MemoryRouter initialEntries={[ROUTES.ADMIN]}>
        <Routes>
          <Route path={ROUTES.CUSTOMERS} element={<div>Customers Home</div>} />
          <Route
            path={ROUTES.ADMIN}
            element={
              <RightGate
                rightCode={RIGHTS.ADM_USER}
                redirectTo={ROUTES.CUSTOMERS}
              >
                <div>Admin Console</div>
              </RightGate>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByText('Admin Console')).not.toBeInTheDocument();
    expect(screen.getByText('Customers Home')).toBeInTheDocument();
  });

  it('supports layout route Outlet usage when no children are passed', () => {
    useAuthMock.mockReturnValue({
      loading: false,
      isSuperAdmin: false,
      hasRight: (code) => code === RIGHTS.ADM_USER,
      profile: { user_type: USER_TYPES.ADMIN },
    });

    render(
      <MemoryRouter initialEntries={[ROUTES.ADMIN]}>
        <Routes>
          <Route element={<RightGate rightCode={RIGHTS.ADM_USER} />}>
            <Route path={ROUTES.ADMIN} element={<div>Outlet Admin Page</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText('Outlet Admin Page')).toBeInTheDocument();
  });

  it('renders loading state while auth loading is true without flashing Access Denied', () => {
    useAuthMock.mockReturnValue({
      loading: true,
      isSuperAdmin: false,
      hasRight: () => false,
      profile: null,
    });

    render(
      <MemoryRouter>
        <RightGate rightCode={RIGHTS.ADM_USER}>
          <div>Protected Content</div>
        </RightGate>
      </MemoryRouter>
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      /Checking permissions/i
    );
    expect(
      screen.queryByRole('heading', { name: /Access Denied/i })
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Protected Content')).not.toBeInTheDocument();
  });

  it('fails closed outside AuthProvider and without a Router ancestor', () => {
    useAuthMock.mockImplementation(() => {
      throw new Error('useAuth must be used within an AuthProvider');
    });

    render(
      <RightGate rightCode={RIGHTS.CUST_VIEW}>
        <div>Guarded Content</div>
      </RightGate>
    );

    expect(screen.queryByText('Guarded Content')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Access Denied/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Return to Customers/i })
    ).not.toBeInTheDocument();
  });
});
