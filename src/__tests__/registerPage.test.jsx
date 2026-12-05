import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ROUTES } from '../constants/cmsContract';

const { signUpWithEmailMock, signInWithGoogleMock } = vi.hoisted(() => ({
  signUpWithEmailMock: vi.fn(),
  signInWithGoogleMock: vi.fn(),
}));

vi.mock('../services/authService', () => ({
  signUpWithEmail: signUpWithEmailMock,
  signInWithGoogle: signInWithGoogleMock,
}));

import RegisterPage from '../pages/RegisterPage.jsx';

function renderRegisterPage(initialEntry = ROUTES.REGISTER) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path={ROUTES.REGISTER} element={<RegisterPage />} />
        <Route path={ROUTES.LOGIN} element={<div>Login Destination</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('PR #14 RegisterPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signUpWithEmailMock.mockResolvedValue({ data: { user: {} }, error: null });
    signInWithGoogleMock.mockResolvedValue({
      data: { provider: 'google' },
      error: null,
    });
  });

  it('validates empty required fields client-side without calling signUpWithEmail', async () => {
    const user = userEvent.setup();
    renderRegisterPage();

    await user.click(screen.getByRole('button', { name: /^Create account$/i }));

    expect(screen.getByText('First name is required.')).toBeInTheDocument();
    expect(screen.getByText('Last name is required.')).toBeInTheDocument();
    expect(screen.getByText('Username is required.')).toBeInTheDocument();
    expect(screen.getByText('Email is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();
    expect(signUpWithEmailMock).not.toHaveBeenCalled();
  });

  it('validates invalid email format and short password without calling signUpWithEmail', async () => {
    const user = userEvent.setup();
    renderRegisterPage();

    await user.type(screen.getByLabelText(/First Name/i), 'Juan');
    await user.type(screen.getByLabelText(/Last Name/i), 'Dela Cruz');
    await user.type(screen.getByLabelText(/Username/i), 'jdelacruz');
    await user.type(screen.getByLabelText(/Email/i), 'not-an-email');
    await user.type(screen.getByLabelText(/Password/i), '12345');

    await user.click(screen.getByRole('button', { name: /^Create account$/i }));

    expect(
      screen.getByText('Please enter a valid email address.')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Password must be at least 6 characters.')
    ).toBeInTheDocument();
    expect(signUpWithEmailMock).not.toHaveBeenCalled();
  });

  it('validates over-length name and username fields without calling signUpWithEmail', async () => {
    const user = userEvent.setup();
    const longText = 'a'.repeat(51);
    renderRegisterPage();

    await user.type(screen.getByLabelText(/First Name/i), longText);
    await user.type(screen.getByLabelText(/Last Name/i), longText);
    await user.type(screen.getByLabelText(/Username/i), longText);
    await user.type(screen.getByLabelText(/Email/i), 'juan@hope.com');
    await user.type(screen.getByLabelText(/Password/i), 'secret123');

    await user.click(screen.getByRole('button', { name: /^Create account$/i }));

    expect(
      screen.getByText('First name must be 50 characters or fewer.')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Last name must be 50 characters or fewer.')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Username must be 50 characters or fewer.')
    ).toBeInTheDocument();
    expect(signUpWithEmailMock).not.toHaveBeenCalled();
  });

  it('submits valid registration data with loading state and renders pending-approval state', async () => {
    const user = userEvent.setup();
    let resolveSignUp;
    signUpWithEmailMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSignUp = resolve;
        })
    );

    renderRegisterPage();

    await user.type(screen.getByLabelText(/First Name/i), '  Juan  ');
    await user.type(screen.getByLabelText(/Last Name/i), '  Dela Cruz  ');
    await user.type(screen.getByLabelText(/Username/i), '  jdelacruz  ');
    await user.type(screen.getByLabelText(/Email/i), '  juan@hope.com  ');
    await user.type(screen.getByLabelText(/Password/i), 'secret123');

    await user.click(screen.getByRole('button', { name: /^Create account$/i }));

    expect(signUpWithEmailMock).toHaveBeenCalledWith({
      firstName: 'Juan',
      lastName: 'Dela Cruz',
      username: 'jdelacruz',
      email: 'juan@hope.com',
      password: 'secret123',
    });

    expect(
      screen.getByRole('button', { name: /Creating account\.\.\./i })
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: /Sign up with Google/i })
    ).toBeDisabled();

    resolveSignUp({ data: { user: { id: 'user-1' } }, error: null });

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent(/Account created/i);
    expect(status).toHaveTextContent(/awaiting administrator approval/i);

    const loginLink = screen.getByRole('link', { name: /Back to Login/i });
    expect(loginLink).toHaveAttribute('href', ROUTES.LOGIN);
  });

  it('displays an inline error alert when signUpWithEmail returns an error', async () => {
    const user = userEvent.setup();
    signUpWithEmailMock.mockResolvedValue({
      data: null,
      error: new Error('An account with this email already exists.'),
    });

    renderRegisterPage();

    await user.type(screen.getByLabelText(/First Name/i), 'Juan');
    await user.type(screen.getByLabelText(/Last Name/i), 'Dela Cruz');
    await user.type(screen.getByLabelText(/Username/i), 'jdelacruz');
    await user.type(screen.getByLabelText(/Email/i), 'juan@hope.com');
    await user.type(screen.getByLabelText(/Password/i), 'secret123');

    await user.click(screen.getByRole('button', { name: /^Create account$/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'An account with this email already exists.'
    );
    expect(
      screen.getByRole('button', { name: /^Create account$/i })
    ).toBeEnabled();
  });

  it('calls signInWithGoogle when clicking Sign up with Google and displays returned OAuth error', async () => {
    const user = userEvent.setup();
    signInWithGoogleMock.mockResolvedValueOnce({
      data: { url: 'https://accounts.google.com' },
      error: null,
    });

    renderRegisterPage();

    await user.click(
      screen.getByRole('button', { name: /Sign up with Google/i })
    );
    expect(signInWithGoogleMock).toHaveBeenCalledTimes(1);

    signInWithGoogleMock.mockResolvedValueOnce({
      data: null,
      error: new Error('Google OAuth registration failed'),
    });

    await user.click(
      screen.getByRole('button', { name: /Sign up with Google/i })
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Google OAuth registration failed');
  });

  it('navigates to ROUTES.LOGIN when clicking the login link', async () => {
    const user = userEvent.setup();
    renderRegisterPage();

    const loginLink = screen.getByRole('link', { name: /^Login$/i });
    expect(loginLink).toHaveAttribute('href', ROUTES.LOGIN);

    await user.click(loginLink);
    await waitFor(() => {
      expect(screen.getByText('Login Destination')).toBeInTheDocument();
    });
  });
});
