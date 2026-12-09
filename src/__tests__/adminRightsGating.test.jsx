import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import {
  MODULES,
  RECORD_STATUS,
  RIGHTS,
  ROUTES,
  TABLES,
  USER_TYPES,
} from '../constants/cmsContract';

const {
  eqMock,
  selectMock,
  fromMock,
  useAuthMock,
  getUsersMock,
  getUserRightsMock,
  activateUserMock,
  deactivateUserMock,
  updateUserRightMock,
  listCustomersMock,
} = vi.hoisted(() => {
  const eq = vi.fn();
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));

  return {
    eqMock: eq,
    selectMock: select,
    fromMock: from,
    useAuthMock: vi.fn(),
    getUsersMock: vi.fn(),
    getUserRightsMock: vi.fn(),
    activateUserMock: vi.fn(),
    deactivateUserMock: vi.fn(),
    updateUserRightMock: vi.fn(),
    listCustomersMock: vi.fn(),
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

vi.mock('../services/adminService', () => ({
  SUPERADMIN_MODIFICATION_ERROR: 'SUPERADMIN accounts cannot be modified',
  getUsers: getUsersMock,
  getUserRights: getUserRightsMock,
  activateUser: activateUserMock,
  deactivateUser: deactivateUserMock,
  updateUserRight: updateUserRightMock,
}));

vi.mock('../services/customerService', () => ({
  listCustomers: listCustomersMock,
  getCustomers: listCustomersMock,
  softDeleteCustomer: vi.fn(),
  restoreCustomer: vi.fn(),
  recoverCustomer: vi.fn(),
}));

vi.mock('../services/auditLogService', () => ({
  listAuditLogs: vi.fn().mockResolvedValue({ data: [], count: 0, error: null }),
  getRecordAuditHistory: vi.fn().mockResolvedValue({ data: [], count: 0, error: null }),
}));

import { UserRightsProvider } from '../context/UserRightsContext.jsx';
import App from '../App.jsx';
import AdminPage from '../pages/AdminPage.jsx';

const INACTIVE_REGULAR_USER = {
  userId: '11111111-1111-4111-8111-111111111111',
  firstName: 'Jane',
  lastName: 'Doe',
  username: 'jdoe',
  email: 'jdoe@hopeinc.com',
  user_type: USER_TYPES.USER,
  record_status: RECORD_STATUS.INACTIVE,
  stamp: 'ADD system 2026-12-03 08:30 AM',
};

const ACTIVE_REGULAR_USER = {
  userId: '44444444-4444-4444-8444-444444444444',
  firstName: 'Sam',
  lastName: 'User',
  username: 'suser',
  email: 'suser@hopeinc.com',
  user_type: USER_TYPES.USER,
  record_status: RECORD_STATUS.ACTIVE,
  stamp: 'ACTIVATE admin_hope 2026-12-04 11:00 AM',
};

const TARGET_USER_RIGHTS_ROWS = [
  {
    userId: INACTIVE_REGULAR_USER.userId,
    moduleCode: MODULES.CUST,
    rightCode: RIGHTS.CUST_VIEW,
    hasRight: 1,
  },
  {
    userId: INACTIVE_REGULAR_USER.userId,
    moduleCode: MODULES.CUST,
    rightCode: RIGHTS.CUST_ADD,
    hasRight: 0,
  },
  {
    userId: INACTIVE_REGULAR_USER.userId,
    moduleCode: MODULES.CUST,
    rightCode: RIGHTS.CUST_EDIT,
    hasRight: 0,
  },
  {
    userId: INACTIVE_REGULAR_USER.userId,
    moduleCode: MODULES.CUST,
    rightCode: RIGHTS.CUST_DEL,
    hasRight: 0,
  },
  {
    userId: INACTIVE_REGULAR_USER.userId,
    moduleCode: MODULES.SALES,
    rightCode: RIGHTS.SALES_VIEW,
    hasRight: 1,
  },
  {
    userId: INACTIVE_REGULAR_USER.userId,
    moduleCode: MODULES.SALES,
    rightCode: RIGHTS.SD_VIEW,
    hasRight: 1,
  },
  {
    userId: INACTIVE_REGULAR_USER.userId,
    moduleCode: MODULES.PROD,
    rightCode: RIGHTS.PROD_VIEW,
    hasRight: 1,
  },
  {
    userId: INACTIVE_REGULAR_USER.userId,
    moduleCode: MODULES.PROD,
    rightCode: RIGHTS.PRICE_VIEW,
    hasRight: 1,
  },
  {
    userId: INACTIVE_REGULAR_USER.userId,
    moduleCode: MODULES.ADM,
    rightCode: RIGHTS.ADM_USER,
    hasRight: 0,
  },
];

function buildRightsRows({ custView = 1, admUser = 0 } = {}) {
  return [
    {
      moduleCode: MODULES.CUST,
      rightCode: RIGHTS.CUST_VIEW,
      hasRight: custView,
    },
    { moduleCode: MODULES.CUST, rightCode: RIGHTS.CUST_ADD, hasRight: 0 },
    { moduleCode: MODULES.CUST, rightCode: RIGHTS.CUST_EDIT, hasRight: 0 },
    { moduleCode: MODULES.CUST, rightCode: RIGHTS.CUST_DEL, hasRight: 0 },
    { moduleCode: MODULES.SALES, rightCode: RIGHTS.SALES_VIEW, hasRight: 1 },
    { moduleCode: MODULES.SALES, rightCode: RIGHTS.SD_VIEW, hasRight: 1 },
    { moduleCode: MODULES.PROD, rightCode: RIGHTS.PROD_VIEW, hasRight: 1 },
    { moduleCode: MODULES.PROD, rightCode: RIGHTS.PRICE_VIEW, hasRight: 1 },
    {
      moduleCode: MODULES.ADM,
      rightCode: RIGHTS.ADM_USER,
      hasRight: admUser,
    },
  ];
}

function setAuthState({
  userType = USER_TYPES.USER,
  username = 'hope_actor',
  email = 'actor@hopeinc.com',
} = {}) {
  const userId = `actor-${userType.toLowerCase()}-1`;

  useAuthMock.mockReturnValue({
    session: { access_token: 'token-123', user: { id: userId, email } },
    user: { id: userId, email },
    profile: {
      userId,
      username,
      email,
      user_type: userType,
      record_status: RECORD_STATUS.ACTIVE,
    },
    loading: false,
    isAuthenticated: true,
    isActive: true,
    signOut: vi.fn().mockResolvedValue({ error: null }),
  });
}

function renderAppWithRights({
  userType,
  admUser = 0,
  custView = 1,
  initialEntry = ROUTES.ADMIN,
} = {}) {
  setAuthState({ userType });
  eqMock.mockResolvedValue({
    data: buildRightsRows({ custView, admUser }),
    error: null,
  });

  let observedLocation;
  function LocationSpy() {
    observedLocation = useLocation();
    return null;
  }

  const utils = render(
    <UserRightsProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <App />
        <LocationSpy />
      </MemoryRouter>
    </UserRightsProvider>
  );

  return {
    ...utils,
    getLocation: () => observedLocation,
  };
}

describe('PR #45 — Admin Module Route & Action Gating (ADM_USER)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listCustomersMock.mockResolvedValue({ data: [], count: 0, error: null });
    getUsersMock.mockResolvedValue({
      data: [INACTIVE_REGULAR_USER, ACTIVE_REGULAR_USER],
      error: null,
    });
    getUserRightsMock.mockResolvedValue({
      data: TARGET_USER_RIGHTS_ROWS,
      error: null,
    });
    activateUserMock.mockResolvedValue({
      data: {
        ...INACTIVE_REGULAR_USER,
        record_status: RECORD_STATUS.ACTIVE,
        stamp: 'ACTIVATE hope_actor 2026-12-07 06:15 AM',
      },
      error: null,
    });
    deactivateUserMock.mockResolvedValue({
      data: {
        ...ACTIVE_REGULAR_USER,
        record_status: RECORD_STATUS.INACTIVE,
        stamp: 'DEACTIVATE hope_actor 2026-12-07 06:16 AM',
      },
      error: null,
    });
    updateUserRightMock.mockResolvedValue({
      data: {
        userId: INACTIVE_REGULAR_USER.userId,
        moduleCode: MODULES.CUST,
        rightCode: RIGHTS.CUST_ADD,
        hasRight: 1,
      },
      error: null,
    });
  });

  it('redirects USER with ADM_USER=0 navigating to /admin to /customers', async () => {
    const { getLocation } = renderAppWithRights({
      userType: USER_TYPES.USER,
      admUser: 0,
      custView: 1,
      initialEntry: ROUTES.ADMIN,
    });

    await waitFor(() => {
      expect(getLocation().pathname).toBe(ROUTES.CUSTOMERS);
    });

    expect(fromMock).toHaveBeenCalledWith(TABLES.USER_MODULE_RIGHTS);
    expect(selectMock).toHaveBeenCalledWith('rightCode, hasRight');
    expect(
      screen.getByRole('heading', { name: /^Customers$/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /^Admin$/i })
    ).not.toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: /Primary navigation/i });
    expect(
      within(nav).queryByRole('link', { name: /^Admin$/i })
    ).not.toBeInTheDocument();
    expect(getUsersMock).not.toHaveBeenCalled();
  });

  it('redirects ADMIN with ADM_USER=0 navigating to /admin to /customers', async () => {
    const { getLocation } = renderAppWithRights({
      userType: USER_TYPES.ADMIN,
      admUser: 0,
      custView: 1,
      initialEntry: ROUTES.ADMIN,
    });

    await waitFor(() => {
      expect(getLocation().pathname).toBe(ROUTES.CUSTOMERS);
    });

    expect(
      screen.getByRole('heading', { name: /^Customers$/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /^Admin$/i })
    ).not.toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: /Primary navigation/i });
    expect(
      within(nav).queryByRole('link', { name: /^Admin$/i })
    ).not.toBeInTheDocument();
    expect(getUsersMock).not.toHaveBeenCalled();
  });

  it('allows ADMIN with ADM_USER=1 to access /admin and manage regular users', async () => {
    const user = userEvent.setup();
    const { getLocation } = renderAppWithRights({
      userType: USER_TYPES.ADMIN,
      admUser: 1,
      custView: 1,
      initialEntry: ROUTES.ADMIN,
    });

    expect(
      await screen.findByRole('heading', { name: /^Admin$/i })
    ).toBeInTheDocument();
    expect(getLocation().pathname).toBe(ROUTES.ADMIN);
    expect(getUsersMock).toHaveBeenCalledTimes(1);

    const nav = screen.getByRole('navigation', { name: /Primary navigation/i });
    expect(
      within(nav).getByRole('link', { name: /^Admin$/i })
    ).toHaveAttribute('href', ROUTES.ADMIN);

    expect(await screen.findByText('jdoe')).toBeInTheDocument();
    expect(screen.getByText('suser')).toBeInTheDocument();

    // Activate INACTIVE regular user
    const jdoeRow = screen.getByText('jdoe').closest('tr');
    await user.click(
      within(jdoeRow).getByRole('button', { name: /^Activate$/i })
    );
    expect(activateUserMock).toHaveBeenCalledWith(
      INACTIVE_REGULAR_USER.userId,
      'hope_actor'
    );
    await waitFor(() => {
      expect(within(jdoeRow).getByText('ACTIVE')).toBeInTheDocument();
    });

    // Deactivate ACTIVE regular user
    const suserRow = screen.getByText('suser').closest('tr');
    await user.click(
      within(suserRow).getByRole('button', { name: /^Deactivate$/i })
    );
    expect(deactivateUserMock).toHaveBeenCalledWith(
      ACTIVE_REGULAR_USER.userId,
      'hope_actor'
    );
    await waitFor(() => {
      expect(within(suserRow).getByText('INACTIVE')).toBeInTheDocument();
    });

    // Manage Rights modal toggle on regular user
    await user.click(
      within(jdoeRow).getByRole('button', { name: /Manage Rights/i })
    );
    const dialog = await screen.findByRole('dialog');
    const custAddSwitch = within(dialog).getByRole('switch', {
      name: /Toggle CUST_ADD/i,
    });
    await user.click(custAddSwitch);

    expect(updateUserRightMock).toHaveBeenCalledWith(
      INACTIVE_REGULAR_USER.userId,
      MODULES.CUST,
      RIGHTS.CUST_ADD,
      1
    );
    await waitFor(() => {
      expect(custAddSwitch).toHaveAttribute('aria-checked', 'true');
    });
  });

  it('allows SUPERADMIN to always access /admin even when ADM_USER row is 0', async () => {
    const user = userEvent.setup();
    const { getLocation } = renderAppWithRights({
      userType: USER_TYPES.SUPERADMIN,
      admUser: 0,
      custView: 0,
      initialEntry: ROUTES.ADMIN,
    });

    expect(
      await screen.findByRole('heading', { name: /^Admin$/i })
    ).toBeInTheDocument();
    expect(getLocation().pathname).toBe(ROUTES.ADMIN);
    expect(getUsersMock).toHaveBeenCalledTimes(1);

    const nav = screen.getByRole('navigation', { name: /Primary navigation/i });
    expect(
      within(nav).getByRole('link', { name: /^Admin$/i })
    ).toHaveAttribute('href', ROUTES.ADMIN);

    expect(await screen.findByText('jdoe')).toBeInTheDocument();
    const jdoeRow = screen.getByText('jdoe').closest('tr');
    await user.click(
      within(jdoeRow).getByRole('button', { name: /^Activate$/i })
    );
    expect(activateUserMock).toHaveBeenCalledWith(
      INACTIVE_REGULAR_USER.userId,
      'hope_actor'
    );
  });

  it.each([USER_TYPES.USER, USER_TYPES.ADMIN])(
    'blocks AdminPage data fetch and actions directly for %s with ADM_USER=0',
    async (role) => {
      setAuthState({ userType: role });
      eqMock.mockResolvedValue({
        data: buildRightsRows({ custView: 1, admUser: 0 }),
        error: null,
      });

      render(
        <UserRightsProvider>
          <MemoryRouter>
            <AdminPage />
          </MemoryRouter>
        </UserRightsProvider>
      );

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(/Access Denied/i);
      expect(alert).toHaveTextContent(/ADM_USER/i);
      expect(screen.queryAllByRole('button')).toHaveLength(0);
      expect(getUsersMock).not.toHaveBeenCalled();
      expect(activateUserMock).not.toHaveBeenCalled();
      expect(deactivateUserMock).not.toHaveBeenCalled();
      expect(getUserRightsMock).not.toHaveBeenCalled();
      expect(updateUserRightMock).not.toHaveBeenCalled();
    }
  );

  it.each([
    'src/components/ProtectedRoute.jsx',
    'src/App.jsx',
    'src/pages/AdminPage.jsx',
  ])(
    '%s has zero console.log statements and zero hard-delete logic',
    (relativePath) => {
      const filePath = path.resolve(process.cwd(), relativePath);
      const source = fs.readFileSync(filePath, 'utf8');

      expect(source).not.toMatch(/\bconsole\.log\b/);
      expect(source).not.toMatch(/\.delete\s*\(/);
      expect(source).not.toMatch(/\bDELETE\s+FROM\b/i);
      expect(source).not.toMatch(/\bTRUNCATE\b/i);
    }
  );
});
