import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import {
  MODULES,
  RECORD_STATUS,
  RIGHTS,
  ROUTES,
  TABLES,
  USER_TYPES,
} from '../constants/cmsContract';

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
  username: 'admin_e2e',
  email: 'admin.e2e@hopeinc.com',
  user_type: USER_TYPES.ADMIN,
  record_status: RECORD_STATUS.ACTIVE,
  stamp: 'ACTIVATE jcesperanza 2026-12-02 10:00 AM',
};

const STANDARD_USER = {
  userId: '11111111-1111-4111-8111-111111111111',
  firstName: 'Sam',
  lastName: 'User',
  username: 'user_e2e',
  email: 'user.e2e@hopeinc.com',
  user_type: USER_TYPES.USER,
  record_status: RECORD_STATUS.ACTIVE,
  stamp: 'ACTIVATE admin_e2e 2026-12-03 08:30 AM',
};

const INACTIVE_USER = {
  userId: '44444444-4444-4444-8444-444444444444',
  firstName: 'Ivy',
  lastName: 'Inactive',
  username: 'inactive_e2e',
  email: 'inactive.e2e@hopeinc.com',
  user_type: USER_TYPES.USER,
  record_status: RECORD_STATUS.INACTIVE,
  stamp: 'ADD system 2026-12-04 09:15 AM',
};

const INACTIVE_ADMIN = {
  userId: '55555555-5555-4555-8555-555555555555',
  firstName: 'Pat',
  lastName: 'Admin',
  username: 'inactive_admin',
  email: 'inactive.admin@hopeinc.com',
  user_type: USER_TYPES.ADMIN,
  record_status: RECORD_STATUS.INACTIVE,
  stamp: 'DEACTIVATE jcesperanza 2026-12-05 11:00 AM',
};

const INITIAL_USERS = [
  SUPERADMIN_USER,
  ADMIN_USER,
  STANDARD_USER,
  INACTIVE_USER,
  INACTIVE_ADMIN,
];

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

const USER_VIEW_ONLY_RIGHTS = new Set([
  RIGHTS.CUST_VIEW,
  RIGHTS.SALES_VIEW,
  RIGHTS.SD_VIEW,
  RIGHTS.PROD_VIEW,
  RIGHTS.PRICE_VIEW,
]);

const INITIAL_CUSTOMERS = [
  {
    custno: 'C0001',
    custname: 'Alpha Corp',
    address: '100 Main St',
    payterm: '30D',
    is_deleted: false,
    stamp: 'ADD admin_e2e 2026-12-01 09:00 AM',
  },
  {
    custno: 'C0002',
    custname: 'Beta Archived',
    address: '200 Side St',
    payterm: 'COD',
    is_deleted: true,
    stamp: 'DELETE admin_e2e 2026-12-02 10:00 AM',
  },
];

function createInitialRightsRows() {
  const rows = [];

  for (const { moduleCode, rightCode } of ALL_9_RIGHT_PAIRS) {
    rows.push({
      userId: SUPERADMIN_USER.userId,
      moduleCode,
      rightCode,
      hasRight: 1,
    });
    rows.push({
      userId: ADMIN_USER.userId,
      moduleCode,
      rightCode,
      hasRight: 1,
    });
    rows.push({
      userId: STANDARD_USER.userId,
      moduleCode,
      rightCode,
      hasRight: USER_VIEW_ONLY_RIGHTS.has(rightCode) ? 1 : 0,
    });
    rows.push({
      userId: INACTIVE_USER.userId,
      moduleCode,
      rightCode,
      hasRight: 1,
    });
    rows.push({
      userId: INACTIVE_ADMIN.userId,
      moduleCode,
      rightCode,
      hasRight: 1,
    });
  }

  return rows;
}

