import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from 'react-router-dom';
import { RECORD_STATUS, ROUTES } from '../constants/cmsContract';

const { exchangeOAuthSessionMock, useAuthMock } = vi.hoisted(() => ({
  exchangeOAuthSessionMock: vi.fn(),
  useAuthMock: vi.fn(),
}));

vi.mock('../services/authService', () => ({
  exchangeOAuthSession: exchangeOAuthSessionMock,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

import AuthCallbackPage from '../pages/AuthCallbackPage.jsx';

function DestinationProbe({ label }) {
  const location = useLocation();
  const navigationType = useNavigationType();

  return (
    <div>
      <div>{label}</div>
      <div data-testid="destination-url">{`${location.pathname}${location.search}`}</div>
      <div data-testid="navigation-type">{navigationType}</div>
    </div>
  );
}

function renderAuthCallbackPage(
  initialEntry = `${ROUTES.AUTH_CALLBACK}?code=oauth-code-123`
) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path={ROUTES.AUTH_CALLBACK} element={<AuthCallbackPage />} />
        <Route
          path={ROUTES.CUSTOMERS}
          element={<DestinationProbe label="Customers Destination" />}
        />
        <Route
          path={ROUTES.LOGIN}
          element={<DestinationProbe label="Login Destination" />}
        />
      </Routes>
    </MemoryRouter>
  );
}

describe('PR #16 AuthCallbackPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthMock.mockReturnValue({
      isAuthenticated: false,
      loading: true,
      profile: null,
      session: null,
    });
  });

  it('displays a loading spinner while OAuth session exchange is pending', () => {
    exchangeOAuthSessionMock.mockImplementation(() => new Promise(() => {}));

    renderAuthCallbackPage();

    expect(
      screen.getByRole('heading', { name: /Auth Callback/i })
    ).toBeInTheDocument();
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(/Completing sign-in\.\.\./i);
    expect(status.querySelector('svg')).toBeInTheDocument();
    expect(screen.queryByText('Customers Destination')).not.toBeInTheDocument();
    expect(screen.queryByText('Login Destination')).not.toBeInTheDocument();
  });

  it('keeps displaying loading status while AuthContext login guard is still loading', async () => {
    exchangeOAuthSessionMock.mockResolvedValue({
      data: {
        session: { user: { id: 'user-pending-1' } },
        user: { id: 'user-pending-1' },
      },
      error: null,
    });
    useAuthMock.mockReturnValue({
      isAuthenticated: false,
      loading: true,
      profile: null,
      session: null,
    });

    renderAuthCallbackPage();

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        /Verifying account access\.\.\./i
      );
    });

    expect(screen.queryByText('Customers Destination')).not.toBeInTheDocument();
    expect(screen.queryByText('Login Destination')).not.toBeInTheDocument();
  });

  it('redirects ACTIVE authenticated users to ROUTES.CUSTOMERS with replace: true', async () => {
    exchangeOAuthSessionMock.mockResolvedValue({
      data: {
        session: { user: { id: 'user-active-1' } },
        user: { id: 'user-active-1' },
      },
      error: null,
    });
    useAuthMock.mockReturnValue({
      isAuthenticated: true,
      loading: false,
      profile: {
        userId: 'user-active-1',
        record_status: RECORD_STATUS.ACTIVE,
      },
      session: { user: { id: 'user-active-1' } },
    });

    renderAuthCallbackPage(`${ROUTES.AUTH_CALLBACK}?code=oauth-code-123`);

    await waitFor(() => {
      expect(screen.getByText('Customers Destination')).toBeInTheDocument();
    });

    expect(exchangeOAuthSessionMock).toHaveBeenCalledWith(
      `${ROUTES.AUTH_CALLBACK}?code=oauth-code-123`
    );
    expect(screen.getByTestId('destination-url')).toHaveTextContent(
      ROUTES.CUSTOMERS
    );
    expect(screen.getByTestId('navigation-type')).toHaveTextContent('REPLACE');
  });

  it('redirects INACTIVE users to /login?error=inactive with replace: true', async () => {
    exchangeOAuthSessionMock.mockResolvedValue({
      data: {
        session: { user: { id: 'user-inactive-1' } },
        user: { id: 'user-inactive-1' },
      },
      error: null,
    });
    useAuthMock.mockReturnValue({
      isAuthenticated: false,
      loading: false,
      profile: {
        userId: 'user-inactive-1',
        record_status: RECORD_STATUS.INACTIVE,
      },
      session: null,
    });

    renderAuthCallbackPage();

    await waitFor(() => {
      expect(screen.getByText('Login Destination')).toBeInTheDocument();
    });

    expect(screen.getByTestId('destination-url')).toHaveTextContent(
      `${ROUTES.LOGIN}?error=inactive`
    );
    expect(screen.getByTestId('navigation-type')).toHaveTextContent('REPLACE');
  });

  it('redirects unauthorized users without a profile to /login?error=inactive with replace: true', async () => {
    exchangeOAuthSessionMock.mockResolvedValue({
      data: {
        session: { user: { id: 'user-missing-1' } },
        user: { id: 'user-missing-1' },
      },
      error: null,
    });
    useAuthMock.mockReturnValue({
      isAuthenticated: false,
      loading: false,
      profile: null,
      session: null,
    });

    renderAuthCallbackPage();

    await waitFor(() => {
      expect(screen.getByText('Login Destination')).toBeInTheDocument();
    });

    expect(screen.getByTestId('destination-url')).toHaveTextContent(
      `${ROUTES.LOGIN}?error=inactive`
    );
    expect(screen.getByTestId('navigation-type')).toHaveTextContent('REPLACE');
  });

  it('displays an actionable error and link to ROUTES.LOGIN when OAuth exchange returns an error', async () => {
    const user = userEvent.setup();
    exchangeOAuthSessionMock.mockResolvedValue({
      data: null,
      error: new Error('Invalid or expired OAuth authorization code.'),
    });

    renderAuthCallbackPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/Authentication failed/i);
    expect(alert).toHaveTextContent(
      'Invalid or expired OAuth authorization code.'
    );

    const loginLink = screen.getByRole('link', { name: /Back to Login/i });
    expect(loginLink).toHaveAttribute('href', ROUTES.LOGIN);
    expect(screen.queryByText('Customers Destination')).not.toBeInTheDocument();
    expect(screen.queryByText('Login Destination')).not.toBeInTheDocument();

    await user.click(loginLink);
    await waitFor(() => {
      expect(screen.getByText('Login Destination')).toBeInTheDocument();
    });
  });

  it('displays an error alert and login link when OAuth exchange rejects or returns no session', async () => {
    exchangeOAuthSessionMock.mockRejectedValueOnce(
      new Error('Network error during OAuth exchange')
    );

    const { unmount } = renderAuthCallbackPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Network error during OAuth exchange');
    expect(
      screen.getByRole('link', { name: /Back to Login/i })
    ).toHaveAttribute('href', ROUTES.LOGIN);

    unmount();

    exchangeOAuthSessionMock.mockResolvedValueOnce({
      data: { session: null, user: null },
      error: null,
    });

    renderAuthCallbackPage();

    const missingSessionAlert = await screen.findByRole('alert');
    expect(missingSessionAlert).toHaveTextContent(
      /No active authentication session was found/i
    );
    expect(
      screen.getByRole('link', { name: /Back to Login/i })
    ).toHaveAttribute('href', ROUTES.LOGIN);
  });
});
