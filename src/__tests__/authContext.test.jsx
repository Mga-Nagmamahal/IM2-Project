import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { RECORD_STATUS, ROUTES, TABLES } from '../constants/cmsContract';

const {
  authStateListeners,
  unsubscribeMock,
  onAuthStateChangeMock,
  getSessionMock,
  signOutMock,
  maybeSingleMock,
  eqMock,
  selectMock,
  fromMock,
} = vi.hoisted(() => {
  const listeners = new Set();
  const unsubscribe = vi.fn(() => {
    listeners.clear();
  });
  const onAuthStateChange = vi.fn((callback) => {
    listeners.add(callback);
    return {
      data: {
        subscription: {
          unsubscribe,
        },
      },
    };
  });
  const getSession = vi.fn();
  const signOut = vi.fn();
  const maybeSingle = vi.fn();
  const eq = vi.fn(() => ({ maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));

  return {
    authStateListeners: listeners,
    unsubscribeMock: unsubscribe,
    onAuthStateChangeMock: onAuthStateChange,
    getSessionMock: getSession,
    signOutMock: signOut,
    maybeSingleMock: maybeSingle,
    eqMock: eq,
    selectMock: select,
    fromMock: from,
  };
});

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    auth: {
      onAuthStateChange: onAuthStateChangeMock,
      getSession: getSessionMock,
      signOut: signOutMock,
    },
    from: fromMock,
  },
}));

import { AuthProvider, useAuth } from '../context/AuthContext.jsx';

function AuthStateProbe() {
  const { session, user, profile, loading, isAuthenticated } = useAuth();
  const location = useLocation();

  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="authenticated">{String(isAuthenticated)}</span>
      <span data-testid="user-id">{user?.id ?? 'none'}</span>
      <span data-testid="has-session">{String(Boolean(session))}</span>
      <span data-testid="profile-status">{profile?.record_status ?? 'none'}</span>
      <span data-testid="location">{`${location.pathname}${location.search}`}</span>
    </div>
  );
}

function renderWithAuth(initialPath = ROUTES.CUSTOMERS) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <AuthStateProbe />
      </AuthProvider>
    </MemoryRouter>
  );
}

async function emitAuthEvent(event, session) {
  await act(async () => {
    authStateListeners.forEach((cb) => cb(event, session));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe('PR #09 AuthContext', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authStateListeners.clear();
    getSessionMock.mockResolvedValue({ data: { session: null }, error: null });
    signOutMock.mockResolvedValue({ error: null });
  });

  it('subscribes to supabase.auth.onAuthStateChange on mount and unsubscribes on unmount', () => {
    const { unmount } = renderWithAuth();

    expect(onAuthStateChangeMock).toHaveBeenCalledTimes(1);
    expect(unsubscribeMock).not.toHaveBeenCalled();

    unmount();
    expect(unsubscribeMock).toHaveBeenCalledTimes(1);
  });

  it('allows SIGNED_IN when user profile record_status is ACTIVE', async () => {
    const session = { user: { id: 'user-active-1' } };
    const activeProfile = {
      userId: 'user-active-1',
      firstName: 'Hope',
      lastName: 'Admin',
      username: 'hopeadmin',
      email: 'hopeadmin@example.com',
      user_type: 'ADMIN',
      record_status: RECORD_STATUS.ACTIVE,
      stamp: null,
    };

    maybeSingleMock.mockResolvedValue({ data: activeProfile, error: null });

    renderWithAuth(ROUTES.CUSTOMERS);

    await emitAuthEvent('SIGNED_IN', session);

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    expect(fromMock).toHaveBeenCalledWith(TABLES.USER);
    expect(selectMock).toHaveBeenCalled();
    expect(eqMock).toHaveBeenCalledWith('userId', 'user-active-1');
    expect(screen.getByTestId('authenticated')).toHaveTextContent('true');
    expect(screen.getByTestId('has-session')).toHaveTextContent('true');
    expect(screen.getByTestId('user-id')).toHaveTextContent('user-active-1');
    expect(screen.getByTestId('profile-status')).toHaveTextContent(
      RECORD_STATUS.ACTIVE
    );
    expect(screen.getByTestId('location')).toHaveTextContent(ROUTES.CUSTOMERS);
    expect(signOutMock).not.toHaveBeenCalled();
  });

  it('signs out and redirects to /login?error=inactive when record_status is INACTIVE', async () => {
    const session = { user: { id: 'user-inactive-1' } };
    const inactiveProfile = {
      userId: 'user-inactive-1',
      firstName: 'Pending',
      lastName: 'User',
      username: 'pendinguser',
      email: 'pending@example.com',
      user_type: 'USER',
      record_status: RECORD_STATUS.INACTIVE,
      stamp: null,
    };

    maybeSingleMock.mockResolvedValue({ data: inactiveProfile, error: null });

    renderWithAuth(ROUTES.CUSTOMERS);

    await emitAuthEvent('SIGNED_IN', session);

    await waitFor(() => {
      expect(signOutMock).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('location')).toHaveTextContent(
        `${ROUTES.LOGIN}?error=inactive`
      );
    });

    expect(screen.getByTestId('authenticated')).toHaveTextContent('false');
    expect(screen.getByTestId('has-session')).toHaveTextContent('false');
    expect(screen.getByTestId('user-id')).toHaveTextContent('none');
    expect(screen.getByTestId('profile-status')).toHaveTextContent('none');
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('signs out and redirects to /login?error=inactive when user profile is missing', async () => {
    const session = { user: { id: 'user-missing-1' } };
    maybeSingleMock.mockResolvedValue({ data: null, error: null });

    renderWithAuth(ROUTES.CUSTOMERS);

    await emitAuthEvent('SIGNED_IN', session);

    await waitFor(() => {
      expect(signOutMock).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('location')).toHaveTextContent(
        `${ROUTES.LOGIN}?error=inactive`
      );
    });

    expect(screen.getByTestId('authenticated')).toHaveTextContent('false');
    expect(screen.getByTestId('has-session')).toHaveTextContent('false');
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('clears session and profile on SIGNED_OUT without redirecting to inactive error', async () => {
    const session = { user: { id: 'user-active-2' } };
    maybeSingleMock.mockResolvedValue({
      data: {
        userId: 'user-active-2',
        user_type: 'USER',
        record_status: RECORD_STATUS.ACTIVE,
      },
      error: null,
    });

    renderWithAuth(ROUTES.CUSTOMERS);

    await emitAuthEvent('SIGNED_IN', session);

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('true');
    });

    await emitAuthEvent('SIGNED_OUT', null);

    await waitFor(() => {
      expect(screen.getByTestId('authenticated')).toHaveTextContent('false');
      expect(screen.getByTestId('has-session')).toHaveTextContent('false');
      expect(screen.getByTestId('profile-status')).toHaveTextContent('none');
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    expect(screen.getByTestId('location')).toHaveTextContent(ROUTES.CUSTOMERS);
    expect(signOutMock).not.toHaveBeenCalled();
  });

  it('throws when useAuth is used outside AuthProvider', () => {
    const consoleErrorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    function OutsideConsumer() {
      useAuth();
      return null;
    }

    expect(() => render(<OutsideConsumer />)).toThrow(
      /useAuth must be used within an AuthProvider/i
    );

    consoleErrorSpy.mockRestore();
  });
});