const {
  dbState,
  authListeners,
  onAuthStateChangeMock,
  getSessionMock,
  signInWithPasswordMock,
  signOutMock,
  fromMock,
  rpcMock,
  resetDb,
} = vi.hoisted(() => {
  const listeners = new Set();
  const state = {
    users: [],
    rights: [],
    customers: [],
    currentSession: null,
    userUpdates: [],
    rightsUpdates: [],
    customerInserts: [],
    deleteCalls: [],
  };

  function getRowsForTable(tableName) {
    if (tableName === 'user') {
      return state.users;
    }
    if (tableName === 'UserModule_Rights') {
      return state.rights;
    }
    if (tableName === 'customer') {
      return state.customers;
    }
    if (tableName === 'customer_active') {
      return state.customers.filter((row) => !row.is_deleted);
    }
    return [];
  }

  function applyOrFilter(rows, orClause) {
    if (!orClause) {
      return rows;
    }
    const parts = orClause
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);

    return rows.filter((row) =>
      parts.some((part) => {
        const match = part.match(/^([^.]+)\.ilike\.%(.*)%$/i);
        if (!match) {
          return false;
        }
        const [, column, needle] = match;
        return String(row[column] ?? '')
          .toLowerCase()
          .includes(needle.toLowerCase());
      })
    );
  }

  function createQueryBuilder(tableName) {
    const filters = [];
    const orders = [];
    let orClause = '';
    let rangeBounds = null;
    let operation = 'select';
    let insertPayload = null;
    let updatePatch = null;

    const execute = () => {
      const sourceRows = getRowsForTable(tableName);

      if (operation === 'insert') {
        const rowsToInsert = Array.isArray(insertPayload)
          ? insertPayload
          : [insertPayload];
        const inserted = rowsToInsert.map((row) => ({ ...row }));
        for (const row of inserted) {
          sourceRows.push(row);
          if (tableName === 'customer') {
            state.customerInserts.push({ ...row });
          }
        }
        return {
          data: inserted.map((row) => ({ ...row })),
          count: inserted.length,
          error: null,
        };
      }

      let matched = sourceRows.filter((row) =>
        filters.every(([column, value]) => row[column] === value)
      );
      matched = applyOrFilter(matched, orClause);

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

        return {
          data: updated,
          count: updated.length,
          error: null,
        };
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

      const totalCount = cloned.length;
      const sliced = rangeBounds
        ? cloned.slice(rangeBounds.from, rangeBounds.to + 1)
        : cloned;

      return {
        data: sliced,
        count: totalCount,
        error: null,
      };
    };

    const builder = {
      select: vi.fn(() => builder),
      eq: vi.fn((column, value) => {
        filters.push([column, value]);
        return builder;
      }),
      or: vi.fn((clause) => {
        orClause = clause;
        return builder;
      }),
      order: vi.fn((column, options = {}) => {
        orders.push({ column, ascending: options.ascending !== false });
        return builder;
      }),
      range: vi.fn((from, to) => {
        rangeBounds = { from, to };
        return builder;
      }),
      insert: vi.fn((payload) => {
        operation = 'insert';
        insertPayload = payload;
        return builder;
      }),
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

  const onAuthStateChange = vi.fn((callback) => {
    listeners.add(callback);
    return {
      data: {
        subscription: {
          unsubscribe: () => {
            listeners.delete(callback);
          },
        },
      },
    };
  });

  const getSession = vi.fn(() =>
    Promise.resolve({
      data: { session: state.currentSession },
      error: null,
    })
  );

  const signInWithPassword = vi.fn(async ({ email }) => {
    const cleanEmail = String(email ?? '')
      .trim()
      .toLowerCase();
    const matchedUser = state.users.find(
      (row) => String(row.email ?? '').toLowerCase() === cleanEmail
    );

    if (!matchedUser) {
      return {
        data: { session: null, user: null },
        error: new Error('Invalid login credentials.'),
      };
    }

    const session = {
      access_token: `tok-${matchedUser.userId}`,
      user: {
        id: matchedUser.userId,
        email: matchedUser.email,
      },
    };
    state.currentSession = session;

    listeners.forEach((cb) => {
      cb('SIGNED_IN', session);
    });

    return {
      data: { session, user: session.user },
      error: null,
    };
  });

  const signOut = vi.fn(async () => {
    state.currentSession = null;
    return { error: null };
  });

  const rpc = vi.fn((fnName, params = {}) => {
    let resultPromise;
    if (fnName === 'rpc_create_customer') {
      const row = {
        custno: params.p_custno,
        custname: params.p_custname,
        address: params.p_address ?? null,
        payterm: params.p_payterm,
        is_deleted: false,
        stamp: `ADD ${params.p_actor || 'system'} 2026-12-09 05:00 PM`,
      };
      state.customers.push(row);
      state.customerInserts.push({ ...row });
      resultPromise = Promise.resolve({ data: { ...row }, error: null });
    } else {
      resultPromise = Promise.resolve({ data: null, error: null });
    }
    return {
      single: () => resultPromise,
      maybeSingle: () => resultPromise,
      then: (onFulfilled, onRejected) =>
        resultPromise.then(onFulfilled, onRejected),
    };
  });

  return {
    dbState: state,
    authListeners: listeners,
    onAuthStateChangeMock: onAuthStateChange,
    getSessionMock: getSession,
    signInWithPasswordMock: signInWithPassword,
    signOutMock: signOut,
    fromMock: vi.fn((tableName) => createQueryBuilder(tableName)),
    rpcMock: rpc,
    resetDb: (users, rights, customers) => {
      state.users = users.map((row) => ({ ...row }));
      state.rights = rights.map((row) => ({ ...row }));
      state.customers = customers.map((row) => ({ ...row }));
      state.currentSession = null;
      state.userUpdates = [];
      state.rightsUpdates = [];
      state.customerInserts = [];
      state.deleteCalls = [];
      listeners.clear();
    },
  };
});

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    auth: {
      onAuthStateChange: onAuthStateChangeMock,
      getSession: getSessionMock,
      signInWithPassword: signInWithPasswordMock,
      signOut: signOutMock,
    },
    from: fromMock,
    rpc: rpcMock,
  },
}));

