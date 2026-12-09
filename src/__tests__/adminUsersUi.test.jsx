import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  MODULES,
  RECORD_STATUS,
  RIGHTS,
  USER_TYPES,
} from '../constants/cmsContract';

const {
  getUsersMock,
  getUserRightsMock,
  activateUserMock,
  deactivateUserMock,
  updateUserRightMock,
  useAuthMock,
} = vi.hoisted(() => ({
  getUsersMock: vi.fn(),
  getUserRightsMock: vi.fn(),
  activateUserMock: vi.fn(),
  deactivateUserMock: vi.fn(),
  updateUserRightMock: vi.fn(),
  useAuthMock: vi.fn(),
}));

vi.mock('../services/adminService', () => ({
  SUPERADMIN_MODIFICATION_ERROR: 'SUPERADMIN accounts cannot be modified',
  getUsers: getUsersMock,
  getUserRights: getUserRightsMock,
  activateUser: activateUserMock,
  deactivateUser: deactivateUserMock,
  updateUserRight: updateUserRightMock,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

vi.mock('../services/auditLogService', () => ({
  listAuditLogs: vi.fn().mockResolvedValue({ data: [], count: 0, error: null }),
  getRecordAuditHistory: vi.fn().mockResolvedValue({ data: [], count: 0, error: null }),
}));

import AdminPage from '../pages/AdminPage.jsx';

const SUPERADMIN_USER = {
  userId: '33333333-3333-4333-8333-333333333333',
  firstName: 'Jeremias',
  lastName: 'Esperanza',
  username: 'jcesperanza',
  email: 'jcesperanza@neu.edu.ph',
  user_type: USER_TYPES.SUPERADMIN,
  record_status: RECORD_STATUS.ACTIVE,
  stamp: 'ADD system 2026-12-01 09:00 AM',
};

const ADMIN_USER = {
  userId: '22222222-2222-4222-8222-222222222222',
  firstName: 'Alex',
  lastName: 'Admin',
  username: 'admin_ops',
  email: 'alex.admin@hopeinc.com',
  user_type: USER_TYPES.ADMIN,
  record_status: RECORD_STATUS.ACTIVE,
  stamp: 'ACTIVATE jcesperanza 2026-12-02 10:15 AM',
};

const INACTIVE_USER = {
  userId: '11111111-1111-4111-8111-111111111111',
  firstName: 'Jane',
  lastName: 'Doe',
  username: 'jdoe',
  email: 'jdoe@hopeinc.com',
  user_type: USER_TYPES.USER,
  record_status: RECORD_STATUS.INACTIVE,
  stamp: 'ADD system 2026-12-03 08:30 AM',
};

const ALL_USERS = [SUPERADMIN_USER, ADMIN_USER, INACTIVE_USER];

const ALL_9_RIGHTS_ROWS = [
  {
    userId: INACTIVE_USER.userId,
    moduleCode: MODULES.CUST,
    rightCode: RIGHTS.CUST_VIEW,
    hasRight: 1,
  },
  {
    userId: INACTIVE_USER.userId,
    moduleCode: MODULES.CUST,
    rightCode: RIGHTS.CUST_ADD,
    hasRight: 0,
  },
  {
    userId: INACTIVE_USER.userId,
    moduleCode: MODULES.CUST,
    rightCode: RIGHTS.CUST_EDIT,
    hasRight: 0,
  },
  {
    userId: INACTIVE_USER.userId,
    moduleCode: MODULES.CUST,
    rightCode: RIGHTS.CUST_DEL,
    hasRight: 0,
  },
  {
    userId: INACTIVE_USER.userId,
    moduleCode: MODULES.SALES,
    rightCode: RIGHTS.SALES_VIEW,
    hasRight: 1,
  },
  {
    userId: INACTIVE_USER.userId,
    moduleCode: MODULES.SALES,
    rightCode: RIGHTS.SD_VIEW,
    hasRight: 1,
  },
  {
    userId: INACTIVE_USER.userId,
    moduleCode: MODULES.PROD,
    rightCode: RIGHTS.PROD_VIEW,
    hasRight: 1,
  },
  {
    userId: INACTIVE_USER.userId,
    moduleCode: MODULES.PROD,
    rightCode: RIGHTS.PRICE_VIEW,
    hasRight: 1,
  },
  {
    userId: INACTIVE_USER.userId,
    moduleCode: MODULES.ADM,
    rightCode: RIGHTS.ADM_USER,
    hasRight: 0,
  },
];

describe('PR #43 AdminPage and UserRightsModal UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthMock.mockReturnValue({
      profile: {
        userId: 'actor-admin-1',
        username: 'admin_hope',
        email: 'admin_hope@hopeinc.com',
        user_type: USER_TYPES.ADMIN,
        record_status: RECORD_STATUS.ACTIVE,
      },
      user: { id: 'actor-admin-1', email: 'admin_hope@hopeinc.com' },
    });
    getUsersMock.mockResolvedValue({
      data: ALL_USERS,
      error: null,
    });
    getUserRightsMock.mockResolvedValue({
      data: ALL_9_RIGHTS_ROWS,
      error: null,
    });
    activateUserMock.mockResolvedValue({
      data: {
        ...INACTIVE_USER,
        record_status: RECORD_STATUS.ACTIVE,
        stamp: 'ACTIVATE admin_hope 2026-12-07 04:10 PM',
      },
      error: null,
    });
    deactivateUserMock.mockResolvedValue({
      data: {
        ...ADMIN_USER,
        record_status: RECORD_STATUS.INACTIVE,
        stamp: 'DEACTIVATE admin_hope 2026-12-07 04:15 PM',
      },
      error: null,
    });
    updateUserRightMock.mockResolvedValue({
      data: {
        userId: INACTIVE_USER.userId,
        moduleCode: MODULES.CUST,
        rightCode: RIGHTS.CUST_ADD,
        hasRight: 1,
      },
      error: null,
    });
  });

  describe('Static source guardrails', () => {
    it.each([
      'src/pages/AdminPage.jsx',
      'src/components/UserRightsModal.jsx',
    ])(
      '%s contains zero console.log statements and zero hard-delete logic',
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

  it('renders loading state, fetches users, and displays usernames, full names, badges, and audit stamps', async () => {
    let resolveFetch;
    getUsersMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        })
    );

    render(<AdminPage />);

    expect(
      screen.getByRole('heading', { name: /^Admin$/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Loading users\.\.\./i)).toBeInTheDocument();

    resolveFetch({ data: ALL_USERS, error: null });

    expect(await screen.findByText('jdoe')).toBeInTheDocument();
    expect(getUsersMock).toHaveBeenCalledTimes(1);

    const table = screen.getByRole('table');
    expect(within(table).getByText('jcesperanza')).toBeInTheDocument();
    expect(within(table).getByText('Jeremias Esperanza')).toBeInTheDocument();
    expect(
      within(table).getByText('jcesperanza@neu.edu.ph')
    ).toBeInTheDocument();
    expect(within(table).getByText('SUPERADMIN')).toBeInTheDocument();

    expect(within(table).getByText('admin_ops')).toBeInTheDocument();
    expect(within(table).getByText('Alex Admin')).toBeInTheDocument();
    expect(within(table).getByText('ADMIN')).toBeInTheDocument();

    expect(within(table).getByText('Jane Doe')).toBeInTheDocument();
    expect(within(table).getByText('jdoe@hopeinc.com')).toBeInTheDocument();
    expect(within(table).getByText('USER')).toBeInTheDocument();
    expect(within(table).getByText('INACTIVE')).toBeInTheDocument();
    expect(
      within(table).getByText('ADD system 2026-12-03 08:30 AM')
    ).toBeInTheDocument();
  });

  it('filters users by username, firstName, lastName, and email and supports clearing search', async () => {
    const user = userEvent.setup();
    render(<AdminPage />);

    expect(await screen.findByText('jdoe')).toBeInTheDocument();

    const searchInput = screen.getByLabelText('Search users');

    // Filter by username
    await user.type(searchInput, 'jdoe');
    expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    expect(screen.queryByText('admin_ops')).not.toBeInTheDocument();
    expect(screen.queryByText('jcesperanza')).not.toBeInTheDocument();

    // Clear restores all rows
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByText('admin_ops')).toBeInTheDocument();
    expect(screen.getByText('jcesperanza')).toBeInTheDocument();

    // Filter by firstName (case-insensitive)
    await user.type(searchInput, 'alex');
    expect(screen.getByText('admin_ops')).toBeInTheDocument();
    expect(screen.queryByText('jdoe')).not.toBeInTheDocument();

    // Filter by lastName (case-insensitive)
    await user.clear(searchInput);
    await user.type(searchInput, 'ESPERANZA');
    expect(screen.getByText('jcesperanza')).toBeInTheDocument();
    expect(screen.queryByText('admin_ops')).not.toBeInTheDocument();

    // Filter by email
    await user.clear(searchInput);
    await user.type(searchInput, 'jdoe@hopeinc.com');
    expect(screen.getByText('jdoe')).toBeInTheDocument();
    expect(screen.queryByText('jcesperanza')).not.toBeInTheDocument();

    // Empty state on non-matching query
    await user.clear(searchInput);
    await user.type(searchInput, 'NO_SUCH_USER');
    expect(screen.getByText('No users found')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByText('jdoe')).toBeInTheDocument();
    expect(screen.getByText('admin_ops')).toBeInTheDocument();
  });

  it('activates INACTIVE users, deactivates ACTIVE users, and surfaces fetch/mutation errors', async () => {
    const user = userEvent.setup();
    getUsersMock.mockResolvedValueOnce({
      data: null,
      error: new Error('Unable to load user directory'),
    });

    render(<AdminPage />);

    const fetchAlert = await screen.findByRole('alert');
    expect(fetchAlert).toHaveTextContent('Unable to load user directory');

    getUsersMock.mockResolvedValueOnce({
      data: ALL_USERS,
      error: null,
    });
    await user.click(within(fetchAlert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('jdoe')).toBeInTheDocument();

    // Activate INACTIVE user
    let resolveActivate;
    activateUserMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveActivate = resolve;
        })
    );

    const jdoeRow = screen.getByText('jdoe').closest('tr');
    await user.click(
      within(jdoeRow).getByRole('button', { name: /^Activate$/i })
    );

    expect(activateUserMock).toHaveBeenCalledWith(
      INACTIVE_USER.userId,
      'admin_hope'
    );
    expect(
      within(jdoeRow).getByRole('button', { name: /Activating\.\.\./i })
    ).toBeDisabled();

    resolveActivate({
      data: {
        ...INACTIVE_USER,
        record_status: RECORD_STATUS.ACTIVE,
        stamp: 'ACTIVATE admin_hope 2026-12-07 04:10 PM',
      },
      error: null,
    });

    await waitFor(() => {
      expect(
        within(jdoeRow).getByRole('button', { name: /^Deactivate$/i })
      ).toBeInTheDocument();
    });
    expect(within(jdoeRow).getByText('ACTIVE')).toBeInTheDocument();
    expect(
      within(jdoeRow).getByText('ACTIVATE admin_hope 2026-12-07 04:10 PM')
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/jdoe.*activated/i);

    // Deactivate ACTIVE admin_ops user
    const adminRow = screen.getByText('admin_ops').closest('tr');
    await user.click(
      within(adminRow).getByRole('button', { name: /^Deactivate$/i })
    );

    expect(deactivateUserMock).toHaveBeenCalledWith(
      ADMIN_USER.userId,
      'admin_hope'
    );
    await waitFor(() => {
      expect(
        within(adminRow).getByRole('button', { name: /^Activate$/i })
      ).toBeInTheDocument();
    });
    expect(within(adminRow).getByText('INACTIVE')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      /admin_ops.*deactivated/i
    );

    // Mutation failure keeps row state unchanged and renders alert
    activateUserMock.mockResolvedValueOnce({
      data: null,
      error: new Error('RLS policy blocked activation'),
    });
    await user.click(
      within(adminRow).getByRole('button', { name: /^Activate$/i })
    );

    const actionAlert = await screen.findByRole('alert');
    expect(actionAlert).toHaveTextContent('RLS policy blocked activation');
    expect(within(adminRow).getByText('INACTIVE')).toBeInTheDocument();
  });

  it('opens UserRightsModal with 9 rights grouped by module, toggles 0/1 switches, reverts on error, and closes', async () => {
    const user = userEvent.setup();
    render(<AdminPage />);

    expect(await screen.findByText('jdoe')).toBeInTheDocument();

    const jdoeRow = screen.getByText('jdoe').closest('tr');
    await user.click(
      within(jdoeRow).getByRole('button', { name: /Manage Rights/i })
    );

    const dialog = await screen.findByRole('dialog');
    expect(getUserRightsMock).toHaveBeenCalledWith(INACTIVE_USER.userId);
    expect(
      within(dialog).getByRole('heading', { name: /Manage User Rights/i })
    ).toBeInTheDocument();

    // All 4 module sections and all 9 rights are visible
    expect(
      within(dialog).getByRole('region', { name: /CUSTOMER module rights/i })
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('region', { name: /SALES module rights/i })
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('region', { name: /PRODUCT module rights/i })
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('region', { name: /ADMIN module rights/i })
    ).toBeInTheDocument();

    for (const rightCode of Object.values(RIGHTS)) {
      expect(within(dialog).getByText(rightCode)).toBeInTheDocument();
    }

    const custAddSwitch = within(dialog).getByRole('switch', {
      name: /Toggle CUST_ADD/i,
    });
    const custViewSwitch = within(dialog).getByRole('switch', {
      name: /Toggle CUST_VIEW/i,
    });
    const admUserSwitch = within(dialog).getByRole('switch', {
      name: /Toggle ADM_USER/i,
    });

    expect(custAddSwitch).toHaveAttribute('aria-checked', 'false');
    expect(custViewSwitch).toHaveAttribute('aria-checked', 'true');
    expect(admUserSwitch).toHaveAttribute('aria-checked', 'false');

    // Toggle CUST_ADD from 0 -> 1
    await user.click(custAddSwitch);

    expect(updateUserRightMock).toHaveBeenCalledWith(
      INACTIVE_USER.userId,
      MODULES.CUST,
      RIGHTS.CUST_ADD,
      1
    );
    await waitFor(() => {
      expect(custAddSwitch).toHaveAttribute('aria-checked', 'true');
    });
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      /CUST_ADD.*set to 1/i
    );

    // Toggle CUST_VIEW from 1 -> 0
    updateUserRightMock.mockResolvedValueOnce({
      data: {
        userId: INACTIVE_USER.userId,
        moduleCode: MODULES.CUST,
        rightCode: RIGHTS.CUST_VIEW,
        hasRight: 0,
      },
      error: null,
    });
    await user.click(custViewSwitch);

    expect(updateUserRightMock).toHaveBeenCalledWith(
      INACTIVE_USER.userId,
      MODULES.CUST,
      RIGHTS.CUST_VIEW,
      0
    );
    await waitFor(() => {
      expect(custViewSwitch).toHaveAttribute('aria-checked', 'false');
    });

    // Error revert when updateUserRight fails
    updateUserRightMock.mockResolvedValueOnce({
      data: null,
      error: new Error('RLS denied'),
    });
    await user.click(admUserSwitch);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'RLS denied'
    );
    expect(admUserSwitch).toHaveAttribute('aria-checked', 'false');

    // Close modal cleanly
    await user.click(within(dialog).getByRole('button', { name: /^Close$/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('strictly protects SUPERADMIN rows from modification by an ADMIN actor', async () => {
    const user = userEvent.setup();
    render(<AdminPage />);

    expect(await screen.findByText('jcesperanza')).toBeInTheDocument();

    const superadminRow = screen.getByText('jcesperanza').closest('tr');
    expect(within(superadminRow).getByText('SUPERADMIN')).toBeInTheDocument();

    const protectedBadge = within(superadminRow).getByText('Protected');
    expect(protectedBadge).toBeInTheDocument();
    expect(protectedBadge).toHaveAttribute(
      'title',
      'SUPERADMIN accounts cannot be modified'
    );

    const manageRightsBtn = within(superadminRow).getByRole('button', {
      name: /Manage Rights/i,
    });
    const statusBtn = within(superadminRow).getByRole('button', {
      name: /Deactivate|Activate/i,
    });
    expect(manageRightsBtn).toBeDisabled();
    expect(manageRightsBtn).toHaveAttribute(
      'title',
      'SUPERADMIN accounts cannot be modified'
    );
    expect(statusBtn).toBeDisabled();
    expect(statusBtn).toHaveAttribute(
      'title',
      'SUPERADMIN accounts cannot be modified'
    );

    await user.click(manageRightsBtn);
    await user.click(statusBtn);

    expect(activateUserMock).not.toHaveBeenCalled();
    expect(deactivateUserMock).not.toHaveBeenCalled();
    expect(getUserRightsMock).not.toHaveBeenCalled();
    expect(updateUserRightMock).not.toHaveBeenCalled();
  });
});
