import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { ROUTES } from '../constants/cmsContract';
import { useAuth } from '../context/AuthContext';
import { signInWithEmail, signInWithGoogle } from '../services/authService';

const MAX_EMAIL_LENGTH = 100;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function useSafeAuth() {
  try {
    return useAuth();
  } catch (err) {
    if (err instanceof Error && /AuthProvider/i.test(err.message)) {
      return { isAuthenticated: false, loading: false };
    }
    throw err;
  }
}

function validateForm(emailValue, passwordValue) {
  const errors = {};
  const trimmedEmail = typeof emailValue === 'string' ? emailValue.trim() : '';

  if (!trimmedEmail) {
    errors.email = 'Email is required.';
  } else if (trimmedEmail.length > MAX_EMAIL_LENGTH) {
    errors.email = 'Email must be 100 characters or fewer.';
  } else if (!EMAIL_REGEX.test(trimmedEmail)) {
    errors.email = 'Please enter a valid email address.';
  }

  if (!passwordValue) {
    errors.password = 'Password is required.';
  }

  return errors;
}

function GoogleIcon() {
  return (
    <svg
      className="h-4 w-4 shrink-0"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.96H1.27v3.11A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.27V6.62H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4.01-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.62l4.01 3.11C6.23 6.88 8.88 4.77 12 4.77Z"
      />
    </svg>
  );
}

function LoadingSpinner() {
  return (
    <svg
      className="h-4 w-4 animate-spin"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4Z"
      />
    </svg>
  );
}

export default function LoginPage() {
  const { isAuthenticated, loading } = useSafeAuth();
  const [searchParams] = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [authError, setAuthError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  if (!loading && isAuthenticated) {
    return <Navigate to={ROUTES.CUSTOMERS} replace />;
  }

  const isInactiveAccount = searchParams.get('error') === 'inactive';
  const isBusy = isSubmitting || isGoogleLoading;

  const handleEmailChange = (event) => {
    setEmail(event.target.value);
    if (fieldErrors.email) {
      setFieldErrors((prev) => ({ ...prev, email: undefined }));
    }
    if (authError) {
      setAuthError('');
    }
  };

  const handlePasswordChange = (event) => {
    setPassword(event.target.value);
    if (fieldErrors.password) {
      setFieldErrors((prev) => ({ ...prev, password: undefined }));
    }
    if (authError) {
      setAuthError('');
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const errors = validateForm(email, password);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setAuthError('');
      return;
    }

    setFieldErrors({});
    setAuthError('');
    setIsSubmitting(true);

    try {
      const result = await signInWithEmail(email.trim(), password);
      if (result?.error) {
        setAuthError(
          result.error.message || 'Unable to sign in. Please try again.'
        );
      }
    } catch (err) {
      setAuthError(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to sign in. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthError('');
    setIsGoogleLoading(true);

    try {
      const result = await signInWithGoogle();
      if (result?.error) {
        setAuthError(
          result.error.message || 'Unable to sign in with Google.'
        );
      }
    } catch (err) {
      setAuthError(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to sign in with Google.'
      );
    } finally {
      setIsGoogleLoading(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-8 sm:px-6 lg:px-8 text-slate-900">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            HOPE, Inc. CMS
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Login
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Sign in with your account credentials to continue.
          </p>
        </div>

        {isInactiveAccount && (
          <div
            role="alert"
            className="mb-5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <p className="font-medium">Account inactive</p>
            <p className="mt-0.5 text-amber-800">
              Your account is currently inactive and awaiting administrator
              approval before you can sign in.
            </p>
          </div>
        )}

        {authError && (
          <div
            role="alert"
            className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {authError}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="block text-sm font-medium text-slate-700"
            >
              Email
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={handleEmailChange}
              disabled={isBusy}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={
                fieldErrors.email ? 'login-email-error' : undefined
              }
              placeholder="name@company.com"
              className={`mt-1.5 block w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 shadow-xs transition focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 ${
                fieldErrors.email
                  ? 'border-red-400 focus:border-red-500'
                  : 'border-slate-300 focus:border-slate-900'
              }`}
            />
            {fieldErrors.email && (
              <p
                id="login-email-error"
                className="mt-1.5 text-xs font-medium text-red-600"
              >
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-slate-700"
            >
              Password
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={handlePasswordChange}
              disabled={isBusy}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={
                fieldErrors.password ? 'login-password-error' : undefined
              }
              placeholder="Enter your password"
              className={`mt-1.5 block w-full rounded-lg border px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 shadow-xs transition focus:outline-none focus:ring-2 focus:ring-slate-900/15 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 ${
                fieldErrors.password
                  ? 'border-red-400 focus:border-red-500'
                  : 'border-slate-300 focus:border-slate-900'
              }`}
            />
            {fieldErrors.password && (
              <p
                id="login-password-error"
                className="mt-1.5 text-xs font-medium text-red-600"
              >
                {fieldErrors.password}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isBusy}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <LoadingSpinner />
                <span>Signing in...</span>
              </>
            ) : (
              'Sign in'
            )}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200" />
          <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
            or
          </span>
          <div className="h-px flex-1 bg-slate-200" />
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={isBusy}
          className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <GoogleIcon />
          <span>{isGoogleLoading ? 'Redirecting...' : 'Sign in with Google'}</span>
        </button>

        <p className="mt-6 text-center text-sm text-slate-600">
          Don&apos;t have an account?{' '}
          <Link
            to={ROUTES.REGISTER}
            className="font-medium text-slate-900 underline underline-offset-4 hover:text-slate-700"
          >
            Register
          </Link>
        </p>
      </div>
    </main>
  );
}
