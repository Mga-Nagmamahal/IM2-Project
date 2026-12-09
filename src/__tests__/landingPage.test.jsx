import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { RECORD_STATUS, ROUTES, USER_TYPES } from '../constants/cmsContract';

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

import LandingPage from '../pages/LandingPage.jsx';

function setAuthState({
  isAuthenticated = false,
  isActive = false,
  loading = false,
  recordStatus = RECORD_STATUS.ACTIVE,
  userType = USER_TYPES.USER,
  includeIsActive = true,
} = {}) {
  const authValue = {
    session: isAuthenticated ? { access_token: 'token-123' } : null,
    user: isAuthenticated ? { id: 'user-1', email: 'user@hope.com' } : null,
    profile: isAuthenticated
      ? {
          userId: 'user-1',
          email: 'user@hope.com',
          user_type: userType,
          record_status: recordStatus,
        }
      : null,
    loading,
    isAuthenticated,
    signOut: vi.fn(),
  };

  if (includeIsActive) {
    authValue.isActive = isActive;
  }

  useAuthMock.mockReturnValue(authValue);
}

describe('LandingPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setAuthState();
  });

  it('renders navbar, hero, interactive module preview, 4 core features, and footer for unauthenticated visitors', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <LandingPage />
      </MemoryRouter>
    );

    const header = screen.getByRole('banner');
    expect(within(header).getByText(/Hope, Inc\. ERP/i)).toBeInTheDocument();
    expect(
      within(header).getByRole('link', { name: /Sign In/i })
    ).toHaveAttribute('href', ROUTES.LOGIN);
    expect(
      within(header).getByRole('link', { name: /Register/i })
    ).toHaveAttribute('href', ROUTES.REGISTER);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Run your entire business with confidence/i,
      })
    ).toBeInTheDocument();

    const signInLinks = screen.getAllByRole('link', { name: /Sign In/i });
    const registerLinks = screen.getAllByRole('link', { name: /Register/i });
    expect(signInLinks.length).toBeGreaterThanOrEqual(2);
    expect(registerLinks.length).toBeGreaterThanOrEqual(2);
    signInLinks.forEach((link) => {
      expect(link).toHaveAttribute('href', ROUTES.LOGIN);
    });
    registerLinks.forEach((link) => {
      expect(link).toHaveAttribute('href', ROUTES.REGISTER);
    });

    const tablist = screen.getByRole('tablist', { name: /ERP modules/i });
    expect(
      within(tablist).getByRole('tab', { name: 'Customers' })
    ).toHaveAttribute('aria-selected', 'true');
    expect(
      within(tablist).getByRole('tab', { name: 'Products' })
    ).toHaveAttribute('aria-selected', 'false');
    expect(
      within(tablist).getByRole('tab', { name: 'Sales' })
    ).toHaveAttribute('aria-selected', 'false');
    expect(
      within(tablist).getByRole('tab', { name: 'Administration' })
    ).toHaveAttribute('aria-selected', 'false');

    const featuresHeading = screen.getByRole('heading', {
      name: /Built for accountable daily operations/i,
    });
    const featuresSection = featuresHeading.closest('section');
    expect(within(featuresSection).getAllByRole('article')).toHaveLength(4);

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByText(/Hope, Inc\. ERP/i)).toBeInTheDocument();
    expect(within(footer).getByText(/All rights reserved/i)).toBeInTheDocument();
  });

  it('switches ERP module preview panel when clicking module tabs', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/']}>
        <LandingPage />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', {
        name: /Customer Directory & Account Lifecycle/i,
      })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Products' }));
    expect(
      screen.getByRole('tab', { name: 'Products' })
    ).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByRole('heading', {
        name: /Product Catalogue & Effective Price History/i,
      })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Sales' }));
    expect(
      screen.getByRole('heading', {
        name: /Sales Transactions & Revenue Analytics/i,
      })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Administration' }));
    expect(
      screen.getByRole('heading', {
        name: /Role-Based Access & User Governance/i,
      })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Customers' }));
    expect(
      screen.getByRole('heading', {
        name: /Customer Directory & Account Lifecycle/i,
      })
    ).toBeInTheDocument();
  });

  it('redirects authenticated active users to ROUTES.CUSTOMERS with replace: true', async () => {
    const user = userEvent.setup();
    setAuthState({
      isAuthenticated: true,
      isActive: true,
      loading: false,
    });

    let currentPath = '';
    function CustomersStub() {
      const location = useLocation();
      const navigate = useNavigate();
      currentPath = location.pathname;
      return (
        <div>
          <h1>Customers Destination</h1>
          <button type="button" onClick={() => navigate(-1)}>
            Go Back
          </button>
        </div>
      );
    }

    render(
      <MemoryRouter initialEntries={['/previous', '/']} initialIndex={1}>
        <Routes>
          <Route path="/previous" element={<h1>Previous Page</h1>} />
          <Route path="/" element={<LandingPage />} />
          <Route path={ROUTES.CUSTOMERS} element={<CustomersStub />} />
        </Routes>
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /Customers Destination/i })
    ).toBeInTheDocument();
    expect(currentPath).toBe(ROUTES.CUSTOMERS);

    await user.click(screen.getByRole('button', { name: /Go Back/i }));
    expect(
      screen.getByRole('heading', { name: /Previous Page/i })
    ).toBeInTheDocument();
  });

  it('redirects authenticated users with ACTIVE profile.record_status when isActive is omitted', () => {
    setAuthState({
      isAuthenticated: true,
      includeIsActive: false,
      recordStatus: RECORD_STATUS.ACTIVE,
      loading: false,
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route
            path={ROUTES.CUSTOMERS}
            element={<h1>Customers Destination</h1>}
          />
        </Routes>
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /Customers Destination/i })
    ).toBeInTheDocument();
  });

  it('does not redirect while auth loading is true', () => {
    setAuthState({
      isAuthenticated: true,
      isActive: true,
      loading: true,
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route
            path={ROUTES.CUSTOMERS}
            element={<h1>Customers Destination</h1>}
          />
        </Routes>
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', {
        name: /Run your entire business with confidence/i,
      })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /Customers Destination/i })
    ).not.toBeInTheDocument();
  });

  it('does not redirect when authenticated user is INACTIVE', () => {
    setAuthState({
      isAuthenticated: true,
      isActive: false,
      recordStatus: RECORD_STATUS.INACTIVE,
      loading: false,
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route
            path={ROUTES.CUSTOMERS}
            element={<h1>Customers Destination</h1>}
          />
        </Routes>
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', {
        name: /Run your entire business with confidence/i,
      })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /Customers Destination/i })
    ).not.toBeInTheDocument();
  });

  it('renders safely when used outside AuthProvider', () => {
    useAuthMock.mockImplementation(() => {
      throw new Error('useAuth must be used within an AuthProvider');
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <LandingPage />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', {
        name: /Run your entire business with confidence/i,
      })
    ).toBeInTheDocument();
  });
});