import App from '../App.jsx';
import { AuthProvider, useAuth } from '../context/AuthContext.jsx';
import { UserRightsProvider, useRights } from '../context/UserRightsContext.jsx';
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

function createSessionFor(userRecord) {
  return {
    access_token: `tok-${userRecord.userId}`,
    user: {
      id: userRecord.userId,
      email: userRecord.email,
    },
  };
}

function AppHarnessBridge({ bridgeRef, children }) {
  const auth = useAuth();
  const rightsCtx = useRights();
  const navigate = useNavigate();
  const location = useLocation();

  bridgeRef.current = {
    refreshRights: rightsCtx.refreshRights,
    rights: rightsCtx.rights,
    hasRight: rightsCtx.hasRight,
    refreshProfile: auth.refreshProfile,
    isAuthenticated: auth.isAuthenticated,
    navigate,
    pathname: location.pathname,
    search: location.search,
  };

  return (
    <>
      <span data-testid="current-location">
        {`${location.pathname}${location.search}`}
      </span>
      {children}
    </>
  );
}

function renderFullApp(initialEntry = ROUTES.CUSTOMERS) {
  const bridgeRef = { current: null };
  const view = render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <UserRightsProvider>
          <AppHarnessBridge bridgeRef={bridgeRef}>
            <App />
          </AppHarnessBridge>
        </UserRightsProvider>
      </AuthProvider>
    </MemoryRouter>
  );

  return { view, bridgeRef };
}

