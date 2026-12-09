import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { RECORD_STATUS, ROUTES } from '../constants/cmsContract';
import { useAuth } from '../context/AuthContext';
import { exchangeOAuthSession } from '../services/authService';

const INACTIVE_LOGIN_REDIRECT = `${ROUTES.LOGIN}?error=inactive`;

function useSafeAuth() {
  try {
    return useAuth();
  } catch (err) {
    if (err instanceof Error && /AuthProvider/i.test(err.message)) {
      return {
        isAuthenticated: false,
        loading: false,
        profile: null,
        session: null,
      };
    }
    throw err;
  }
}

function LoadingSpinner() {
  return (
    <svg
      className="h-8 w-8 animate-spin text-slate-900"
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

export default function AuthCallbackPage() {
  const { isAuthenticated, loading: authLoading, profile } = useSafeAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [exchangeStatus, setExchangeStatus] = useState('pending');
  const [errorMessage, setErrorMessage] = useState('');
  const exchangePromiseRef = useRef(null);

  useEffect(() => {
    let isActive = true;
    const callbackUrl =
      location.search || location.hash
        ? `${location.pathname}${location.search}${location.hash}`
        : undefined;

    if (!exchangePromiseRef.current) {
      exchangePromiseRef.current = Promise.resolve().then(() =>
        exchangeOAuthSession(callbackUrl)
      );
    }

    exchangePromiseRef.current
      .then((result) => {
        if (!isActive) {
          return;
        }
        if (result?.error) {
          setErrorMessage(
            result.error.message ||
              'Unable to complete sign-in. Please return to the login page and try again.'
          );
          setExchangeStatus('error');
          return;
        }
        if (!result?.data?.session) {
          setErrorMessage(
            'No active authentication session was found. Please sign in again.'
          );
          setExchangeStatus('error');
          return;
        }
        setExchangeStatus('resolved');
      })
      .catch((err) => {
        if (!isActive) {
          return;
        }
        setErrorMessage(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to complete sign-in. Please return to the login page and try again.'
        );
        setExchangeStatus('error');
      });

    return () => {
      isActive = false;
    };
  }, [location.pathname, location.search, location.hash]);

  useEffect(() => {
    if (exchangeStatus !== 'resolved' || authLoading) {
      return;
    }

    const isUserActive =
      Boolean(isAuthenticated) &&
      (!profile || profile.record_status === RECORD_STATUS.ACTIVE);

    if (isUserActive) {
      navigate(ROUTES.CUSTOMERS, { replace: true });
      return;
    }

    if (profile && profile.record_status !== RECORD_STATUS.ACTIVE) {
      navigate(INACTIVE_LOGIN_REDIRECT, { replace: true });
      return;
    }

    const timerId = setTimeout(() => {
      navigate(INACTIVE_LOGIN_REDIRECT, { replace: true });
    }, 50);

    return () => {
      clearTimeout(timerId);
    };
  }, [exchangeStatus, authLoading, isAuthenticated, profile, navigate]);

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-8 sm:px-6 lg:px-8 text-slate-900">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm text-center">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          HOPE, Inc. CMS
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
          Auth Callback
        </h1>

        {exchangeStatus === 'error' ? (
          <div className="mt-6 space-y-5">
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-left text-sm text-red-800"
            >
              <p className="font-medium">Authentication failed</p>
              <p className="mt-0.5">{errorMessage}</p>
            </div>
            <p className="text-sm text-slate-600">
              Please return to the login page to sign in again.
            </p>
            <Link
              to={ROUTES.LOGIN}
              className="inline-flex w-full items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2"
            >
              Back to Login
            </Link>
          </div>
        ) : (
          <div
            role="status"
            aria-live="polite"
            className="mt-6 flex flex-col items-center gap-3"
          >
            <LoadingSpinner />
            <p className="text-sm font-medium text-slate-700">
              {exchangeStatus === 'pending'
                ? 'Completing sign-in...'
                : 'Verifying account access...'}
            </p>
            <p className="text-xs text-slate-500">
              Please wait while we verify your session and account status.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
