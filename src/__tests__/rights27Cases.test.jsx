import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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
  listCustomersMock,
  getCustomersMock,
  getCustomerByIdMock,
  createCustomerMock,
  updateCustomerMock,
  softDeleteCustomerMock,
  restoreCustomerMock,
  getAllSalesMock,
  getSalesByCustomerMock,
  getSalesDetailMock,
  getProductsMock,
  getPriceHistoryMock,
  getCurrentPriceMock,
} = vi.hoisted(() => {
  const eq = vi.fn();
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));

  return {
    eqMock: eq,
    selectMock: select,
    fromMock: from,
    useAuthMock: vi.fn(),
    listCustomersMock: vi.fn(),
    getCustomersMock: vi.fn(),
    getCustomerByIdMock: vi.fn(),
    createCustomerMock: vi.fn(),
    updateCustomerMock: vi.fn(),
    softDeleteCustomerMock: vi.fn(),
    restoreCustomerMock: vi.fn(),
    getAllSalesMock: vi.fn(),
    getSalesByCustomerMock: vi.fn(),
    getSalesDetailMock: vi.fn(),
    getProductsMock: vi.fn(),
    getPriceHistoryMock: vi.fn(),
    getCurrentPriceMock: vi.fn(),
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

vi.mock('../services/customerService', () => ({
  listCustomers: listCustomersMock,
  getCustomers: getCustomersMock,
  getCustomerById: getCustomerByIdMock,
  createCustomer: createCustomerMock,
  addCustomer: createCustomerMock,
  updateCustomer: updateCustomerMock,
  softDeleteCustomer: softDeleteCustomerMock,
  restoreCustomer: restoreCustomerMock,
  recoverCustomer: restoreCustomerMock,
}));

vi.mock('../services/salesService', () => ({
  getAllSales: getAllSalesMock,
  getSalesByCustomer: getSalesByCustomerMock,
  getSalesDetail: getSalesDetailMock,
}));

vi.mock('../services/productService', () => ({
  getProducts: getProductsMock,
  getPriceHistory: getPriceHistoryMock,
  getCurrentPrice: getCurrentPriceMock,
}));

vi.mock('../services/auditLogService', () => ({
  listAuditLogs: vi.fn().mockResolvedValue({ data: [], count: 0, error: null }),
  getRecordAuditHistory: vi.fn().mockResolvedValue({ data: [], count: 0, error: null }),
}));

import { UserRightsProvider, useRights } from '../context/UserRightsContext.jsx';
import RightGate from '../components/RightGate.jsx';
import App from '../App.jsx';

const ACTIVE_CUSTOMER = {
  custno: 'C0001',
  custname: 'Acme Trading',
  address: '123 Rizal Ave, Manila',
  payterm: '30D',
  is_deleted: false,
  stamp: 'ADD admin 2026-12-01 09:00 AM',
};

const CANONICAL_RIGHTS_DEF = [
  { rightCode: RIGHTS.CUST_VIEW, moduleCode: MODULES.CUST },
  { rightCode: RIGHTS.CUST_ADD, moduleCode: MODULES.CUST },
  { rightCode: RIGHTS.CUST_EDIT, moduleCode: MODULES.CUST },
  { rightCode: RIGHTS.CUST_DEL, moduleCode: MODULES.CUST },
  { rightCode: RIGHTS.SALES_VIEW, moduleCode: MODULES.SALES },
  { rightCode: RIGHTS.SD_VIEW, moduleCode: MODULES.SALES },
  { rightCode: RIGHTS.PROD_VIEW, moduleCode: MODULES.PROD },
  { rightCode: RIGHTS.PRICE_VIEW, moduleCode: MODULES.PROD },
  { rightCode: RIGHTS.ADM_USER, moduleCode: MODULES.ADM },
];

const DEFAULT_USER_GRANTED = new Set([
  RIGHTS.CUST_VIEW,
  RIGHTS.SALES_VIEW,
  RIGHTS.SD_VIEW,
  RIGHTS.PROD_VIEW,
  RIGHTS.PRICE_VIEW,
]);

const ROLE_ORDER = [
  USER_TYPES.USER,
  USER_TYPES.ADMIN,
  USER_TYPES.SUPERADMIN,
];

export const RIGHTS_MATRIX_27 = ROLE_ORDER.flatMap((role, roleIdx) =>
  CANONICAL_RIGHTS_DEF.map((def, rightIdx) => ({
    caseNumber: roleIdx * CANONICAL_RIGHTS_DEF.length + rightIdx + 1,
    role,
    rightCode: def.rightCode,
    moduleCode: def.moduleCode,
    defaultProvisioned:
      role === USER_TYPES.USER
        ? DEFAULT_USER_GRANTED.has(def.rightCode)
          ? 1
          : 0
        : 1,
  }))
);

function buildDefaultRowsForRole(role) {
  return CANONICAL_RIGHTS_DEF.map(({ rightCode, moduleCode }) => ({
    moduleCode,
    rightCode,
    hasRight:
      role === USER_TYPES.USER
        ? DEFAULT_USER_GRANTED.has(rightCode)
          ? 1
          : 0
        : 1,
  }));
}

function buildRowsWithOverride(targetRightCode, hasRightValue) {
  return CANONICAL_RIGHTS_DEF.map(({ rightCode, moduleCode }) => ({
    moduleCode,
    rightCode,
    hasRight: rightCode === targetRightCode ? hasRightValue : 0,
  }));
}

function buildRowsWithMap(overrides = {}) {
  return CANONICAL_RIGHTS_DEF.map(({ rightCode, moduleCode }) => ({
    moduleCode,
    rightCode,
    hasRight: overrides[rightCode] === 1 ? 1 : 0,
  }));
}

function setAuthForRole(role) {
  const lower = role.toLowerCase();
  const id = `user-${lower}-01`;
  const email = `${lower}@hopeinc.com`;
  const username = `${lower}_acct`;

  useAuthMock.mockReturnValue({
    session: { user: { id, email } },
    user: { id, email },
    profile: {
      userId: id,
      username,
      email,
      user_type: role,
      record_status: RECORD_STATUS.ACTIVE,
    },
    loading: false,
    isAuthenticated: true,
    isActive: true,
    signOut: vi.fn().mockResolvedValue({ error: null }),
  });
}

function RightsAndGateProbe({ rightCode }) {
  const { loading, isSuperAdmin, hasRight } = useRights();

  return (
    <div>
      <span data-testid="rights-loading">{String(loading)}</span>
      <span data-testid="is-superadmin">{String(isSuperAdmin)}</span>
      <span data-testid="has-right-result">{String(hasRight(rightCode))}</span>
    </div>
  );
}

async function renderProbeAndGate(role, rows, rightCode) {
  setAuthForRole(role);
  eqMock.mockResolvedValue({ data: rows, error: null });

  const view = render(
    <UserRightsProvider>
      <MemoryRouter>
        <RightsAndGateProbe rightCode={rightCode} />
        <RightGate rightCode={rightCode}>
          <div data-testid="gated-secret">Authorized:{rightCode}</div>
        </RightGate>
      </MemoryRouter>
    </UserRightsProvider>
  );

  await waitFor(() => {
    expect(screen.getByTestId('rights-loading')).toHaveTextContent('false');
  });

  return view;
}

async function renderAppAtRoute(role, initialEntry, rightsOverrides) {
  setAuthForRole(role);
  eqMock.mockResolvedValue({
    data: buildRowsWithMap(rightsOverrides),
    error: null,
  });

  const view = render(
    <UserRightsProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <App />
      </MemoryRouter>
    </UserRightsProvider>
  );

  await waitFor(() => {
    expect(
      screen.getByRole('navigation', { name: /Primary navigation/i })
    ).toBeInTheDocument();
  });

  return view;
}

async function assertRightUiAndNavGating({ role, rightCode, grantedValue }) {
  const expectedAllowed =
    role === USER_TYPES.SUPERADMIN ? true : grantedValue === 1;

  if (rightCode === RIGHTS.CUST_VIEW) {
    const view = await renderAppAtRoute(role, ROUTES.CUSTOMERS, {
      [RIGHTS.CUST_VIEW]: grantedValue,
    });
    const nav = screen.getByRole('navigation', { name: /Primary navigation/i });

    if (expectedAllowed) {
      const link = within(nav).getByRole('link', { name: 'Customers' });
      expect(link).toHaveAttribute('href', ROUTES.CUSTOMERS);
      expect(await screen.findByText('Acme Trading')).toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: 'Access Denied' })
      ).not.toBeInTheDocument();
    } else {
      expect(
        within(nav).queryByRole('link', { name: 'Customers' })
      ).not.toBeInTheDocument();
      expect(
        await screen.findByRole('heading', { name: 'Access Denied' })
      ).toBeInTheDocument();
      expect(screen.getByText('403 Forbidden')).toBeInTheDocument();
    }

    view.unmount();
    return;
  }

  if (rightCode === RIGHTS.CUST_ADD) {
    const view = await renderAppAtRoute(role, ROUTES.CUSTOMERS, {
      [RIGHTS.CUST_VIEW]: 1,
      [RIGHTS.CUST_ADD]: grantedValue,
    });
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Acme Trading')).toBeInTheDocument();

    if (role === USER_TYPES.USER) {
      expect(within(table).queryByText('Audit Stamp')).not.toBeInTheDocument();
    } else {
      expect(within(table).getByText('Audit Stamp')).toBeInTheDocument();
    }

    if (expectedAllowed) {
      expect(
        screen.getByRole('button', { name: 'Add Customer' })
      ).toBeInTheDocument();
    } else {
      expect(
        screen.queryByRole('button', { name: 'Add Customer' })
      ).not.toBeInTheDocument();
    }

    view.unmount();
    return;
  }

  if (rightCode === RIGHTS.CUST_EDIT) {
    const view = await renderAppAtRoute(role, ROUTES.CUSTOMERS, {
      [RIGHTS.CUST_VIEW]: 1,
      [RIGHTS.CUST_EDIT]: grantedValue,
    });
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Acme Trading')).toBeInTheDocument();

    if (expectedAllowed) {
      expect(
        screen.getByRole('button', { name: 'Edit Acme Trading' })
      ).toBeInTheDocument();
    } else {
      expect(
        screen.queryByRole('button', { name: 'Edit Acme Trading' })
      ).not.toBeInTheDocument();
    }

    view.unmount();
    return;
  }

  if (rightCode === RIGHTS.CUST_DEL) {
    const view = await renderAppAtRoute(role, ROUTES.CUSTOMERS, {
      [RIGHTS.CUST_VIEW]: 1,
      [RIGHTS.CUST_DEL]: grantedValue,
    });
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Acme Trading')).toBeInTheDocument();

    if (expectedAllowed) {
      expect(
        screen.getByRole('button', { name: 'Delete Acme Trading' })
      ).toBeInTheDocument();
    } else {
      expect(
        screen.queryByRole('button', { name: 'Delete Acme Trading' })
      ).not.toBeInTheDocument();
    }

    view.unmount();
    return;
  }

  if (rightCode === RIGHTS.SALES_VIEW) {
    const view = await renderAppAtRoute(role, ROUTES.SALES, {
      [RIGHTS.SALES_VIEW]: grantedValue,
    });
    const nav = screen.getByRole('navigation', { name: /Primary navigation/i });

    if (expectedAllowed) {
      const link = within(nav).getByRole('link', { name: 'Sales' });
      expect(link).toHaveAttribute('href', ROUTES.SALES);
      expect(
        await screen.findByRole('heading', { name: 'Sales' })
      ).toBeInTheDocument();
    } else {
      expect(
        within(nav).queryByRole('link', { name: 'Sales' })
      ).not.toBeInTheDocument();
      expect(
        await screen.findByRole('heading', { name: 'Access Denied' })
      ).toBeInTheDocument();
    }

    view.unmount();
    return;
  }

  if (rightCode === RIGHTS.SD_VIEW) {
    setAuthForRole(role);
    eqMock.mockResolvedValue({
      data: buildRowsWithMap({ [RIGHTS.SD_VIEW]: grantedValue }),
      error: null,
    });

    const view = render(
      <UserRightsProvider>
        <MemoryRouter>
          <RightsAndGateProbe rightCode={RIGHTS.SD_VIEW} />
          <RightGate rightCode={RIGHTS.SD_VIEW}>
            <section aria-label="Sales Detail Panel">
              Sales Detail Content
            </section>
          </RightGate>
        </MemoryRouter>
      </UserRightsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('rights-loading')).toHaveTextContent('false');
    });

    if (expectedAllowed) {
      expect(screen.getByText('Sales Detail Content')).toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: 'Access Denied' })
      ).not.toBeInTheDocument();
    } else {
      expect(screen.queryByText('Sales Detail Content')).not.toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: 'Access Denied' })
      ).toBeInTheDocument();
    }

    view.unmount();
    return;
  }

  if (rightCode === RIGHTS.PROD_VIEW) {
    const view = await renderAppAtRoute(role, ROUTES.PRODUCTS, {
      [RIGHTS.PROD_VIEW]: grantedValue,
    });
    const nav = screen.getByRole('navigation', { name: /Primary navigation/i });

    if (expectedAllowed) {
      const link = within(nav).getByRole('link', { name: 'Products' });
      expect(link).toHaveAttribute('href', ROUTES.PRODUCTS);
      expect(
        await screen.findByRole('heading', { name: 'Product Catalogue' })
      ).toBeInTheDocument();
    } else {
      expect(
        within(nav).queryByRole('link', { name: 'Products' })
      ).not.toBeInTheDocument();
      expect(
        await screen.findByRole('heading', { name: 'Access Denied' })
      ).toBeInTheDocument();
    }

    view.unmount();
    return;
  }

  if (rightCode === RIGHTS.PRICE_VIEW) {
    setAuthForRole(role);
    eqMock.mockResolvedValue({
      data: buildRowsWithMap({ [RIGHTS.PRICE_VIEW]: grantedValue }),
      error: null,
    });

    const view = render(
      <UserRightsProvider>
        <MemoryRouter>
          <RightsAndGateProbe rightCode={RIGHTS.PRICE_VIEW} />
          <RightGate rightCode={RIGHTS.PRICE_VIEW}>
            <section aria-label="Price History Panel">
              Price History Content
            </section>
          </RightGate>
        </MemoryRouter>
      </UserRightsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('rights-loading')).toHaveTextContent('false');
    });

    if (expectedAllowed) {
      expect(screen.getByText('Price History Content')).toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: 'Access Denied' })
      ).not.toBeInTheDocument();
    } else {
      expect(
        screen.queryByText('Price History Content')
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole('heading', { name: 'Access Denied' })
      ).toBeInTheDocument();
    }

    view.unmount();
    return;
  }

  if (rightCode === RIGHTS.ADM_USER) {
    const view = await renderAppAtRoute(role, ROUTES.ADMIN, {
      [RIGHTS.ADM_USER]: grantedValue,
    });
    const nav = screen.getByRole('navigation', { name: /Primary navigation/i });

    if (role === USER_TYPES.USER) {
      expect(
        within(nav).queryByRole('link', { name: 'Deleted Customers' })
      ).not.toBeInTheDocument();
    } else {
      const deletedLink = within(nav).getByRole('link', {
        name: 'Deleted Customers',
      });
      expect(deletedLink).toHaveAttribute('href', ROUTES.DELETED_CUSTOMERS);
    }

    if (expectedAllowed) {
      const adminLink = within(nav).getByRole('link', { name: 'Admin' });
      expect(adminLink).toHaveAttribute('href', ROUTES.ADMIN);
      expect(
        await screen.findByRole('heading', { name: 'Admin' })
      ).toBeInTheDocument();
    } else {
      expect(
        within(nav).queryByRole('link', { name: 'Admin' })
      ).not.toBeInTheDocument();
      expect(
        await screen.findByRole('heading', { name: 'Access Denied' })
      ).toBeInTheDocument();
    }

    view.unmount();
  }
}