describe('PR #49 — End-to-End RBAC Rights Propagation & Protection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetDb(INITIAL_USERS, createInitialRightsRows(), INITIAL_CUSTOMERS);
  });

  afterEach(() => {
    cleanup();
    authListeners.clear();
  });

  it('Workflow A: USER starts without Add Customer, ADMIN toggles CUST_ADD=1, refreshRights() unlocks Add Customer while Edit/Delete/stamp/admin routes remain blocked', async () => {
    const user = userEvent.setup();
    dbState.currentSession = createSessionFor(STANDARD_USER);

    const { view: userView, bridgeRef: userBridgeRef } = renderFullApp(
      ROUTES.CUSTOMERS
    );
    const userScope = within(userView.container);

    expect(await userScope.findByText('Alpha Corp')).toBeInTheDocument();

    // Before toggle: USER has no mutation buttons, no stamp column/text, no inactive rows, no admin links
    expect(
      userScope.queryByRole('button', { name: /Add Customer/i })
    ).not.toBeInTheDocument();
    expect(
      userScope.queryByRole('button', { name: /^Edit\b/i })
    ).not.toBeInTheDocument();
    expect(
      userScope.queryByRole('button', { name: /^Delete\b/i })
    ).not.toBeInTheDocument();
    expect(userScope.queryByText('Audit Stamp')).not.toBeInTheDocument();
    expect(
      userScope.queryByText('ADD admin_e2e 2026-12-01 09:00 AM')
    ).not.toBeInTheDocument();
    expect(userScope.queryByText('Beta Archived')).not.toBeInTheDocument();

    const desktopSidebarBefore = userScope.getByRole('navigation', {
      name: /Primary navigation/i,
    });
    expect(
      within(desktopSidebarBefore).queryByRole('link', {
        name: /Deleted Customers/i,
      })
    ).not.toBeInTheDocument();
    expect(
      within(desktopSidebarBefore).queryByRole('link', { name: /^Admin$/i })
    ).not.toBeInTheDocument();

    // ADMIN logs into AdminPage in a separate view and grants CUST_ADD=1 to STANDARD_USER
    dbState.currentSession = createSessionFor(ADMIN_USER);
    const adminView = render(
      <MemoryRouter initialEntries={[ROUTES.ADMIN]}>
        <AuthProvider>
          <UserRightsProvider>
            <AdminPage />
          </UserRightsProvider>
        </AuthProvider>
      </MemoryRouter>
    );
    const adminScope = within(adminView.container);

    expect(await adminScope.findByText('user_e2e')).toBeInTheDocument();
    const userRow = adminScope.getByText('user_e2e').closest('tr');
    await user.click(
      within(userRow).getByRole('button', { name: /Manage Rights/i })
    );

    const rightsDialog = await adminScope.findByRole('dialog');
    await waitFor(() => {
      expect(within(rightsDialog).getAllByRole('switch')).toHaveLength(9);
    });

    const custAddSwitch = within(rightsDialog).getByRole('switch', {
      name: /Toggle CUST_ADD/i,
    });
    expect(custAddSwitch).toHaveAttribute('aria-checked', 'false');
    await user.click(custAddSwitch);

    await waitFor(() => {
      expect(custAddSwitch).toHaveAttribute('aria-checked', 'true');
    });

    const storedCustAdd = dbState.rights.find(
      (row) =>
        row.userId === STANDARD_USER.userId &&
        row.rightCode === RIGHTS.CUST_ADD
    );
    const storedCustEdit = dbState.rights.find(
      (row) =>
        row.userId === STANDARD_USER.userId &&
        row.rightCode === RIGHTS.CUST_EDIT
    );
    const storedCustDel = dbState.rights.find(
      (row) =>
        row.userId === STANDARD_USER.userId &&
        row.rightCode === RIGHTS.CUST_DEL
    );
    const storedAdmUser = dbState.rights.find(
      (row) =>
        row.userId === STANDARD_USER.userId &&
        row.rightCode === RIGHTS.ADM_USER
    );
    expect(storedCustAdd?.hasRight).toBe(1);
    expect(storedCustEdit?.hasRight).toBe(0);
    expect(storedCustDel?.hasRight).toBe(0);
    expect(storedAdmUser?.hasRight).toBe(0);

    adminView.unmount();

    // Restore USER session and refreshRights() in the still-mounted user view
    dbState.currentSession = createSessionFor(STANDARD_USER);
    await act(async () => {
      await userBridgeRef.current.refreshRights();
    });

    const addCustomerButton = await userScope.findByRole('button', {
      name: /Add Customer/i,
    });
    expect(addCustomerButton).toBeEnabled();

    // USER can now open Add Customer modal and create a customer
    await user.click(addCustomerButton);
    const addDialog = await userScope.findByRole('dialog');
    await user.type(
      within(addDialog).getByLabelText(/Customer No/i),
      'C0099'
    );
    await user.type(
      within(addDialog).getByLabelText(/Customer Name/i),
      'Gamma Trading'
    );
    await user.type(
      within(addDialog).getByLabelText(/Address/i),
      '99 Hope St'
    );
    await user.selectOptions(
      within(addDialog).getByLabelText(/Payment Term/i),
      '30D'
    );
    await user.click(
      within(addDialog).getByRole('button', { name: /Create Customer/i })
    );

    expect(await userScope.findByText('Gamma Trading')).toBeInTheDocument();
    expect(dbState.customerInserts).toHaveLength(1);
    expect(dbState.customerInserts[0]).toMatchObject({
      custno: 'C0099',
      custname: 'Gamma Trading',
      address: '99 Hope St',
      payterm: '30D',
      is_deleted: false,
    });
    expect(dbState.customerInserts[0].stamp).toMatch(/^ADD user_e2e /);

    // Edit, Delete, stamp, and admin sidebar links remain blocked for USER
    expect(
      userScope.queryByRole('button', { name: /^Edit\b/i })
    ).not.toBeInTheDocument();
    expect(
      userScope.queryByRole('button', { name: /^Delete\b/i })
    ).not.toBeInTheDocument();
    expect(userScope.queryByText('Audit Stamp')).not.toBeInTheDocument();
    expect(
      userScope.queryByText('ADD admin_e2e 2026-12-01 09:00 AM')
    ).not.toBeInTheDocument();

    const desktopSidebarAfter = userScope.getByRole('navigation', {
      name: /Primary navigation/i,
    });
    expect(
      within(desktopSidebarAfter).queryByRole('link', {
        name: /Deleted Customers/i,
      })
    ).not.toBeInTheDocument();
    expect(
      within(desktopSidebarAfter).queryByRole('link', { name: /^Admin$/i })
    ).not.toBeInTheDocument();

    // Direct navigation to /deleted-customers and /admin remains blocked
    act(() => {
      userBridgeRef.current.navigate(ROUTES.DELETED_CUSTOMERS);
    });
    await waitFor(() => {
      expect(userScope.getByTestId('current-location')).toHaveTextContent(
        ROUTES.CUSTOMERS
      );
    });

    act(() => {
      userBridgeRef.current.navigate(ROUTES.ADMIN);
    });
    await waitFor(() => {
      expect(userScope.getByTestId('current-location')).toHaveTextContent(
        ROUTES.CUSTOMERS
      );
    });
  });

  it('Workflow B: ADMIN (ADM_USER=1) is blocked from deactivating or altering rights of SUPERADMIN at both UI and service layers', async () => {
    const user = userEvent.setup();
    dbState.currentSession = createSessionFor(ADMIN_USER);

    const { view: adminAppView } = renderFullApp(ROUTES.ADMIN);
    const appScope = within(adminAppView.container);

    expect(await appScope.findByText('jcesperanza')).toBeInTheDocument();
    expect(appScope.getByText('user_e2e')).toBeInTheDocument();

    // UI Layer 1: AdminPage protects SUPERADMIN row while allowing ADMIN actions on standard USER
    const superadminRow = appScope.getByText('jcesperanza').closest('tr');
    const protectedBadge = within(superadminRow).getByText('Protected');
    expect(protectedBadge).toBeInTheDocument();
    expect(protectedBadge).toHaveAttribute(
      'title',
      SUPERADMIN_MODIFICATION_ERROR
    );
    const superManageBtn = within(superadminRow).getByRole('button', {
      name: /Manage Rights/i,
    });
    const superToggleBtn = within(superadminRow).getByRole('button', {
      name: /Activate|Deactivate/i,
    });
    expect(superManageBtn).toBeDisabled();
    expect(superManageBtn).toHaveAttribute('title', SUPERADMIN_MODIFICATION_ERROR);
    expect(superToggleBtn).toBeDisabled();
    expect(superToggleBtn).toHaveAttribute('title', SUPERADMIN_MODIFICATION_ERROR);

    const standardUserRow = appScope.getByText('user_e2e').closest('tr');
    expect(
      within(standardUserRow).getByRole('button', { name: /Manage Rights/i })
    ).toBeEnabled();
    expect(
      within(standardUserRow).getByRole('button', { name: /^Deactivate$/i })
    ).toBeEnabled();

    adminAppView.unmount();

    // UI Layer 2: UserRightsModal opened directly for SUPERADMIN by ADMIN locks all 9 toggles
    const modalView = render(
      <MemoryRouter>
        <AuthProvider>
          <UserRightsModal
            isOpen
            user={SUPERADMIN_USER}
            actorUserType={USER_TYPES.ADMIN}
            onClose={vi.fn()}
          />
        </AuthProvider>
      </MemoryRouter>
    );
    const modalScope = within(modalView.container);

    const dialog = await modalScope.findByRole('dialog');
    const alertBanner = await within(dialog).findByRole('alert');
    expect(alertBanner).toHaveTextContent(SUPERADMIN_PROTECTED_NOTICE);

    await waitFor(() => {
      expect(within(dialog).getAllByRole('switch')).toHaveLength(9);
    });

    for (const switchEl of within(dialog).getAllByRole('switch')) {
      expect(switchEl).toBeDisabled();
      expect(switchEl).toHaveAttribute('aria-disabled', 'true');
      expect(switchEl).toHaveAttribute('aria-readonly', 'true');
      expect(switchEl).toHaveAttribute('aria-checked', 'true');
      expect(switchEl).toHaveAttribute('title', SUPERADMIN_MODIFICATION_ERROR);
    }

    await user.click(
      within(dialog).getByRole('switch', { name: /Toggle CUST_ADD/i })
    );
    await user.click(
      within(dialog).getByRole('switch', { name: /Toggle ADM_USER/i })
    );

    // Service Layer: adminService rejects deactivation, activation, and rights updates on SUPERADMIN
    const deactivateResult = await deactivateUser(
      SUPERADMIN_USER.userId,
      ADMIN_USER.username,
      USER_TYPES.ADMIN
    );
    expect(deactivateResult.data).toBeNull();
    expect(deactivateResult.error).toBeInstanceOf(Error);
    expect(deactivateResult.error.message).toBe(SUPERADMIN_MODIFICATION_ERROR);

    const activateResult = await activateUser(
      SUPERADMIN_USER.userId,
      ADMIN_USER.username,
      USER_TYPES.ADMIN
    );
    expect(activateResult.data).toBeNull();
    expect(activateResult.error).toBeInstanceOf(Error);
    expect(activateResult.error.message).toBe(SUPERADMIN_MODIFICATION_ERROR);

    const admRightResult = await updateUserRight(
      SUPERADMIN_USER.userId,
      MODULES.ADM,
      RIGHTS.ADM_USER,
      0,
      USER_TYPES.ADMIN
    );
    expect(admRightResult.data).toBeNull();
    expect(admRightResult.error).toBeInstanceOf(Error);
    expect(admRightResult.error.message).toBe(SUPERADMIN_MODIFICATION_ERROR);

    const custAddRightResult = await updateUserRight(
      SUPERADMIN_USER.userId,
      MODULES.CUST,
      RIGHTS.CUST_ADD,
      0,
      USER_TYPES.ADMIN
    );
    expect(custAddRightResult.data).toBeNull();
    expect(custAddRightResult.error).toBeInstanceOf(Error);
    expect(custAddRightResult.error.message).toBe(SUPERADMIN_MODIFICATION_ERROR);

    expect(dbState.userUpdates).toHaveLength(0);
    expect(dbState.rightsUpdates).toHaveLength(0);
    expect(dbState.deleteCalls).toHaveLength(0);

    const storedSuperadmin = dbState.users.find(
      (row) => row.userId === SUPERADMIN_USER.userId
    );
    expect(storedSuperadmin.record_status).toBe(RECORD_STATUS.ACTIVE);
    const superadminRights = dbState.rights.filter(
      (row) => row.userId === SUPERADMIN_USER.userId
    );
    expect(superadminRights).toHaveLength(9);
    expect(superadminRights.every((row) => row.hasRight === 1)).toBe(true);
  });

  it('Workflow C1: INACTIVE user with all stored rights=1 is signed out and redirected at login', async () => {
    const user = userEvent.setup();
    dbState.currentSession = null;

    const { view, bridgeRef } = renderFullApp(ROUTES.LOGIN);
    const scope = within(view.container);

    const emailInput = await scope.findByLabelText(/Email/i);
    const passwordInput = scope.getByLabelText(/Password/i);

    await user.type(emailInput, INACTIVE_USER.email);
    await user.type(passwordInput, 'secret123');
    await user.click(scope.getByRole('button', { name: /^Sign in$/i }));

    await waitFor(() => {
      expect(signOutMock).toHaveBeenCalledTimes(1);
      expect(scope.getByTestId('current-location')).toHaveTextContent(
        `${ROUTES.LOGIN}?error=inactive`
      );
    });

    expect(await scope.findByText('Account inactive')).toBeInTheDocument();
    expect(bridgeRef.current.isAuthenticated).toBe(false);
    expect(
      Object.values(bridgeRef.current.rights).every((val) => val === 0)
    ).toBe(true);
    expect(scope.queryByText('Alpha Corp')).not.toBeInTheDocument();
  });

  it.each([ROUTES.CUSTOMERS, ROUTES.ADMIN, ROUTES.DELETED_CUSTOMERS])(
    'Workflow C2: INACTIVE ADMIN with all stored rights=1 is blocked at route %s',
    async (protectedRoute) => {
      dbState.currentSession = createSessionFor(INACTIVE_ADMIN);

      const { view, bridgeRef } = renderFullApp(protectedRoute);
      const scope = within(view.container);

      await waitFor(() => {
        expect(signOutMock).toHaveBeenCalledTimes(1);
        expect(scope.getByTestId('current-location')).toHaveTextContent(
          `${ROUTES.LOGIN}?error=inactive`
        );
      });

      expect(await scope.findByText('Account inactive')).toBeInTheDocument();
      expect(bridgeRef.current.isAuthenticated).toBe(false);
      expect(
        Object.values(bridgeRef.current.rights).every((val) => val === 0)
      ).toBe(true);
      expect(scope.queryByText('Alpha Corp')).not.toBeInTheDocument();
      expect(scope.queryByText('jcesperanza')).not.toBeInTheDocument();
      expect(
        scope.queryByRole('heading', { name: /Deleted Customers/i })
      ).not.toBeInTheDocument();
    }
  );

  it('Workflow C3: Active USER deactivated mid-session is ejected to /login?error=inactive on refreshProfile()', async () => {
    dbState.currentSession = createSessionFor(STANDARD_USER);

    const { view, bridgeRef } = renderFullApp(ROUTES.CUSTOMERS);
    const scope = within(view.container);

    expect(await scope.findByText('Alpha Corp')).toBeInTheDocument();

    const deactivateResult = await deactivateUser(
      STANDARD_USER.userId,
      ADMIN_USER.username,
      USER_TYPES.ADMIN
    );
    expect(deactivateResult.error).toBeNull();
    expect(deactivateResult.data.record_status).toBe(RECORD_STATUS.INACTIVE);

    await act(async () => {
      await bridgeRef.current.refreshProfile();
    });

    await waitFor(() => {
      expect(signOutMock).toHaveBeenCalledTimes(1);
      expect(scope.getByTestId('current-location')).toHaveTextContent(
        `${ROUTES.LOGIN}?error=inactive`
      );
    });

    expect(await scope.findByText('Account inactive')).toBeInTheDocument();
    expect(bridgeRef.current.isAuthenticated).toBe(false);
  });

  it('Hygiene check: core RBAC files contain zero console.log or hard-delete calls', () => {
    const filesToCheck = [
      'src/context/AuthContext.jsx',
      'src/context/UserRightsContext.jsx',
      'src/pages/AdminPage.jsx',
      'src/pages/CustomerListPage.jsx',
      'src/services/adminService.js',
    ];

    for (const relativePath of filesToCheck) {
      const fullPath = path.resolve(process.cwd(), relativePath);
      const source = fs.readFileSync(fullPath, 'utf8');
      expect(source).not.toMatch(/\bconsole\.log\b/);
      expect(source.replace(/timers\.delete\s*\(/g, '')).not.toMatch(
        /\.delete\s*\(/
      );
      expect(source).not.toMatch(/\bDELETE\s+FROM\b/i);
      expect(source).not.toMatch(/\bTRUNCATE\b/i);
    }
  });
});
