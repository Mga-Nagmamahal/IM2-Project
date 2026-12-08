import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import {
  RECORD_STATUS,
  RIGHTS,
  TABLES,
  USER_TYPES,
} from '../constants/cmsContract';

const { eqMock, selectMock, fromMock, useAuthMock } = vi.hoisted(() => {
  const eq = vi.fn();
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  const useAuth = vi.fn();

  return {
    eqMock: eq,
    selectMock: select,
    fromMock: from,
    useAuthMock: useAuth,
  };
});

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    from: fromMock,
  },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

import ErrorBoundary from '../components/ErrorBoundary.jsx';
import LoadingSpinner from '../components/LoadingSpinner.jsx';
import RightGate from '../components/RightGate.jsx';
import { UserRightsProvider, useRights } from '../context/UserRightsContext.jsx';

function createAuthState({
  userId = 'user-1',
  userType = USER_TYPES.USER,
  recordStatus = RECORD_STATUS.ACTIVE,
  authenticated = true,
  loading = false,
} = {}) {
  if (!authenticated) {
    return {
      session: null,
      user: null,
      profile: null,
      loading,
      isAuthenticated: false,
    };
  }

  return {
    session: { user: { id: userId } },
    user: { id: userId },
    profile: {
      userId,
      user_type: userType,
      record_status: recordStatus,
    },
    loading,
    isAuthenticated: recordStatus === RECORD_STATUS.ACTIVE,
  };
}

function Bomb({ shouldThrow }) {
  if (shouldThrow) {
    throw new Error('Simulated render crash');
  }
  return <div>Recovered view</div>;
}

function RefreshRightsButton() {
  const { refreshRights } = useRights();
  return (
    <button type="button" onClick={() => void refreshRights()}>
      Refresh Rights
    </button>
  );
}

