import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import {
  MODULES,
  RECORD_STATUS,
  RIGHTS,
  TABLES,
  USER_TYPES,
} from '../constants/cmsContract';

const ACTIVE_SUPERADMIN_ID = '33333333-3333-4333-8333-333333333333';
const INACTIVE_SUPERADMIN_ID = '33333333-3333-4333-8333-333333333334';
const ACTOR_ADMIN_ID = '22222222-2222-4222-8222-222222222222';
const INACTIVE_USER_ID = '11111111-1111-4111-8111-111111111111';
const ACTIVE_USER_ID = '44444444-4444-4444-8444-444444444444';

const ALL_9_RIGHT_PAIRS = [
  { moduleCode: MODULES.CUST, rightCode: RIGHTS.CUST_VIEW },
  { moduleCode: MODULES.CUST, rightCode: RIGHTS.CUST_ADD },
  { moduleCode: MODULES.CUST, rightCode: RIGHTS.CUST_EDIT },
  { moduleCode: MODULES.CUST, rightCode: RIGHTS.CUST_DEL },
  { moduleCode: MODULES.SALES, rightCode: RIGHTS.SALES_VIEW },
  { moduleCode: MODULES.SALES, rightCode: RIGHTS.SD_VIEW },
  { moduleCode: MODULES.PROD, rightCode: RIGHTS.PROD_VIEW },
  { moduleCode: MODULES.PROD, rightCode: RIGHTS.PRICE_VIEW },
  { moduleCode: MODULES.ADM, rightCode: RIGHTS.ADM_USER },
];

const INITIAL_USERS = [
  {
    userId: ACTIVE_SUPERADMIN_ID,
    firstName: 'Jeremias',
    lastName: 'Esperanza',
    username: 'jcesperanza',
    email: 'jcesperanza@neu.edu.ph',
    user_type: USER_TYPES.SUPERADMIN,
    record_status: RECORD_STATUS.ACTIVE,
    stamp: 'ADD system 2026-12-01 09:00 AM',
  },
  {
    userId: INACTIVE_SUPERADMIN_ID,
    firstName: 'Backup',
    lastName: 'Superadmin',
    username: 'super_backup',
    email: 'super.backup@hopeinc.com',
    user_type: USER_TYPES.SUPERADMIN,
    record_status: RECORD_STATUS.INACTIVE,
    stamp: 'ADD system 2026-12-01 09:05 AM',
  },
  {
    userId: ACTOR_ADMIN_ID,
    firstName: 'Alex',
    lastName: 'Admin',
    username: 'admin_guard',
    email: 'admin.guard@hopeinc.com',
    user_type: USER_TYPES.ADMIN,
    record_status: RECORD_STATUS.ACTIVE,
    stamp: 'ACTIVATE jcesperanza 2026-12-02 10:15 AM',
  },
  {
    userId: INACTIVE_USER_ID,
    firstName: 'Jane',
    lastName: 'Doe',
    username: 'jdoe',
    email: 'jdoe@hopeinc.com',
    user_type: USER_TYPES.USER,
    record_status: RECORD_STATUS.INACTIVE,
    stamp: 'ADD system 2026-12-03 08:30 AM',
  },
  {
    userId: ACTIVE_USER_ID,
    firstName: 'Sam',
    lastName: 'User',
    username: 'suser',
    email: 'suser@hopeinc.com',
    user_type: USER_TYPES.USER,
    record_status: RECORD_STATUS.ACTIVE,
    stamp: 'ACTIVATE admin_guard 2026-12-04 11:00 AM',
  },
];

