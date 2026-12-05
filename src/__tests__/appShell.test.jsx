import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ROUTES, USER_TYPES } from '../constants/cmsContract';

const { useAuthMock, signOutMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  signOutMock: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

import AppShell from '../components/AppShell.jsx';
import Navbar from '../components/Navbar.jsx';
import Sidebar, { NAV_ITEMS } from '../components/Sidebar.jsx';

function setAuthState({
  email = 'staff@hope.com',
  userType = USER_TYPES.USER,
  useSessionFallbackEmail = false,
} = {}) {
  useAuthMock.mockReturnValue({
    user: { id: 'user-1', email },
    profile: useSessionFallbackEmail
      ? { userId: 'user-1', user_type: userType }
      : { userId: 'user-1', email, user_type: userType },
    loading: false,
    isAuthenticated: true,
    signOut: signOutMock,
  });
}

function renderAppShell(initialEntry = ROUTES.CUSTOMERS) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path={ROUTES.LOGIN} element={<div>Login Page</div>} />
        <Route element={<AppShell />}>
          <Route path={ROUTES.CUSTOMERS} element={<div>Customers Content</div>} />
          <Route path={ROUTES.SALES} element={<div>Sales Content</div>} />
          <Route path={ROUTES.PRODUCTS} element={<div>Products Content</div>} />
          <Route
            path={ROUTES.REPORTS_CUSTOMER_SALES}
            element={<div>Customer Sales Content</div>}
          />
          <Route
            path={ROUTES.REPORTS_TOP_CUSTOMERS}
            element={<div>Top Customers Content</div>}
          />
          <Route
            path={ROUTES.REPORTS_PRODUCT_REVENUE}
            element={<div>Product Revenue Content</div>}
          />
          <Route
            path={ROUTES.DELETED_CUSTOMERS}
            element={<div>Deleted Customers Content</div>}
          />
          <Route path={ROUTES.ADMIN} element={<div>Admin Content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

describe('PR #15 AppShell, Navbar, and Sidebar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signOutMock.mockResolvedValue({ error: null });
    setAuthState();
  });

  it('renders brand header linking to ROUTES.CUSTOMERS and renders Outlet or direct children', () => {
    renderAppShell(ROUTES.CUSTOMERS);

    const brandHeading = screen.getByRole('heading', {
      name: /HOPE, Inc\. CMS/i,
    });
    expect(brandHeading).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /HOPE, Inc\. CMS/i })
    ).toHaveAttribute('href', ROUTES.CUSTOMERS);
    expect(screen.getByText('Customers Content')).toBeInTheDocument();

    render(
      <MemoryRouter>
        <AppShell>
          <div>Direct Child Content</div>
        </AppShell>
      </MemoryRouter>
    );
    expect(screen.getByText('Direct Child Content')).toBeInTheDocument();
  });

  it.each([
    [USER_TYPES.USER, 'user@hope.com'],
    [USER_TYPES.ADMIN, 'admin@hope.com'],
    [USER_TYPES.SUPERADMIN, 'superadmin@hope.com'],
  ])(
    'displays active user email and %s role badge in Navbar',
    (role, email) => {
      setAuthState({ email, userType: role });
      renderAppShell();

      expect(screen.getByText(email)).toBeInTheDocument();
      expect(screen.getByText(role)).toBeInTheDocument();
    }
  );

  it('falls back to user.email when profile.email is absent', () => {
    setAuthState({
      email: 'oauth-user@hope.com',
      userType: USER_TYPES.ADMIN,
      useSessionFallbackEmail: true,
    });

    render(
      <MemoryRouter>
        <Navbar onMenuToggle={vi.fn()} isMobileMenuOpen={false} />
      </MemoryRouter>
    );

    expect(screen.getByText('oauth-user@hope.com')).toBeInTheDocument();
    expect(screen.getByText(USER_TYPES.ADMIN)).toBeInTheDocument();
  });

  it('shows standard links and hides admin links for USER role', () => {
    setAuthState({ userType: USER_TYPES.USER });
    renderAppShell();

    const desktopNav = screen.getByRole('navigation', {
      name: /Primary navigation/i,
    });

    const expectedUserLinks = [
      ['Customers', ROUTES.CUSTOMERS],
      ['Sales', ROUTES.SALES],
      ['Products', ROUTES.PRODUCTS],
      ['Customer Sales Report', ROUTES.REPORTS_CUSTOMER_SALES],
      ['Top Customers Report', ROUTES.REPORTS_TOP_CUSTOMERS],
      ['Product Revenue', ROUTES.REPORTS_PRODUCT_REVENUE],
    ];

    expectedUserLinks.forEach(([label, route]) => {
      const link = within(desktopNav).getByRole('link', { name: label });
      expect(link).toHaveAttribute('href', route);
    });

    expect(
      within(desktopNav).queryByRole('link', { name: 'Deleted Customers' })
    ).not.toBeInTheDocument();
    expect(
      within(desktopNav).queryByRole('link', { name: 'Admin' })
    ).not.toBeInTheDocument();
  });

  it.each([USER_TYPES.ADMIN, USER_TYPES.SUPERADMIN])(
    'shows all 8 navigation links including administration links for %s',
    (role) => {
      setAuthState({ userType: role });
      renderAppShell();

      const desktopNav = screen.getByRole('navigation', {
        name: /Primary navigation/i,
      });

      expect(NAV_ITEMS).toHaveLength(8);
      NAV_ITEMS.forEach((item) => {
        const link = within(desktopNav).getByRole('link', {
          name: item.label,
        });
        expect(link).toHaveAttribute('href', item.to);
      });
    }
  );

  it('navigates when clicking a desktop sidebar link and marks active route', async () => {
    const user = userEvent.setup();
    setAuthState({ userType: USER_TYPES.ADMIN });
    renderAppShell(ROUTES.CUSTOMERS);

    const desktopNav = screen.getByRole('navigation', {
      name: /Primary navigation/i,
    });
    const customersLink = within(desktopNav).getByRole('link', {
      name: 'Customers',
    });
    expect(customersLink).toHaveAttribute('aria-current', 'page');

    const salesLink = within(desktopNav).getByRole('link', { name: 'Sales' });
    await user.click(salesLink);

    expect(screen.getByText('Sales Content')).toBeInTheDocument();
    expect(salesLink).toHaveAttribute('aria-current', 'page');
    expect(customersLink).not.toHaveAttribute('aria-current', 'page');
  });

  it('toggles mobile navigation drawer via menu button, close button, backdrop, Escape, and nav click', async () => {
    const user = userEvent.setup();
    setAuthState({ userType: USER_TYPES.ADMIN });
    renderAppShell(ROUTES.CUSTOMERS);

    const openButton = screen.getByRole('button', {
      name: /Open navigation menu/i,
    });
    expect(openButton).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByRole('dialog', { name: /Mobile navigation/i })
    ).not.toBeInTheDocument();

    // Open drawer
    await user.click(openButton);
    expect(
      screen.getByRole('button', { name: /Close navigation menu/i, expanded: true })
    ).toBeInTheDocument();
    const drawer = screen.getByRole('dialog', { name: /Mobile navigation/i });
    expect(drawer).toBeInTheDocument();
    const mobileNav = within(drawer).getByRole('navigation', {
      name: /Mobile navigation/i,
    });
    expect(
      within(mobileNav).getByRole('link', { name: 'Admin' })
    ).toHaveAttribute('href', ROUTES.ADMIN);

    // Close via drawer close button
    await user.click(
      within(drawer).getByRole('button', { name: /Close navigation menu/i })
    );
    expect(
      screen.queryByRole('dialog', { name: /Mobile navigation/i })
    ).not.toBeInTheDocument();

    // Re-open and close via backdrop click
    await user.click(
      screen.getByRole('button', { name: /Open navigation menu/i })
    );
    await user.click(screen.getByTestId('mobile-sidebar-backdrop'));
    expect(
      screen.queryByRole('dialog', { name: /Mobile navigation/i })
    ).not.toBeInTheDocument();

    // Re-open and close via Escape key
    await user.click(
      screen.getByRole('button', { name: /Open navigation menu/i })
    );
    expect(
      screen.getByRole('dialog', { name: /Mobile navigation/i })
    ).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(
      screen.queryByRole('dialog', { name: /Mobile navigation/i })
    ).not.toBeInTheDocument();

    // Re-open, click a mobile nav link, verify navigation & auto-close
    await user.click(
      screen.getByRole('button', { name: /Open navigation menu/i })
    );
    const reopenedDrawer = screen.getByRole('dialog', {
      name: /Mobile navigation/i,
    });
    await user.click(
      within(reopenedDrawer).getByRole('link', { name: 'Products' })
    );
    expect(screen.getByText('Products Content')).toBeInTheDocument();
    expect(
      screen.queryByRole('dialog', { name: /Mobile navigation/i })
    ).not.toBeInTheDocument();
  });

  it('handles Sign Out button loading state, calls signOut(), and redirects to ROUTES.LOGIN', async () => {
    const user = userEvent.setup();
    let resolveSignOut;
    signOutMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSignOut = resolve;
        })
    );

    renderAppShell(ROUTES.CUSTOMERS);

    const signOutButton = screen.getByRole('button', { name: /Sign Out/i });
    await user.click(signOutButton);

    expect(signOutMock).toHaveBeenCalledTimes(1);
    const pendingButton = screen.getByRole('button', {
      name: /Signing out\.\.\./i,
    });
    expect(pendingButton).toBeDisabled();

    resolveSignOut({ error: null });

    await waitFor(() => {
      expect(screen.getByText('Login Page')).toBeInTheDocument();
    });
  });

  it('renders Sidebar safely without AuthProvider by failing closed to USER links', () => {
    useAuthMock.mockImplementation(() => {
      throw new Error('useAuth must be used within an AuthProvider');
    });

    render(
      <MemoryRouter>
        <Sidebar isOpen={false} onClose={vi.fn()} />
      </MemoryRouter>
    );

    const desktopNav = screen.getByRole('navigation', {
      name: /Primary navigation/i,
    });
    expect(
      within(desktopNav).getByRole('link', { name: 'Customers' })
    ).toBeInTheDocument();
    expect(
      within(desktopNav).queryByRole('link', { name: 'Admin' })
    ).not.toBeInTheDocument();
  });
});
