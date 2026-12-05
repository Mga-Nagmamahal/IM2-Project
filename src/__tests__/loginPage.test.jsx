import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ROUTES } from '../constants/cmsContract';

const { signInWithEmailMock, signInWithGoogleMock, useAuthMock } = vi.hoisted(
  () => ({
    signInWithEmailMock: vi.fn(),
    signInWithGoogleMock: vi.fn(),
    useAuthMock: vi.fn(),
  })
);

vi.mock('../services/authService', () => ({
  signInWithEmail: signInWithEmailMock,
  signInWithGoogle: signInWithGoogleMock,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

import LoginPage from '../pages/LoginPage.jsx';

function renderLoginPage(initialEntry = ROUTES.LOGIN) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path={ROUTES.LOGIN} element={<LoginPage />} />
        <Route
          path={ROUTES.CUSTOMERS}
          element={<div>Customers Destination</div>}
        />
        <Route
          path={ROUTES.REGISTER}
          element={<div>Register Destination</div>}
        />
      </Routes>
    </MemoryRouter>
  );
}

describe('PR #13 LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthMock.mockReturnValue({ isAuthenticated: false, loading: false });
    signInWithEmailMock.mockResolvedValue({ data: { session: {} }, error: null });
    signInWithGoogleMock.mockResolvedValue({ data: { provider: 'google' }, error: null });
  });

  it('validates empty inputs client-side without calling signInWithEmail', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    await user.click(screen.getByRole('button', { name: /^Sign in$/i }));

    expect(screen.getByText('Email is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();
    expect(signInWithEmailMock).not.toHaveBeenCalled();
  });

  it('validates invalid email format client-side without calling signInWithEmail', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    await user.type(screen.getByLabelText(/email/i), 'invalid-email');
    await user.type(screen.getByLabelText(/password/i), 'secret123');
    await user.click(screen.getByRole('button', { name: /^Sign in$/i }));

    expect(
      screen.getByText('Please enter a valid email address.')
    ).toBeInTheDocument();
    expect(signInWithEmailMock).not.toHaveBeenCalled();
  });

  it('requires password when email is valid without calling signInWithEmail', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    await user.type(screen.getByLabelText(/email/i), 'user@example.com');
    await user.click(screen.getByRole('button', { name: /^Sign in$/i }));

    expect(screen.getByText('Password is required.')).toBeInTheDocument();
    expect(signInWithEmailMock).not.toHaveBeenCalled();
  });

  it('submits valid credentials with loading state and calls signInWithEmail', async () => {
    const user = userEvent.setup();
    let resolveSignIn;
    signInWithEmailMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSignIn = resolve;
        })
    );

    renderLoginPage();

    await user.type(screen.getByLabelText(/email/i), '  admin@hope.com  ');
    await user.type(screen.getByLabelText(/password/i), 'password123');
    await user.click(screen.getByRole('button', { name: /^Sign in$/i }));

    expect(signInWithEmailMock).toHaveBeenCalledWith(
      'admin@hope.com',
      'password123'
    );
    expect(
      screen.getByRole('button', { name: /Signing in\.\.\./i })
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: /Sign in with Google/i })
    ).toBeDisabled();

    resolveSignIn({ data: { session: {} }, error: null });

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /^Sign in$/i })
      ).toBeEnabled();
    });
  });

  it('displays an inline error alert when signInWithEmail returns an error', async () => {
    const user = userEvent.setup();
    signInWithEmailMock.mockResolvedValue({
      data: null,
      error: new Error('Invalid login credentials'),
    });

    renderLoginPage();

    await user.type(screen.getByLabelText(/email/i), 'user@example.com');
    await user.type(screen.getByLabelText(/password/i), 'wrongpass');
    await user.click(screen.getByRole('button', { name: /^Sign in$/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Invalid login credentials');
  });

  it('displays the inactive account warning banner when ?error=inactive is in the URL', () => {
    renderLoginPage(`${ROUTES.LOGIN}?error=inactive`);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/inactive/i);
    expect(alert).toHaveTextContent(/administrator approval/i);
  });

  it('does not display the inactive account warning banner on normal /login', () => {
    renderLoginPage(ROUTES.LOGIN);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('calls signInWithGoogle when clicking Sign in with Google and shows returned OAuth error', async () => {
    const user = userEvent.setup();
    signInWithGoogleMock.mockResolvedValueOnce({
      data: { url: 'https://accounts.google.com' },
      error: null,
    });

    renderLoginPage();

    await user.click(
      screen.getByRole('button', { name: /Sign in with Google/i })
    );
    expect(signInWithGoogleMock).toHaveBeenCalledTimes(1);

    signInWithGoogleMock.mockResolvedValueOnce({
      data: null,
      error: new Error('Google OAuth unavailable'),
    });

    await user.click(
      screen.getByRole('button', { name: /Sign in with Google/i })
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Google OAuth unavailable');
  });

  it('redirects to ROUTES.CUSTOMERS when already authenticated and not loading', () => {
    useAuthMock.mockReturnValue({ isAuthenticated: true, loading: false });
    renderLoginPage();

    expect(screen.getByText('Customers Destination')).toBeInTheDocument();
  });

  it('does not redirect while auth state is still loading', () => {
    useAuthMock.mockReturnValue({ isAuthenticated: true, loading: true });
    renderLoginPage();

    expect(screen.getByRole('heading', { name: /Login/i })).toBeInTheDocument();
    expect(screen.queryByText('Customers Destination')).not.toBeInTheDocument();
  });

  it('navigates to ROUTES.REGISTER when clicking the register link', async () => {
    const user = userEvent.setup();
    renderLoginPage();

    const registerLink = screen.getByRole('link', { name: /Register/i });
    expect(registerLink).toHaveAttribute('href', ROUTES.REGISTER);

    await user.click(registerLink);
    expect(screen.getByText('Register Destination')).toBeInTheDocument();
  });
});