function createInitialRightsRows() {
  const rows = [];

  for (const { moduleCode, rightCode } of ALL_9_RIGHT_PAIRS) {
    rows.push({
      userId: ACTIVE_SUPERADMIN_ID,
      moduleCode,
      rightCode,
      hasRight: 1,
    });
    rows.push({
      userId: INACTIVE_SUPERADMIN_ID,
      moduleCode,
      rightCode,
      hasRight: 1,
    });
    rows.push({
      userId: ACTOR_ADMIN_ID,
      moduleCode,
      rightCode,
      hasRight:
        rightCode === RIGHTS.ADM_USER ||
        rightCode === RIGHTS.CUST_VIEW ||
        rightCode === RIGHTS.SALES_VIEW ||
        rightCode === RIGHTS.SD_VIEW ||
        rightCode === RIGHTS.PROD_VIEW ||
        rightCode === RIGHTS.PRICE_VIEW
          ? 1
          : 0,
    });
    rows.push({
      userId: INACTIVE_USER_ID,
      moduleCode,
      rightCode,
      hasRight:
        rightCode === RIGHTS.CUST_VIEW ||
        rightCode === RIGHTS.SALES_VIEW ||
        rightCode === RIGHTS.SD_VIEW ||
        rightCode === RIGHTS.PROD_VIEW ||
        rightCode === RIGHTS.PRICE_VIEW
          ? 1
          : 0,
    });
    rows.push({
      userId: ACTIVE_USER_ID,
      moduleCode,
      rightCode,
      hasRight: rightCode === RIGHTS.CUST_VIEW ? 1 : 0,
    });
  }

  return rows;
}

