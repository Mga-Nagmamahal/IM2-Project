import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { RECORD_STATUS, RIGHTS, TABLES, USER_TYPES } from '../constants/cmsContract';

const {
  eqMock,
  selectMock,
  fromMock,
  useAuthMock,
} = vi.hoisted(() => {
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

import { UserRightsProvider, useRights } from '../context/UserRightsContext.jsx';

const ALL_RIGHT_CODES = Object.values(RIGHTS);

function RightsProbe() {
  const { rights, loading, error, hasRight, isSuperAdmin, refreshRights } = useRights();

  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="error">{error ? String(error.message ?? error) : 'none'}</span>
      <span data-testid="is-superadmin">{String(isSuperAdmin)}</span>
      <span data-testid="rights-json">{JSON.stringify(rights)}</span>
      {ALL_RIGHT_CODES.map((code) => (
        <span key={code} data-testid={`has-${code}`}>
          {String(hasRight(code))}
        </span>
      ))}
      <button type="button" onClick={() => void refreshRights()}>
        Refresh Rights
      </button>
    </div>
  );
}

function createAuthState({
  userId = 'user-123',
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

describe('PR #27 UserRightsContext', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthMock.mockReturnValue(createAuthState({ authenticated: false }));
    eqMock.mockResolvedValue({ data: [], error: null });
  });

  it('exposes loading=true while querying and defaults all 9 rights to 0 until resolved', async () => {
    let resolveQuery;
    const pendingQuery = new Promise((resolve) => {
      resolveQuery = resolve;
    });
    eqMock.mockReturnValueOnce(pendingQuery);
    useAuthMock.mockReturnValue(createAuthState({ userId: 'user-loading-1' }));

    render(
      <UserRightsProvider>
        <RightsProbe />
      </UserRightsProvider>
    );

    expect(screen.getByTestId('loading')).toHaveTextContent('true');
    const initialRights = JSON.parse(screen.getByTestId('rights-json').textContent);
    for (const code of ALL_RIGHT_CODES) {
      expect(initialRights[code]).toBe(0);
      expect(screen.getByTestId(`has-${code}`)).toHaveTextContent('false');
    }

    await act(async () => {
      resolveQuery({
        data: [{ rightCode: RIGHTS.CUST_VIEW, hasRight: 1 }],
        error: null,
      });
      await pendingQuery;
    });

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });
    expect(screen.getByTestId(`has-${RIGHTS.CUST_VIEW}`)).toHaveTextContent('true');
  });

  it('queries UserModule_Rights and maps 0/1 flags for all 9 rights', async () => {
    useAuthMock.mockReturnValue(
      createAuthState({ userId: 'user-active-1', userType: USER_TYPES.ADMIN })
    );
    eqMock.mockResolvedValueOnce({
      data: [
        { rightCode: RIGHTS.CUST_VIEW, hasRight: 1 },
        { rightCode: RIGHTS.CUST_ADD, hasRight: 1 },
        { rightCode: RIGHTS.CUST_EDIT, hasRight: 0 },
        { rightCode: RIGHTS.CUST_DEL, hasRight: 0 },
        { rightCode: RIGHTS.SALES_VIEW, hasRight: 1 },
        { rightCode: RIGHTS.SD_VIEW, hasRight: 1 },
        { rightCode: RIGHTS.PROD_VIEW, hasRight: 1 },
        { rightCode: RIGHTS.PRICE_VIEW, hasRight: 0 },
        // Omit ADM_USER to confirm missing rows safely default to 0.
      ],
      error: null,
    });

    render(
      <UserRightsProvider>
        <RightsProbe />
      </UserRightsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    expect(fromMock).toHaveBeenCalledWith(TABLES.USER_MODULE_RIGHTS);
    expect(selectMock).toHaveBeenCalledWith('rightCode, hasRight');
    expect(eqMock).toHaveBeenCalledWith('userId', 'user-active-1');
    expect(screen.getByTestId('is-superadmin')).toHaveTextContent('false');
    expect(screen.getByTestId('error')).toHaveTextContent('none');

    const mapped = JSON.parse(screen.getByTestId('rights-json').textContent);
    expect(mapped).toEqual({
      [RIGHTS.CUST_VIEW]: 1,
      [RIGHTS.CUST_ADD]: 1,
      [RIGHTS.CUST_EDIT]: 0,
      [RIGHTS.CUST_DEL]: 0,
      [RIGHTS.SALES_VIEW]: 1,
      [RIGHTS.SD_VIEW]: 1,
      [RIGHTS.PROD_VIEW]: 1,
      [RIGHTS.PRICE_VIEW]: 0,
      [RIGHTS.ADM_USER]: 0,
    });

    expect(screen.getByTestId(`has-${RIGHTS.CUST_VIEW}`)).toHaveTextContent('true');
    expect(screen.getByTestId(`has-${RIGHTS.CUST_ADD}`)).toHaveTextContent('true');
    expect(screen.getByTestId(`has-${RIGHTS.CUST_EDIT}`)).toHaveTextContent('false');
    expect(screen.getByTestId(`has-${RIGHTS.CUST_DEL}`)).toHaveTextContent('false');
    expect(screen.getByTestId(`has-${RIGHTS.SALES_VIEW}`)).toHaveTextContent('true');
    expect(screen.getByTestId(`has-${RIGHTS.SD_VIEW}`)).toHaveTextContent('true');
    expect(screen.getByTestId(`has-${RIGHTS.PROD_VIEW}`)).toHaveTextContent('true');
    expect(screen.getByTestId(`has-${RIGHTS.PRICE_VIEW}`)).toHaveTextContent('false');
    expect(screen.getByTestId(`has-${RIGHTS.ADM_USER}`)).toHaveTextContent('false');
  });

  it('overrides hasRight to true for all rights when profile user_type is SUPERADMIN', async () => {
    useAuthMock.mockReturnValue(
      createAuthState({ userId: 'super-1', userType: USER_TYPES.SUPERADMIN })
    );
    eqMock.mockResolvedValueOnce({
      data: ALL_RIGHT_CODES.map((rightCode) => ({ rightCode, hasRight: 0 })),
      error: null,
    });

    render(
      <UserRightsProvider>
        <RightsProbe />
      </UserRightsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    expect(screen.getByTestId('is-superadmin')).toHaveTextContent('true');
    for (const code of ALL_RIGHT_CODES) {
      expect(screen.getByTestId(`has-${code}`)).toHaveTextContent('true');
    }
  });

  it('defaults all rights to 0 and captures error when query fails', async () => {
    useAuthMock.mockReturnValue(createAuthState({ userId: 'user-err-1' }));
    eqMock.mockResolvedValueOnce({
      data: null,
      error: { message: 'Failed to load rights' },
    });

    render(
      <UserRightsProvider>
        <RightsProbe />
      </UserRightsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });

    expect(screen.getByTestId('error')).toHaveTextContent('Failed to load rights');
    const mapped = JSON.parse(screen.getByTestId('rights-json').textContent);
    for (const code of ALL_RIGHT_CODES) {
      expect(mapped[code]).toBe(0);
      expect(screen.getByTestId(`has-${code}`)).toHaveTextContent('false');
    }
  });

  it('does not query when unauthenticated and resets rights on sign-out', async () => {
    useAuthMock.mockReturnValue(createAuthState({ authenticated: false }));

    const { rerender } = render(
      <UserRightsProvider>
        <RightsProbe />
      </UserRightsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });
    expect(fromMock).not.toHaveBeenCalled();

    useAuthMock.mockReturnValue(
      createAuthState({ userId: 'user-signout-1', userType: USER_TYPES.SUPERADMIN })
    );
    eqMock.mockResolvedValueOnce({
      data: [{ rightCode: RIGHTS.CUST_VIEW, hasRight: 1 }],
      error: null,
    });

    rerender(
      <UserRightsProvider>
        <RightsProbe />
      </UserRightsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
      expect(screen.getByTestId('is-superadmin')).toHaveTextContent('true');
    });
    expect(screen.getByTestId(`has-${RIGHTS.CUST_VIEW}`)).toHaveTextContent('true');

    useAuthMock.mockReturnValue(createAuthState({ authenticated: false }));
    rerender(
      <UserRightsProvider>
        <RightsProbe />
      </UserRightsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
      expect(screen.getByTestId('is-superadmin')).toHaveTextContent('false');
    });

    expect(screen.getByTestId('error')).toHaveTextContent('none');
    const resetRights = JSON.parse(screen.getByTestId('rights-json').textContent);
    for (const code of ALL_RIGHT_CODES) {
      expect(resetRights[code]).toBe(0);
      expect(screen.getByTestId(`has-${code}`)).toHaveTextContent('false');
    }
  });

  it('re-queries UserModule_Rights when refreshRights is called', async () => {
    useAuthMock.mockReturnValue(createAuthState({ userId: 'user-refresh-1' }));
    eqMock
      .mockResolvedValueOnce({
        data: [{ rightCode: RIGHTS.CUST_VIEW, hasRight: 1 }],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [
          { rightCode: RIGHTS.CUST_VIEW, hasRight: 1 },
          { rightCode: RIGHTS.CUST_EDIT, hasRight: 1 },
        ],
        error: null,
      });

    render(
      <UserRightsProvider>
        <RightsProbe />
      </UserRightsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    });
    expect(screen.getByTestId(`has-${RIGHTS.CUST_EDIT}`)).toHaveTextContent('false');

    await act(async () => {
      screen.getByRole('button', { name: 'Refresh Rights' }).click();
    });

    await waitFor(() => {
      expect(screen.getByTestId(`has-${RIGHTS.CUST_EDIT}`)).toHaveTextContent('true');
    });
    expect(eqMock).toHaveBeenCalledTimes(2);
  });

  it('throws when useRights is used outside UserRightsProvider', () => {
    const consoleErrorSpy = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    function OutsideConsumer() {
      useRights();
      return null;
    }

    expect(() => render(<OutsideConsumer />)).toThrow(
      /useRights must be used within a UserRightsProvider/i
    );

    consoleErrorSpy.mockRestore();
  });
});