describe('PR #29 LoadingSpinner, ErrorBoundary, and UserRightsProvider Integration', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    useAuthMock.mockReturnValue(createAuthState({ authenticated: false }));
    eqMock.mockResolvedValue({ data: [], error: null });
  });

  afterEach(() => {
    if (consoleErrorSpy) {
      consoleErrorSpy.mockRestore();
      consoleErrorSpy = undefined;
    }
  });

  describe('LoadingSpinner', () => {
    it('renders accessible status role, default label, and hidden svg', () => {
      const { container } = render(<LoadingSpinner />);

      const status = screen.getByRole('status');
      expect(status).toHaveTextContent('Loading...');
      const svg = container.querySelector('svg');
      expect(svg).toHaveAttribute('aria-hidden', 'true');
      expect(svg).toHaveClass('h-6', 'w-6');
    });

    it('supports custom label, size variants, empty sr-only label, and fullScreen', () => {
      const { container, rerender } = render(
        <LoadingSpinner size="lg" label="Syncing permissions..." fullScreen />
      );

      expect(screen.getByRole('status')).toHaveTextContent('Syncing permissions...');
      expect(container.firstChild).toHaveClass('min-h-screen');
      expect(container.querySelector('svg')).toHaveClass('h-8', 'w-8');

      rerender(<LoadingSpinner size="sm" label="" />);
      expect(container.querySelector('svg')).toHaveClass('h-4', 'w-4');
      expect(screen.getByText('Loading...')).toHaveClass('sr-only');
    });
  });

  describe('ErrorBoundary', () => {
    it('renders children normally when no error is thrown', () => {
      render(
        <ErrorBoundary>
          <div>Healthy content</div>
        </ErrorBoundary>
      );

      expect(screen.getByText('Healthy content')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('catches render errors, renders fallback UI, and resets on Try Again', async () => {
      consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const user = userEvent.setup();
      const onError = vi.fn();
      const onReset = vi.fn();

      let shouldThrow = true;
      function ToggleBomb() {
        return <Bomb shouldThrow={shouldThrow} />;
      }

      render(
        <ErrorBoundary onError={onError} onReset={onReset}>
          <ToggleBomb />
        </ErrorBoundary>
      );

      const alert = screen.getByRole('alert');
      expect(alert).toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: /Something went wrong/i })
      ).toBeInTheDocument();
      expect(screen.getByText('Simulated render crash')).toBeInTheDocument();
      expect(onError).toHaveBeenCalledTimes(1);

      shouldThrow = false;
      await user.click(screen.getByRole('button', { name: /Try Again/i }));

      expect(onReset).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByText('Recovered view')).toBeInTheDocument();
    });

    it('supports a custom fallback render function with error and reset', async () => {
      consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const user = userEvent.setup();

      let shouldThrow = true;
      function Wrapper() {
        return <Bomb shouldThrow={shouldThrow} />;
      }

      render(
        <ErrorBoundary
          fallback={({ error, reset }) => (
            <div role="alert">
              <span>Custom error: {error.message}</span>
              <button
                type="button"
                onClick={() => {
                  shouldThrow = false;
                  reset();
                }}
              >
                Reset Boundary
              </button>
            </div>
          )}
        >
          <Wrapper />
        </ErrorBoundary>
      );

      expect(
        screen.getByText('Custom error: Simulated render crash')
      ).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Reset Boundary' }));
      expect(screen.getByText('Recovered view')).toBeInTheDocument();
    });
  });

  describe('RightGate + UserRightsProvider integration', () => {
    it('shows Checking permissions spinner while UserRightsProvider is loading and resolves dynamic rights', async () => {
      let resolveRights;
      const pendingQuery = new Promise((resolve) => {
        resolveRights = resolve;
      });
      eqMock.mockReturnValueOnce(pendingQuery);
      useAuthMock.mockReturnValue(
        createAuthState({ userId: 'user-dynamic-1', userType: USER_TYPES.USER })
      );

      render(
        <MemoryRouter>
          <UserRightsProvider>
            <RightGate rightCode={RIGHTS.CUST_ADD}>
              <button type="button">Add Customer</button>
            </RightGate>
            <RightGate rightCode={RIGHTS.ADM_USER}>
              <div>Admin Only Section</div>
            </RightGate>
          </UserRightsProvider>
        </MemoryRouter>
      );

      expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Checking permissions...').length).toBeGreaterThan(0);
      expect(
        screen.queryByRole('button', { name: 'Add Customer' })
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: /Access Denied/i })
      ).not.toBeInTheDocument();

      await act(async () => {
        resolveRights({
          data: [
            { rightCode: RIGHTS.CUST_VIEW, hasRight: 1 },
            { rightCode: RIGHTS.CUST_ADD, hasRight: 1 },
            { rightCode: RIGHTS.ADM_USER, hasRight: 0 },
          ],
          error: null,
        });
        await pendingQuery;
      });

      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: 'Add Customer' })
        ).toBeInTheDocument();
      });

      expect(fromMock).toHaveBeenCalledWith(TABLES.USER_MODULE_RIGHTS);
      expect(selectMock).toHaveBeenCalledWith('rightCode, hasRight');
      expect(eqMock).toHaveBeenCalledWith('userId', 'user-dynamic-1');

      expect(screen.queryByText('Admin Only Section')).not.toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: /Access Denied/i })
      ).toBeInTheDocument();
    });

    it('enforces dynamic UserModule_Rights over ADMIN role defaults', async () => {
      useAuthMock.mockReturnValue(
        createAuthState({ userId: 'admin-revoked-1', userType: USER_TYPES.ADMIN })
      );
      eqMock.mockResolvedValueOnce({
        data: [
          { rightCode: RIGHTS.CUST_VIEW, hasRight: 1 },
          { rightCode: RIGHTS.CUST_DEL, hasRight: 0 },
        ],
        error: null,
      });

      render(
        <MemoryRouter>
          <UserRightsProvider>
            <RightGate rightCode={RIGHTS.CUST_DEL}>
              <button type="button">Delete Customer</button>
            </RightGate>
          </UserRightsProvider>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(
          screen.getByRole('heading', { name: /Access Denied/i })
        ).toBeInTheDocument();
      });
      expect(
        screen.queryByRole('button', { name: 'Delete Customer' })
      ).not.toBeInTheDocument();
    });

    it('grants SUPERADMIN access through UserRightsProvider even when all DB rights are 0', async () => {
      useAuthMock.mockReturnValue(
        createAuthState({ userId: 'super-1', userType: USER_TYPES.SUPERADMIN })
      );
      eqMock.mockResolvedValueOnce({
        data: Object.values(RIGHTS).map((rightCode) => ({
          rightCode,
          hasRight: 0,
        })),
        error: null,
      });

      render(
        <MemoryRouter>
          <UserRightsProvider>
            <RightGate rightCode={RIGHTS.ADM_USER}>
              <div>Superadmin Console</div>
            </RightGate>
          </UserRightsProvider>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Superadmin Console')).toBeInTheDocument();
      });
    });

    it('updates RightGate dynamically when refreshRights loads newly granted rights', async () => {
      const user = userEvent.setup();
      useAuthMock.mockReturnValue(
        createAuthState({ userId: 'user-refresh-2', userType: USER_TYPES.USER })
      );
      eqMock
        .mockResolvedValueOnce({
          data: [{ rightCode: RIGHTS.CUST_EDIT, hasRight: 0 }],
          error: null,
        })
        .mockResolvedValueOnce({
          data: [{ rightCode: RIGHTS.CUST_EDIT, hasRight: 1 }],
          error: null,
        });

      render(
        <MemoryRouter>
          <UserRightsProvider>
            <RefreshRightsButton />
            <RightGate
              rightCode={RIGHTS.CUST_EDIT}
              fallback={<span>Edit Locked</span>}
            >
              <button type="button">Edit Customer</button>
            </RightGate>
          </UserRightsProvider>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('Edit Locked')).toBeInTheDocument();
      });
      expect(
        screen.queryByRole('button', { name: 'Edit Customer' })
      ).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Refresh Rights' }));

      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: 'Edit Customer' })
        ).toBeInTheDocument();
      });
      expect(screen.queryByText('Edit Locked')).not.toBeInTheDocument();
    });
  });
});
