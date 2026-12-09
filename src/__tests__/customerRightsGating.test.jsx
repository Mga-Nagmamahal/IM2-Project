import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  RECORD_STATUS,
  RIGHTS,
  ROUTES,
  USER_TYPES,
} from '../constants/cmsContract';

const {
  useAuthMock,
  listCustomersMock,
  getCustomerByIdMock,
  createCustomerMock,
  updateCustomerMock,
  softDeleteCustomerMock,
  restoreCustomerMock,
  getSalesByCustomerMock,
} = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  listCustomersMock: vi.fn(),
  getCustomerByIdMock: vi.fn(),
  createCustomerMock: vi.fn(),
  updateCustomerMock: vi.fn(),
  softDeleteCustomerMock: vi.fn(),
  restoreCustomerMock: vi.fn(),
  getSalesByCustomerMock: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

vi.mock('../services/customerService', () => ({
  listCustomers: listCustomersMock,
  getCustomerById: getCustomerByIdMock,
  createCustomer: createCustomerMock,
  updateCustomer: updateCustomerMock,
  softDeleteCustomer: softDeleteCustomerMock,
  restoreCustomer: restoreCustomerMock,
}));

vi.mock('../services/salesService', () => ({
  getSalesByCustomer: getSalesByCustomerMock,
  getSalesDetail: vi.fn(),
}));

vi.mock('../services/auditLogService', () => ({
  getRecordAuditHistory: vi.fn().mockResolvedValue({ data: [], count: 0, error: null }),
}));

import { UserRightsContext } from '../context/UserRightsContext.jsx';
import CustomerListPage from '../pages/CustomerListPage.jsx';
import CustomerDetailPage from '../pages/CustomerDetailPage.jsx';

const ACTIVE_CUSTOMER = {
  custno: 'C0001',
  custname: 'Acme Trading',
  address: '123 Rizal Ave, Manila',
  payterm: '30D',
  is_deleted: false,
  stamp: 'ADD admin 2026-12-01 09:00 AM',
};

const INACTIVE_CUSTOMER = {
  custno: 'C0099',
  custname: 'Closed Corp',
  address: '789 Taft Ave, Pasay',
  payterm: '45D',
  is_deleted: true,
  stamp: 'DELETE admin 2026-12-03 04:30 PM',
};

const ALL_RIGHT_CODES = Object.values(RIGHTS);

function buildRightsMap(overrides = {}) {
  const base = ALL_RIGHT_CODES.reduce((acc, code) => {
    acc[code] = 0;
    return acc;
  }, {});
  return { ...base, ...overrides };
}

function createRightsContextValue({ userType, rightsMap }) {
  const isSuperAdmin = userType === USER_TYPES.SUPERADMIN;
  return {
    rights: rightsMap,
    loading: false,
    error: null,
    isSuperAdmin,
    hasRight: (code) => {
      if (isSuperAdmin) {
        return true;
      }
      return Boolean(rightsMap?.[code] === 1);
    },
    refreshRights: vi.fn(),
  };
}

function setAuthProfile({
  userType = USER_TYPES.USER,
  username = 'staff_user',
  email = 'staff@hope.com',
} = {}) {
  // Deliberately omit hasRight/isSuperAdmin on AuthContext to prove useRights() drives gating.
  useAuthMock.mockReturnValue({
    session: { user: { id: 'user-1', email } },
    user: { id: 'user-1', email },
    profile: {
      userId: 'user-1',
      username,
      email,
      user_type: userType,
      record_status: RECORD_STATUS.ACTIVE,
    },
    loading: false,
    isAuthenticated: true,
  });
}

function renderListWithRights({
  userType = USER_TYPES.USER,
  rightsOverrides = {},
  initialEntry = ROUTES.CUSTOMERS,
  props = {},
} = {}) {
  setAuthProfile({ userType });
  const rightsMap = buildRightsMap(rightsOverrides);
  const rightsValue = createRightsContextValue({ userType, rightsMap });

  return render(
    <UserRightsContext.Provider value={rightsValue}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route
            path={ROUTES.CUSTOMERS}
            element={<CustomerListPage searchDebounceMs={0} {...props} />}
          />
        </Routes>
      </MemoryRouter>
    </UserRightsContext.Provider>
  );
}