const { dbState, fromMock, useAuthMock, resetDb } = vi.hoisted(() => {
  const state = {
    users: [],
    rights: [],
    userUpdates: [],
    rightsUpdates: [],
    deleteCalls: [],
  };

  function getRowsForTable(tableName) {
    if (tableName === 'user') {
      return state.users;
    }
    if (tableName === 'UserModule_Rights') {
      return state.rights;
    }
    return [];
  }

  function createQueryBuilder(tableName) {
    const filters = [];
    const orders = [];
    let operation = 'select';
    let updatePatch = null;

    const execute = () => {
      const sourceRows = getRowsForTable(tableName);
      const matched = sourceRows.filter((row) =>
        filters.every(([column, value]) => row[column] === value)
      );

      if (operation === 'update') {
        if (tableName === 'user') {
          state.userUpdates.push({
            filters: [...filters],
            patch: { ...updatePatch },
          });
        } else if (tableName === 'UserModule_Rights') {
          state.rightsUpdates.push({
            filters: [...filters],
            patch: { ...updatePatch },
          });
        }

        const updated = matched.map((row) => {
          Object.assign(row, updatePatch);
          return { ...row };
        });

        return { data: updated, error: null };
      }

      const cloned = matched.map((row) => ({ ...row }));
      if (orders.length > 0) {
        cloned.sort((a, b) => {
          for (const { column, ascending } of orders) {
            const left = String(a[column] ?? '');
            const right = String(b[column] ?? '');
            if (left !== right) {
              return ascending
                ? left.localeCompare(right)
                : right.localeCompare(left);
            }
          }
          return 0;
        });
      }

      return { data: cloned, error: null };
    };

    const builder = {
      select: vi.fn(() => builder),
      eq: vi.fn((column, value) => {
        filters.push([column, value]);
        return builder;
      }),
      or: vi.fn(() => builder),
      order: vi.fn((column, options = {}) => {
        orders.push({ column, ascending: options.ascending !== false });
        return builder;
      }),
      range: vi.fn(() => builder),
      update: vi.fn((patch) => {
        operation = 'update';
        updatePatch = patch;
        return builder;
      }),
      delete: vi.fn(() => {
        operation = 'delete';
        state.deleteCalls.push(tableName);
        return builder;
      }),
      maybeSingle: vi.fn(() => {
        const res = execute();
        return Promise.resolve({
          data: res.data[0] ?? null,
          error: res.error,
        });
      }),
      single: vi.fn(() => {
        const res = execute();
        if (!res.data[0]) {
          return Promise.resolve({
            data: null,
            error: new Error('Row not found.'),
          });
        }
        return Promise.resolve({
          data: res.data[0],
          error: null,
        });
      }),
      then: (resolve, reject) =>
        Promise.resolve(execute()).then(resolve, reject),
    };

    return builder;
  }

  return {
    dbState: state,
    fromMock: vi.fn((tableName) => createQueryBuilder(tableName)),
    useAuthMock: vi.fn(),
    resetDb: (users, rights) => {
      state.users = users.map((row) => ({ ...row }));
      state.rights = rights.map((row) => ({ ...row }));
      state.userUpdates = [];
      state.rightsUpdates = [];
      state.deleteCalls = [];
    },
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

import { UserRightsProvider } from '../context/UserRightsContext.jsx';
import AdminPage from '../pages/AdminPage.jsx';
import UserRightsModal, {
  SUPERADMIN_PROTECTED_NOTICE,
} from '../components/UserRightsModal.jsx';
import {
  SUPERADMIN_MODIFICATION_ERROR,
  activateUser,
  deactivateUser,
  updateUserRight,
} from '../services/adminService';

function setLoggedInActor(userRecord) {
  useAuthMock.mockReturnValue({
    session: {
      access_token: 'test-token',
      user: { id: userRecord.userId, email: userRecord.email },
    },
    user: { id: userRecord.userId, email: userRecord.email },
    profile: { ...userRecord },
    loading: false,
    isAuthenticated: true,
    signOut: vi.fn().mockResolvedValue({ error: null }),
  });
}

describe('PR #46 — End-to-End SUPERADMIN Guard (UI + Service)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetDb(INITIAL_USERS, createInitialRightsRows());
    setLoggedInActor(INITIAL_USERS[2]); // ACTIVE ADMIN with ADM_USER=1
  });

  it('protects both ACTIVE and INACTIVE SUPERADMIN rows on AdminPage for an ADMIN with ADM_USER=1', async () => {
    render(
      <UserRightsProvider>
        <MemoryRouter>
          <AdminPage />
        </MemoryRouter>
      </UserRightsProvider>
    );

    expect(await screen.findByText('jcesperanza')).toBeInTheDocument();
    expect(screen.getByText('super_backup')).toBeInTheDocument();

    for (const superadminUsername of ['jcesperanza', 'super_backup']) {
      const row = screen.getByText(superadminUsername).closest('tr');
      const badge = within(row).getByText('Protected');
      expect(badge).toBeInTheDocument();
      expect(badge).toHaveAttribute('title', SUPERADMIN_MODIFICATION_ERROR);

      const manageBtn = within(row).getByRole('button', {
        name: /Manage Rights/i,
      });
      const toggleBtn = within(row).getByRole('button', {
        name: /Activate|Deactivate/i,
      });
      expect(manageBtn).toBeDisabled();
      expect(manageBtn).toHaveAttribute('title', SUPERADMIN_MODIFICATION_ERROR);
      expect(toggleBtn).toBeDisabled();
      expect(toggleBtn).toHaveAttribute('title', SUPERADMIN_MODIFICATION_ERROR);
    }

    expect(dbState.userUpdates).toHaveLength(0);
    expect(dbState.rightsUpdates).toHaveLength(0);
    expect(dbState.deleteCalls).toHaveLength(0);
  });

  it('renders all 9 toggle switches disabled/read-only with the required notice when UserRightsModal is opened for a SUPERADMIN by an ADMIN', async () => {
    const user = userEvent.setup();
    const superadminUser = dbState.users.find(
      (row) => row.userId === ACTIVE_SUPERADMIN_ID
    );

    const { rerender } = render(
      <UserRightsModal
        isOpen
        user={superadminUser}
        actorUserType={USER_TYPES.ADMIN}
        onClose={vi.fn()}
      />
    );

    const dialog = await screen.findByRole('dialog');
    const notice = await within(dialog).findByRole('alert');
    expect(notice).toHaveTextContent(
      'SUPERADMIN accounts are protected and cannot be modified by ADMIN users.'
    );
    expect(notice).toHaveTextContent(SUPERADMIN_PROTECTED_NOTICE);

    // Wait for all 9 rights to load
    await waitFor(() => {
      expect(within(dialog).getAllByRole('switch')).toHaveLength(9);
    });

    const switches = within(dialog).getAllByRole('switch');
    for (const switchEl of switches) {
      expect(switchEl).toBeDisabled();
      expect(switchEl).toHaveAttribute('aria-disabled', 'true');
      expect(switchEl).toHaveAttribute('aria-readonly', 'true');
      expect(switchEl).toHaveAttribute('aria-checked', 'true');
      expect(switchEl).toHaveAttribute('title', SUPERADMIN_MODIFICATION_ERROR);
    }

    // Attempt clicking every one of the 9 switches
    for (const rightCode of Object.values(RIGHTS)) {
      const toggle = within(dialog).getByRole('switch', {
        name: new RegExp(`Toggle ${rightCode}`, 'i'),
      });
      await user.click(toggle);
      expect(toggle).toHaveAttribute('aria-checked', 'true');
    }

    expect(dbState.rightsUpdates).toHaveLength(0);
    const superadminDbRights = dbState.rights.filter(
      (row) => row.userId === ACTIVE_SUPERADMIN_ID
    );
    expect(superadminDbRights).toHaveLength(9);
    expect(superadminDbRights.every((row) => row.hasRight === 1)).toBe(true);

    // Also verify AuthContext fallback when actorUserType prop is omitted
    rerender(<UserRightsModal isOpen user={superadminUser} onClose={vi.fn()} />);

    const fallbackAlert = await screen.findByRole('alert');
    expect(fallbackAlert).toHaveTextContent(SUPERADMIN_PROTECTED_NOTICE);
    for (const switchEl of screen.getAllByRole('switch')) {
      expect(switchEl).toBeDisabled();
      expect(switchEl).toHaveAttribute('aria-readonly', 'true');
    }
  });

  it('rejects activateUser, deactivateUser, and all 9 updateUserRight calls targeting SUPERADMIN in adminService unless actorUserType is SUPERADMIN', async () => {
    const deactivateRes = await deactivateUser(
      ACTIVE_SUPERADMIN_ID,
      'admin_guard',
      USER_TYPES.ADMIN
    );
    expect(deactivateRes.data).toBeNull();
    expect(deactivateRes.error).toBeInstanceOf(Error);
    expect(deactivateRes.error.message).toBe(SUPERADMIN_MODIFICATION_ERROR);
    expect(
      dbState.users.find((row) => row.userId === ACTIVE_SUPERADMIN_ID)
        .record_status
    ).toBe(RECORD_STATUS.ACTIVE);

    const activateRes = await activateUser(
      INACTIVE_SUPERADMIN_ID,
      'admin_guard',
      USER_TYPES.ADMIN
    );
    expect(activateRes.data).toBeNull();
    expect(activateRes.error).toBeInstanceOf(Error);
    expect(activateRes.error.message).toBe(SUPERADMIN_MODIFICATION_ERROR);
    expect(
      dbState.users.find((row) => row.userId === INACTIVE_SUPERADMIN_ID)
        .record_status
    ).toBe(RECORD_STATUS.INACTIVE);

    for (const { moduleCode, rightCode } of ALL_9_RIGHT_PAIRS) {
      for (const actorRole of [USER_TYPES.ADMIN, USER_TYPES.USER, undefined]) {
        const rightRes = await updateUserRight(
          ACTIVE_SUPERADMIN_ID,
          moduleCode,
          rightCode,
          0,
          actorRole
        );
        expect(rightRes.data).toBeNull();
        expect(rightRes.error).toBeInstanceOf(Error);
        expect(rightRes.error.message).toBe(SUPERADMIN_MODIFICATION_ERROR);
      }
    }

    expect(dbState.userUpdates).toHaveLength(0);
    expect(dbState.rightsUpdates).toHaveLength(0);

    // Positive check: SUPERADMIN actor CAN update a SUPERADMIN right
    const superadminUpdateRes = await updateUserRight(
      ACTIVE_SUPERADMIN_ID,
      MODULES.CUST,
      RIGHTS.CUST_ADD,
      1,
      USER_TYPES.SUPERADMIN
    );
    expect(superadminUpdateRes.error).toBeNull();
    expect(superadminUpdateRes.data).toEqual({
      userId: ACTIVE_SUPERADMIN_ID,
      moduleCode: MODULES.CUST,
      rightCode: RIGHTS.CUST_ADD,
      hasRight: 1,
    });
  });

  it('allows an ADMIN with ADM_USER=1 to activate/deactivate USER accounts and toggle USER rights end-to-end', async () => {
    const user = userEvent.setup();

    render(
      <UserRightsProvider>
        <MemoryRouter>
          <AdminPage />
        </MemoryRouter>
      </UserRightsProvider>
    );

    expect(await screen.findByText('jdoe')).toBeInTheDocument();
    expect(screen.getByText('suser')).toBeInTheDocument();

    // Activate INACTIVE USER (jdoe)
    const jdoeRow = screen.getByText('jdoe').closest('tr');
    await user.click(
      within(jdoeRow).getByRole('button', { name: /^Activate$/i })
    );

    await waitFor(() => {
      expect(within(jdoeRow).getByText('ACTIVE')).toBeInTheDocument();
    });
    expect(
      within(jdoeRow).getByRole('button', { name: /^Deactivate$/i })
    ).toBeInTheDocument();
    const jdoeDb = dbState.users.find((row) => row.userId === INACTIVE_USER_ID);
    expect(jdoeDb.record_status).toBe(RECORD_STATUS.ACTIVE);
    expect(jdoeDb.stamp).toMatch(/^ACTIVATE admin_guard /);

    // Deactivate ACTIVE USER (suser)
    const suserRow = screen.getByText('suser').closest('tr');
    await user.click(
      within(suserRow).getByRole('button', { name: /^Deactivate$/i })
    );

    await waitFor(() => {
      expect(within(suserRow).getByText('INACTIVE')).toBeInTheDocument();
    });
    expect(
      within(suserRow).getByRole('button', { name: /^Activate$/i })
    ).toBeInTheDocument();
    const suserDb = dbState.users.find((row) => row.userId === ACTIVE_USER_ID);
    expect(suserDb.record_status).toBe(RECORD_STATUS.INACTIVE);
    expect(suserDb.stamp).toMatch(/^DEACTIVATE admin_guard /);

    // Open UserRightsModal on USER (jdoe) and toggle CUST_ADD (0 -> 1) and CUST_VIEW (1 -> 0)
    await user.click(
      within(jdoeRow).getByRole('button', { name: /Manage Rights/i })
    );

    const dialog = await screen.findByRole('dialog');
    await waitFor(() => {
      expect(within(dialog).getAllByRole('switch')).toHaveLength(9);
    });
    expect(
      within(dialog).queryByText(SUPERADMIN_PROTECTED_NOTICE)
    ).not.toBeInTheDocument();

    const custAddSwitch = within(dialog).getByRole('switch', {
      name: /Toggle CUST_ADD/i,
    });
    const custViewSwitch = within(dialog).getByRole('switch', {
      name: /Toggle CUST_VIEW/i,
    });

    expect(custAddSwitch).toBeEnabled();
    expect(custAddSwitch).toHaveAttribute('aria-checked', 'false');
    expect(custViewSwitch).toBeEnabled();
    expect(custViewSwitch).toHaveAttribute('aria-checked', 'true');

    await user.click(custAddSwitch);
    await waitFor(() => {
      expect(custAddSwitch).toHaveAttribute('aria-checked', 'true');
    });

    await user.click(custViewSwitch);
    await waitFor(() => {
      expect(custViewSwitch).toHaveAttribute('aria-checked', 'false');
    });

    const jdoeCustAddDb = dbState.rights.find(
      (row) =>
        row.userId === INACTIVE_USER_ID && row.rightCode === RIGHTS.CUST_ADD
    );
    const jdoeCustViewDb = dbState.rights.find(
      (row) =>
        row.userId === INACTIVE_USER_ID && row.rightCode === RIGHTS.CUST_VIEW
    );
    expect(jdoeCustAddDb.hasRight).toBe(1);
    expect(jdoeCustViewDb.hasRight).toBe(0);
    expect(dbState.deleteCalls).toHaveLength(0);
  });

  it.each([
    'src/pages/AdminPage.jsx',
    'src/components/UserRightsModal.jsx',
    'src/services/adminService.js',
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
