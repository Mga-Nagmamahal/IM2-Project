import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RECORD_STATUS, RIGHTS, ROUTES, USER_TYPES } from '../constants/cmsContract';

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

import App from '../App.jsx';

describe('PR #01 Project Scaffold', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders the HOPE, Inc. CMS shell for an authenticated active user', () => {
    useAuthMock.mockReturnValue({
      session: { access_token: 'token-1' },
      user: { id: 'user-1', email: 'staff@hope.com' },
      profile: {
        userId: 'user-1',
        email: 'staff@hope.com',
        user_type: USER_TYPES.USER,
        record_status: RECORD_STATUS.ACTIVE,
      },
      loading: false,
      isAuthenticated: true,
      isActive: true,
      isSuperAdmin: false,
      hasRight: (code) => code === RIGHTS.CUST_VIEW,
      signOut: vi.fn().mockResolvedValue({ error: null }),
    });

    render(
      <MemoryRouter initialEntries={[ROUTES.CUSTOMERS]}>
        <App />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /HOPE, Inc\. CMS/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /^Customers$/i })
    ).toBeInTheDocument();
  });

  it('redirects unauthenticated users to LoginPage without defaulting isAuthenticated to true', () => {
    useAuthMock.mockReturnValue({
      session: null,
      user: null,
      profile: null,
      loading: false,
      isAuthenticated: false,
      isActive: false,
      isSuperAdmin: false,
      hasRight: () => false,
      signOut: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={[ROUTES.CUSTOMERS]}>
        <App />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /Login/i })).toBeInTheDocument();
    expect(
      screen.queryByRole('navigation', { name: /Primary navigation/i })
    ).not.toBeInTheDocument();
  });
});