describe('PR #36 — 27-Case RBAC Matrix (3 Roles x 9 Rights)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listCustomersMock.mockResolvedValue({
      data: [ACTIVE_CUSTOMER],
      count: 1,
      error: null,
    });
    getCustomersMock.mockResolvedValue({
      data: [ACTIVE_CUSTOMER],
      count: 1,
      error: null,
    });
    getCustomerByIdMock.mockResolvedValue({
      data: ACTIVE_CUSTOMER,
      count: 1,
      error: null,
    });
    getAllSalesMock.mockResolvedValue({ data: [], count: 0, error: null });
    getSalesByCustomerMock.mockResolvedValue({ data: [], count: 0, error: null });
    getSalesDetailMock.mockResolvedValue({ data: [], count: 0, error: null });
    getProductsMock.mockResolvedValue({ data: [], count: 0, error: null });
    getPriceHistoryMock.mockResolvedValue({ data: [], count: 0, error: null });
    getCurrentPriceMock.mockResolvedValue({ data: null, error: null });
  });

  afterEach(() => {
    cleanup();
  });

  it('covers all 3 roles x 9 rights = 27 unique combinations from cmsContract', () => {
    const roles = Object.values(USER_TYPES);
    const rights = Object.values(RIGHTS);
    expect(roles).toHaveLength(3);
    expect(rights).toHaveLength(9);
    expect(RIGHTS_MATRIX_27).toHaveLength(27);

    const uniqueKeys = new Set(
      RIGHTS_MATRIX_27.map((entry) => `${entry.role}:${entry.rightCode}`)
    );
    expect(uniqueKeys.size).toBe(27);

    for (const role of roles) {
      for (const rightCode of rights) {
        expect(uniqueKeys.has(`${role}:${rightCode}`)).toBe(true);
      }
    }
  });

  it.each(RIGHTS_MATRIX_27)(
    'Case #$caseNumber [$role x $rightCode ($moduleCode)] enforces hasRight(), RightGate, and UI/navigation gating',
    async ({ role, rightCode, defaultProvisioned }) => {
      // Check A: Default provisioned state via real UserRightsProvider + RightGate
      const defaultView = await renderProbeAndGate(
        role,
        buildDefaultRowsForRole(role),
        rightCode
      );
      expect(fromMock).toHaveBeenCalledWith(TABLES.USER_MODULE_RIGHTS);
      expect(selectMock).toHaveBeenCalledWith('rightCode, hasRight');

      const expectedDefaultAllowed =
        role === USER_TYPES.SUPERADMIN ? true : defaultProvisioned === 1;
      expect(screen.getByTestId('is-superadmin')).toHaveTextContent(
        String(role === USER_TYPES.SUPERADMIN)
      );
      expect(screen.getByTestId('has-right-result')).toHaveTextContent(
        String(expectedDefaultAllowed)
      );

      if (expectedDefaultAllowed) {
        expect(screen.getByTestId('gated-secret')).toHaveTextContent(
          `Authorized:${rightCode}`
        );
        expect(
          screen.queryByRole('heading', { name: 'Access Denied' })
        ).not.toBeInTheDocument();
      } else {
        expect(screen.queryByTestId('gated-secret')).not.toBeInTheDocument();
        expect(
          screen.getByRole('heading', { name: 'Access Denied' })
        ).toBeInTheDocument();
      }
      defaultView.unmount();

      // Check B1: Explicit revoked (hasRight = 0) — SUPERADMIN still bypasses
      const revokedView = await renderProbeAndGate(
        role,
        buildRowsWithOverride(rightCode, 0),
        rightCode
      );
      const expectedWhenZero = role === USER_TYPES.SUPERADMIN;
      expect(screen.getByTestId('has-right-result')).toHaveTextContent(
        String(expectedWhenZero)
      );
      if (expectedWhenZero) {
        expect(screen.getByTestId('gated-secret')).toHaveTextContent(
          `Authorized:${rightCode}`
        );
      } else {
        expect(screen.queryByTestId('gated-secret')).not.toBeInTheDocument();
        expect(
          screen.getByRole('heading', { name: 'Access Denied' })
        ).toBeInTheDocument();
      }
      revokedView.unmount();

      // Check B2: Explicit granted (hasRight = 1) — all 3 roles allowed
      const grantedView = await renderProbeAndGate(
        role,
        buildRowsWithOverride(rightCode, 1),
        rightCode
      );
      expect(screen.getByTestId('has-right-result')).toHaveTextContent('true');
      expect(screen.getByTestId('gated-secret')).toHaveTextContent(
        `Authorized:${rightCode}`
      );
      grantedView.unmount();

      // Check C: Real UI & navigation gating when hasRight = 0 and hasRight = 1
      await assertRightUiAndNavGating({
        role,
        rightCode,
        grantedValue: 0,
      });
      await assertRightUiAndNavGating({
        role,
        rightCode,
        grantedValue: 1,
      });
    }
  );
});