function renderDetailWithRights({
  userType = USER_TYPES.USER,
  rightsOverrides = {},
  initialEntry = `${ROUTES.CUSTOMERS}/C0001`,
  props = {},
} = {}) {
  setAuthProfile({ userType });
  const rightsMap = buildRightsMap(rightsOverrides);
  const rightsValue = createRightsContextValue({ userType, rightsMap });

  return render(
    <UserRightsContext.Provider value={rightsValue}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route
            path={ROUTES.CUSTOMER_DETAIL}
            element={<CustomerDetailPage {...props} />}
          />
        </Routes>
      </MemoryRouter>
    </UserRightsContext.Provider>
  );
}

describe('PR #34 Customer RBAC Rights Gating', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listCustomersMock.mockResolvedValue({
      data: [ACTIVE_CUSTOMER],
      count: 1,
      error: null,
    });
    getCustomerByIdMock.mockResolvedValue({
      data: ACTIVE_CUSTOMER,
      count: 1,
      error: null,
    });
    getSalesByCustomerMock.mockResolvedValue({
      data: [],
      count: 0,
      error: null,
    });
  });

  it('USER with CUST_VIEW=1 and CUST_ADD/EDIT/DEL=0 sees zero Add/Edit/Delete buttons, zero stamp column, and zero INACTIVE rows', async () => {
    // Even if backend/mock returned an INACTIVE row, USER UI must filter it out.
    listCustomersMock.mockResolvedValueOnce({
      data: [ACTIVE_CUSTOMER, INACTIVE_CUSTOMER],
      count: 2,
      error: null,
    });

    const listView = renderListWithRights({
      userType: USER_TYPES.USER,
      rightsOverrides: {
        [RIGHTS.CUST_VIEW]: 1,
        [RIGHTS.CUST_ADD]: 0,
        [RIGHTS.CUST_EDIT]: 0,
        [RIGHTS.CUST_DEL]: 0,
      },
    });

    const table = await listView.findByRole('table');
    expect(within(table).getByText('Acme Trading')).toBeInTheDocument();
    expect(within(table).queryByText('Closed Corp')).not.toBeInTheDocument();

    expect(
      listView.queryByRole('button', { name: /Add Customer/i })
    ).not.toBeInTheDocument();
    expect(
      listView.queryByRole('button', { name: /Edit/i })
    ).not.toBeInTheDocument();
    expect(
      listView.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
    expect(
      listView.queryByRole('button', { name: /Restore/i })
    ).not.toBeInTheDocument();

    expect(within(table).queryByText('Audit Stamp')).not.toBeInTheDocument();
    expect(within(table).queryByText('Status')).not.toBeInTheDocument();
    expect(
      listView.queryByText(ACTIVE_CUSTOMER.stamp)
    ).not.toBeInTheDocument();
    expect(
      listView.queryByRole('tablist', { name: /Customer status filter/i })
    ).not.toBeInTheDocument();

    listView.unmount();

    // CustomerDetailPage hides Edit/Delete/Restore, Status, and Audit Stamp from USER
    const detailView = renderDetailWithRights({
      userType: USER_TYPES.USER,
      rightsOverrides: {
        [RIGHTS.CUST_VIEW]: 1,
        [RIGHTS.CUST_ADD]: 0,
        [RIGHTS.CUST_EDIT]: 0,
        [RIGHTS.CUST_DEL]: 0,
      },
    });

    await detailView.findByRole('heading', { name: 'Acme Trading' });
    expect(
      detailView.queryByRole('button', { name: /Edit/i })
    ).not.toBeInTheDocument();
    expect(
      detailView.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
    expect(
      detailView.queryByRole('button', { name: /Restore/i })
    ).not.toBeInTheDocument();
    expect(detailView.queryByText('Audit Stamp')).not.toBeInTheDocument();
    expect(
      detailView.queryByText(ACTIVE_CUSTOMER.stamp)
    ).not.toBeInTheDocument();
    expect(
      detailView.queryByText(RECORD_STATUS.ACTIVE)
    ).not.toBeInTheDocument();
    detailView.unmount();

    // Direct URL to INACTIVE customer is hidden from USER
    getCustomerByIdMock.mockResolvedValueOnce({
      data: INACTIVE_CUSTOMER,
      count: 1,
      error: null,
    });
    const inactiveDetailForUser = renderDetailWithRights({
      userType: USER_TYPES.USER,
      rightsOverrides: { [RIGHTS.CUST_VIEW]: 1 },
      initialEntry: `${ROUTES.CUSTOMERS}/C0099`,
    });
    expect(
      await inactiveDetailForUser.findByRole('heading', {
        name: /Customer not found/i,
      })
    ).toBeInTheDocument();
    expect(
      inactiveDetailForUser.queryByText('Closed Corp')
    ).not.toBeInTheDocument();
    expect(
      inactiveDetailForUser.queryByText(INACTIVE_CUSTOMER.stamp)
    ).not.toBeInTheDocument();
  });

  it('USER granted CUST_ADD=1 sees Add Customer only (no Edit/Delete, no stamp)', async () => {
    const user = userEvent.setup();

    renderListWithRights({
      userType: USER_TYPES.USER,
      rightsOverrides: {
        [RIGHTS.CUST_VIEW]: 1,
        [RIGHTS.CUST_ADD]: 1,
        [RIGHTS.CUST_EDIT]: 0,
        [RIGHTS.CUST_DEL]: 0,
      },
    });

    const table = await screen.findByRole('table');
    expect(within(table).getByText('Acme Trading')).toBeInTheDocument();

    const addButton = screen.getByRole('button', { name: 'Add Customer' });
    expect(addButton).toBeInTheDocument();

    expect(
      screen.queryByRole('button', { name: /Edit/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Restore/i })
    ).not.toBeInTheDocument();
    expect(within(table).queryByText('Audit Stamp')).not.toBeInTheDocument();
    expect(screen.queryByText(ACTIVE_CUSTOMER.stamp)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('tablist', { name: /Customer status filter/i })
    ).not.toBeInTheDocument();

    await user.click(addButton);
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Add Customer' })
    ).toBeInTheDocument();
  });

  it('ADMIN with CUST_ADD=1, CUST_EDIT=1, CUST_DEL=1 sees Add, Edit, Delete, INACTIVE rows, and stamp column', async () => {
    listCustomersMock.mockResolvedValueOnce({
      data: [ACTIVE_CUSTOMER, INACTIVE_CUSTOMER],
      count: 2,
      error: null,
    });

    const listView = renderListWithRights({
      userType: USER_TYPES.ADMIN,
      rightsOverrides: {
        [RIGHTS.CUST_VIEW]: 1,
        [RIGHTS.CUST_ADD]: 1,
        [RIGHTS.CUST_EDIT]: 1,
        [RIGHTS.CUST_DEL]: 1,
        [RIGHTS.ADM_USER]: 1,
      },
    });

    const table = await listView.findByRole('table');
    expect(within(table).getByText('Audit Stamp')).toBeInTheDocument();
    expect(within(table).getByText('Status')).toBeInTheDocument();
    expect(within(table).getByText(ACTIVE_CUSTOMER.stamp)).toBeInTheDocument();
    expect(
      within(table).getByText(INACTIVE_CUSTOMER.stamp)
    ).toBeInTheDocument();
    expect(
      listView.getByRole('tablist', { name: /Customer status filter/i })
    ).toBeInTheDocument();

    expect(
      listView.getByRole('button', { name: 'Add Customer' })
    ).toBeInTheDocument();
    expect(
      listView.getByRole('button', { name: 'Edit Acme Trading' })
    ).toBeInTheDocument();
    expect(
      listView.getByRole('button', { name: 'Delete Acme Trading' })
    ).toBeInTheDocument();
    expect(
      listView.getByRole('button', { name: 'Restore Closed Corp' })
    ).toBeInTheDocument();
    listView.unmount();

    // Detail page for ADMIN shows Edit, Delete, Status, and Audit Stamp
    const detailView = renderDetailWithRights({
      userType: USER_TYPES.ADMIN,
      rightsOverrides: {
        [RIGHTS.CUST_VIEW]: 1,
        [RIGHTS.CUST_ADD]: 1,
        [RIGHTS.CUST_EDIT]: 1,
        [RIGHTS.CUST_DEL]: 1,
      },
    });
    await detailView.findByRole('heading', { name: 'Acme Trading' });
    expect(
      detailView.getByRole('button', { name: 'Edit Acme Trading' })
    ).toBeInTheDocument();
    expect(
      detailView.getByRole('button', { name: 'Delete Acme Trading' })
    ).toBeInTheDocument();
    expect(detailView.getByText('Audit Stamp')).toBeInTheDocument();
    expect(detailView.getByText(ACTIVE_CUSTOMER.stamp)).toBeInTheDocument();
    detailView.unmount();

    // ADMIN with CUST_DEL=0 sees Add/Edit and stamp, but zero Delete buttons
    const partialAdmin = renderListWithRights({
      userType: USER_TYPES.ADMIN,
      rightsOverrides: {
        [RIGHTS.CUST_VIEW]: 1,
        [RIGHTS.CUST_ADD]: 1,
        [RIGHTS.CUST_EDIT]: 1,
        [RIGHTS.CUST_DEL]: 0,
      },
    });
    await partialAdmin.findByText('Acme Trading');
    expect(
      partialAdmin.getByRole('button', { name: 'Add Customer' })
    ).toBeInTheDocument();
    expect(
      partialAdmin.getByRole('button', { name: 'Edit Acme Trading' })
    ).toBeInTheDocument();
    expect(
      partialAdmin.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
    expect(partialAdmin.getByText(ACTIVE_CUSTOMER.stamp)).toBeInTheDocument();
  });

  it('SUPERADMIN sees all buttons and stamp column on both list and detail pages', async () => {
    listCustomersMock.mockResolvedValueOnce({
      data: [ACTIVE_CUSTOMER, INACTIVE_CUSTOMER],
      count: 2,
      error: null,
    });

    const listView = renderListWithRights({
      userType: USER_TYPES.SUPERADMIN,
      rightsOverrides: {},
    });

    const table = await listView.findByRole('table');
    expect(
      listView.getByRole('button', { name: 'Add Customer' })
    ).toBeInTheDocument();
    expect(
      listView.getByRole('button', { name: 'Edit Acme Trading' })
    ).toBeInTheDocument();
    expect(
      listView.getByRole('button', { name: 'Delete Acme Trading' })
    ).toBeInTheDocument();
    expect(
      listView.getByRole('button', { name: 'Restore Closed Corp' })
    ).toBeInTheDocument();
    expect(within(table).getByText('Audit Stamp')).toBeInTheDocument();
    expect(within(table).getByText(ACTIVE_CUSTOMER.stamp)).toBeInTheDocument();
    expect(
      listView.getByRole('tablist', { name: /Customer status filter/i })
    ).toBeInTheDocument();
    listView.unmount();

    const detailView = renderDetailWithRights({
      userType: USER_TYPES.SUPERADMIN,
      rightsOverrides: {},
    });
    await detailView.findByRole('heading', { name: 'Acme Trading' });
    expect(
      detailView.getByRole('button', { name: 'Edit Acme Trading' })
    ).toBeInTheDocument();
    expect(
      detailView.getByRole('button', { name: 'Delete Acme Trading' })
    ).toBeInTheDocument();
    expect(detailView.getByText('Audit Stamp')).toBeInTheDocument();
    expect(detailView.getByText(ACTIVE_CUSTOMER.stamp)).toBeInTheDocument();
  });

  it('blocks direct URL modal triggers when corresponding right is 0 and allows them when granted', async () => {
    // 1. ?action=add blocked when CUST_ADD=0
    const blockedAdd = renderListWithRights({
      userType: USER_TYPES.USER,
      rightsOverrides: { [RIGHTS.CUST_VIEW]: 1, [RIGHTS.CUST_ADD]: 0 },
      initialEntry: `${ROUTES.CUSTOMERS}?action=add`,
    });
    await blockedAdd.findByText('Acme Trading');
    expect(blockedAdd.queryByRole('dialog')).not.toBeInTheDocument();
    blockedAdd.unmount();

    // 2. ?action=add allowed when CUST_ADD=1
    const allowedAdd = renderListWithRights({
      userType: USER_TYPES.USER,
      rightsOverrides: { [RIGHTS.CUST_VIEW]: 1, [RIGHTS.CUST_ADD]: 1 },
      initialEntry: `${ROUTES.CUSTOMERS}?action=add`,
    });
    expect(
      await allowedAdd.findByRole('heading', { name: 'Add Customer' })
    ).toBeInTheDocument();
    allowedAdd.unmount();

    // 3. ?action=edit blocked on list and detail when CUST_EDIT=0
    const blockedListEdit = renderListWithRights({
      userType: USER_TYPES.USER,
      rightsOverrides: { [RIGHTS.CUST_VIEW]: 1, [RIGHTS.CUST_EDIT]: 0 },
      initialEntry: `${ROUTES.CUSTOMERS}?action=edit&custno=C0001`,
    });
    await blockedListEdit.findByText('Acme Trading');
    expect(blockedListEdit.queryByRole('dialog')).not.toBeInTheDocument();
    blockedListEdit.unmount();

    const blockedDetailEdit = renderDetailWithRights({
      userType: USER_TYPES.USER,
      rightsOverrides: { [RIGHTS.CUST_VIEW]: 1, [RIGHTS.CUST_EDIT]: 0 },
      initialEntry: `${ROUTES.CUSTOMERS}/C0001?action=edit`,
    });
    await blockedDetailEdit.findByRole('heading', { name: 'Acme Trading' });
    expect(blockedDetailEdit.queryByRole('dialog')).not.toBeInTheDocument();
    blockedDetailEdit.unmount();

    // 4. ?action=delete blocked on list and detail when CUST_DEL=0
    const blockedListDelete = renderListWithRights({
      userType: USER_TYPES.USER,
      rightsOverrides: { [RIGHTS.CUST_VIEW]: 1, [RIGHTS.CUST_DEL]: 0 },
      initialEntry: `${ROUTES.CUSTOMERS}?action=delete&custno=C0001`,
    });
    await blockedListDelete.findByText('Acme Trading');
    expect(blockedListDelete.queryByRole('dialog')).not.toBeInTheDocument();
    blockedListDelete.unmount();

    const blockedDetailDelete = renderDetailWithRights({
      userType: USER_TYPES.USER,
      rightsOverrides: { [RIGHTS.CUST_VIEW]: 1, [RIGHTS.CUST_DEL]: 0 },
      initialEntry: `${ROUTES.CUSTOMERS}/C0001?action=delete`,
    });
    await blockedDetailDelete.findByRole('heading', { name: 'Acme Trading' });
    expect(blockedDetailDelete.queryByRole('dialog')).not.toBeInTheDocument();
    blockedDetailDelete.unmount();

    // 5. ?action=edit and ?action=delete allowed on detail when corresponding right is 1
    const allowedDetailEdit = renderDetailWithRights({
      userType: USER_TYPES.USER,
      rightsOverrides: { [RIGHTS.CUST_VIEW]: 1, [RIGHTS.CUST_EDIT]: 1 },
      initialEntry: `${ROUTES.CUSTOMERS}/C0001?action=edit`,
    });
    expect(
      await allowedDetailEdit.findByRole('heading', { name: 'Edit Customer' })
    ).toBeInTheDocument();
    allowedDetailEdit.unmount();

    const allowedDetailDelete = renderDetailWithRights({
      userType: USER_TYPES.USER,
      rightsOverrides: { [RIGHTS.CUST_VIEW]: 1, [RIGHTS.CUST_DEL]: 1 },
      initialEntry: `${ROUTES.CUSTOMERS}/C0001?action=delete`,
    });
    expect(
      await allowedDetailDelete.findByRole('heading', {
        name: 'Soft Delete Customer',
      })
    ).toBeInTheDocument();
  });

  it('contains zero console.log statements in CustomerListPage and CustomerDetailPage', () => {
    const files = [
      path.resolve(process.cwd(), 'src/pages/CustomerListPage.jsx'),
      path.resolve(process.cwd(), 'src/pages/CustomerDetailPage.jsx'),
    ];
    for (const filePath of files) {
      const source = fs.readFileSync(filePath, 'utf8');
      expect(source).not.toMatch(/\bconsole\.log\b/);
    }
  });
});
