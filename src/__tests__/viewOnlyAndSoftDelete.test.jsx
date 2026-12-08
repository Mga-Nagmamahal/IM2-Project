import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  MODULES,
  RECORD_STATUS,
  RIGHTS,
  ROUTES,
  TABLES,
  USER_TYPES,
  VIEWS,
} from '../constants/cmsContract';

const {
  useAuthMock,
  rlsState,
  customerDeleteSpy,
  fromMock,
} = vi.hoisted(() => {
  const deleteSpy = vi.fn();

  const state = {
    actor: {
      userId: 'user-user-01',
      username: 'user_acct',
      user_type: 'USER',
      record_status: 'ACTIVE',
      rights: {},
    },
    customers: [],
    sales: [],
    salesDetail: [],
    products: [],
    priceHist: [],
  };

  function getActorRight(rightCode) {
    if (state.actor.record_status !== 'ACTIVE') {
      return false;
    }
    if (state.actor.user_type === 'SUPERADMIN') {
      return true;
    }
    return Number(state.actor.rights?.[rightCode]) === 1;
  }

  function applyFilters(rows, filters) {
    return rows.filter((row) =>
      filters.every((filter) => {
        if (filter.type === 'eq') {
          return row[filter.col] === filter.val;
        }
        if (filter.type === 'in') {
          return Array.isArray(filter.vals) && filter.vals.includes(row[filter.col]);
        }
        if (filter.type === 'lte') {
          return String(row[filter.col] ?? '') <= String(filter.val ?? '');
        }
        if (filter.type === 'or') {
          const clauses = String(filter.expr || '')
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean);
          return clauses.some((clause) => {
            const match = /^([^.]+)\.ilike\.%(.*)%$/.exec(clause);
            if (!match) {
              return true;
            }
            const [, col, needle] = match;
            return String(row[col] ?? '')
              .toLowerCase()
              .includes(needle.toLowerCase());
          });
        }
        return true;
      })
    );
  }

  function applySorts(rows, sorts) {
    if (!sorts.length) {
      return [...rows];
    }
    return [...rows].sort((a, b) => {
      for (const { col, ascending } of sorts) {
        const av = a[col] ?? '';
        const bv = b[col] ?? '';
        const cmp = String(av).localeCompare(String(bv));
        if (cmp !== 0) {
          return ascending ? cmp : -cmp;
        }
      }
      return 0;
    });
  }

  function buildProductCurrentPriceRows() {
    return state.products.map((prod) => {
      const history = state.priceHist
        .filter((ph) => ph.prodCode === prod.prodCode)
        .sort((a, b) => String(b.effDate).localeCompare(String(a.effDate)));
      const latest = history[0] || null;
      return {
        prodCode: prod.prodCode,
        description: prod.description,
        unit: prod.unit,
        unitPrice: latest ? latest.unitPrice : null,
        current_unit_price: latest ? latest.unitPrice : null,
        effDate: latest ? latest.effDate : null,
        current_eff_date: latest ? latest.effDate : null,
      };
    });
  }

  function executeQuery(ctx) {
    const { table, op, payload, filters, sorts, rangeArgs, limitVal, mode, wantCount } = ctx;

    if (table === 'UserModule_Rights') {
      if (op !== 'select') {
        return {
          data: null,
          error: { code: '42501', message: 'RLS violation on UserModule_Rights' },
        };
      }
      const userIdFilter = filters.find((f) => f.type === 'eq' && f.col === 'userId');
      const targetId = userIdFilter?.val ?? state.actor.userId;
      if (targetId !== state.actor.userId) {
        return { data: [], error: null };
      }
      const rows = Object.entries(state.actor.rights).map(([rightCode, hasRight]) => ({
        rightCode,
        hasRight,
      }));
      return { data: rows, error: null };
    }

    const viewOnlyTables = new Set([
      'sales',
      'salesDetail',
      'product',
      'priceHist',
      'product_current_price',
    ]);

    if (viewOnlyTables.has(table)) {
      if (op !== 'select') {
        return {
          data: null,
          count: 0,
          error: {
            code: '42501',
            message: `Write operation blocked: SELECT-only RLS policy on view-only table "${table}"`,
          },
        };
      }

      let source = [];
      if (table === 'sales') source = state.sales;
      else if (table === 'salesDetail') source = state.salesDetail;
      else if (table === 'product') source = state.products;
      else if (table === 'priceHist') source = state.priceHist;
      else if (table === 'product_current_price') source = buildProductCurrentPriceRows();

      let resultRows = applySorts(applyFilters(source, filters), sorts);
      const totalCount = resultRows.length;
      if (rangeArgs) {
        resultRows = resultRows.slice(rangeArgs.from, rangeArgs.to + 1);
      }
      if (typeof limitVal === 'number') {
        resultRows = resultRows.slice(0, limitVal);
      }
      if (mode === 'single') {
        return resultRows.length === 1
          ? { data: { ...resultRows[0] }, count: wantCount ? totalCount : undefined, error: null }
          : { data: null, error: { code: 'PGRST116', message: 'Row not found' } };
      }
      if (mode === 'maybeSingle') {
        return {
          data: resultRows[0] ? { ...resultRows[0] } : null,
          count: wantCount ? totalCount : undefined,
          error: null,
        };
      }
      return {
        data: resultRows.map((r) => ({ ...r })),
        count: wantCount ? totalCount : undefined,
        error: null,
      };
    }

    if (table === 'customer') {
      if (op === 'delete') {
        deleteSpy({ table, filters });
        return {
          data: null,
          count: 0,
          error: {
            code: '42501',
            message: 'Hard DELETE is prohibited by RLS policy on table "customer"',
          },
        };
      }

      if (op === 'select') {
        if (!getActorRight('CUST_VIEW')) {
          return { data: [], count: 0, error: null };
        }
        const role = state.actor.user_type;
        let visible = state.customers.filter((c) => {
          if (role === 'USER') {
            return c.record_status === 'ACTIVE';
          }
          if (role === 'ADMIN' || role === 'SUPERADMIN') {
            return true;
          }
          return false;
        });
        visible = applySorts(applyFilters(visible, filters), sorts);
        const totalCount = visible.length;
        if (rangeArgs) {
          visible = visible.slice(rangeArgs.from, rangeArgs.to + 1);
        }
        if (typeof limitVal === 'number') {
          visible = visible.slice(0, limitVal);
        }
        if (mode === 'single') {
          return visible.length === 1
            ? { data: { ...visible[0] }, count: wantCount ? totalCount : undefined, error: null }
            : { data: null, error: { code: 'PGRST116', message: 'Row not found' } };
        }
        if (mode === 'maybeSingle') {
          return {
            data: visible[0] ? { ...visible[0] } : null,
            count: wantCount ? totalCount : undefined,
            error: null,
          };
        }
        return {
          data: visible.map((r) => ({ ...r })),
          count: wantCount ? totalCount : undefined,
          error: null,
        };
      }

      if (op === 'insert') {
        const row = Array.isArray(payload) ? payload[0] : payload;
        if (!getActorRight('CUST_ADD') || row?.record_status !== 'ACTIVE') {
          return {
            data: null,
            error: {
              code: '42501',
              message: 'new row violates row-level security policy for table "customer"',
            },
          };
        }
        const inserted = { ...row };
        state.customers.push(inserted);
        return {
          data: mode === 'single' || mode === 'maybeSingle' ? { ...inserted } : [{ ...inserted }],
          error: null,
        };
      }

      if (op === 'update') {
        const patch = payload || {};
        const targets = applyFilters(state.customers, filters);
        if (targets.length === 0) {
          return {
            data: mode === 'single' ? null : [],
            error: mode === 'single' ? { code: 'PGRST116', message: 'Row not found' } : null,
          };
        }

        const role = state.actor.user_type;
        const isSoftDelete = patch.record_status === 'INACTIVE';
        const isRecover = patch.record_status === 'ACTIVE';

        for (const existing of targets) {
          if (isSoftDelete) {
            if (!getActorRight('CUST_DEL') || existing.record_status !== 'ACTIVE') {
              return {
                data: null,
                error: {
                  code: '42501',
                  message: 'new row violates row-level security policy for table "customer" (CUST_DEL required)',
                },
              };
            }
          } else if (isRecover) {
            const isAdminPlus =
              state.actor.record_status === 'ACTIVE' &&
              (role === 'ADMIN' || role === 'SUPERADMIN');
            if (!isAdminPlus || existing.record_status !== 'INACTIVE') {
              return {
                data: null,
                error: {
                  code: '42501',
                  message: 'new row violates row-level security policy for table "customer" (ADMIN/SUPERADMIN recover required)',
                },
              };
            }
          } else {
            if (!getActorRight('CUST_EDIT') || existing.record_status !== 'ACTIVE') {
              return {
                data: null,
                error: {
                  code: '42501',
                  message: 'new row violates row-level security policy for table "customer" (CUST_EDIT required)',
                },
              };
            }
          }
        }

        const updatedRows = targets.map((existing) => {
          Object.assign(existing, patch);
          return { ...existing };
        });

        if (mode === 'single' || mode === 'maybeSingle') {
          return { data: updatedRows[0] ?? null, error: null };
        }
        return { data: updatedRows, error: null };
      }
    }

    return {
      data: null,
      error: { code: '42501', message: `Unhandled table or operation: ${table}.${op}` },
    };
  }

  function createBuilder(table) {
    const ctx = {
      table,
      op: 'select',
      payload: null,
      filters: [],
      sorts: [],
      rangeArgs: null,
      limitVal: null,
      mode: 'many',
      wantCount: false,
    };

    const builder = {
      select(_cols, options) {
        if (options?.count === 'exact') {
          ctx.wantCount = true;
        }
        return builder;
      },
      insert(payload) {
        ctx.op = 'insert';
        ctx.payload = payload;
        return builder;
      },
      update(payload) {
        ctx.op = 'update';
        ctx.payload = payload;
        return builder;
      },
      delete() {
        ctx.op = 'delete';
        return builder;
      },
      eq(col, val) {
        ctx.filters.push({ type: 'eq', col, val });
        return builder;
      },
      in(col, vals) {
        ctx.filters.push({ type: 'in', col, vals });
        return builder;
      },
      lte(col, val) {
        ctx.filters.push({ type: 'lte', col, val });
        return builder;
      },
      or(expr) {
        ctx.filters.push({ type: 'or', expr });
        return builder;
      },
      order(col, opts = {}) {
        ctx.sorts.push({ col, ascending: opts.ascending !== false });
        return builder;
      },
      range(from, to) {
        ctx.rangeArgs = { from, to };
        return builder;
      },
      limit(n) {
        ctx.limitVal = n;
        return builder;
      },
      single() {
        ctx.mode = 'single';
        return Promise.resolve(executeQuery(ctx));
      },
      maybeSingle() {
        ctx.mode = 'maybeSingle';
        return Promise.resolve(executeQuery(ctx));
      },
      then(resolve, reject) {
        return Promise.resolve(executeQuery(ctx)).then(resolve, reject);
      },
    };

    return builder;
  }

  return {
    useAuthMock: vi.fn(),
    rlsState: state,
    customerDeleteSpy: deleteSpy,
    fromMock: vi.fn((table) => createBuilder(table)),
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

import { supabase } from '../lib/supabaseClient';
import { UserRightsProvider } from '../context/UserRightsContext.jsx';
import App from '../App.jsx';
import SalesPage from '../pages/SalesPage.jsx';
import ProductCataloguePage from '../pages/ProductCataloguePage.jsx';
import CustomerListPage from '../pages/CustomerListPage.jsx';
import DeletedCustomersPage from '../pages/DeletedCustomersPage.jsx';
import {
  addCustomer,
  listCustomers,
  recoverCustomer,
  softDeleteCustomer,
  updateCustomer,
} from '../services/customerService';
import * as salesService from '../services/salesService';
import * as productService from '../services/productService';

const ALL_RIGHT_CODES = Object.values(RIGHTS);
const MUTATION_BUTTON_PATTERN =
  /\b(add|create|new|edit|update|modify|delete|remove|destroy|trash|save)\b/i;

function buildRightsMap(overrides = {}) {
  return ALL_RIGHT_CODES.reduce((acc, code) => {
    acc[code] = overrides[code] === 1 ? 1 : 0;
    return acc;
  }, {});
}

const DEFAULT_USER_RIGHTS = buildRightsMap({
  [RIGHTS.CUST_VIEW]: 1,
  [RIGHTS.SALES_VIEW]: 1,
  [RIGHTS.SD_VIEW]: 1,
  [RIGHTS.PROD_VIEW]: 1,
  [RIGHTS.PRICE_VIEW]: 1,
});

const DEFAULT_ADMIN_RIGHTS = buildRightsMap({
  [RIGHTS.CUST_VIEW]: 1,
  [RIGHTS.CUST_ADD]: 1,
  [RIGHTS.CUST_EDIT]: 1,
  [RIGHTS.CUST_DEL]: 1,
  [RIGHTS.SALES_VIEW]: 1,
  [RIGHTS.SD_VIEW]: 1,
  [RIGHTS.PROD_VIEW]: 1,
  [RIGHTS.PRICE_VIEW]: 1,
  [RIGHTS.ADM_USER]: 1,
});

function setActorRole(role, customRights = null) {
  const lower = role.toLowerCase();
  const userId = `user-${lower}-01`;
  const username = `${lower}_acct`;
  const email = `${lower}@hopeinc.com`;
  const rights =
    customRights ||
    (role === USER_TYPES.USER ? { ...DEFAULT_USER_RIGHTS } : { ...DEFAULT_ADMIN_RIGHTS });

  rlsState.actor = {
    userId,
    username,
    user_type: role,
    record_status: RECORD_STATUS.ACTIVE,
    rights,
  };

  useAuthMock.mockReturnValue({
    session: { user: { id: userId, email } },
    user: { id: userId, email },
    profile: {
      userId,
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

function seedFixtures() {
  rlsState.customers = [
    {
      custno: 'C0001',
      custname: 'Acme Trading',
      address: '123 Rizal Ave, Manila',
      payterm: '30D',
      record_status: RECORD_STATUS.ACTIVE,
      stamp: 'ADD admin_acct 2026-12-01 09:00 AM',
    },
    {
      custno: 'C0002',
      custname: 'Beacon Supply',
      address: '456 Ayala Ave, Makati',
      payterm: 'COD',
      record_status: RECORD_STATUS.ACTIVE,
      stamp: 'ADD admin_acct 2026-12-01 09:05 AM',
    },
    {
      custno: 'C0003',
      custname: 'Legacy Archive Co',
      address: '789 Ortigas Ave, Pasig',
      payterm: '45D',
      record_status: RECORD_STATUS.INACTIVE,
      stamp: 'DELETE admin_acct 2026-12-02 10:15 AM',
    },
  ];

  rlsState.sales = [
    {
      transNo: 'TR000001',
      salesDate: '2026-11-20',
      custNo: 'C0001',
      empNo: 'E0001',
    },
  ];

  rlsState.products = [
    {
      prodCode: 'PC0001',
      description: 'Thermal Paper Roll',
      unit: 'pc',
    },
  ];

  rlsState.priceHist = [
    {
      effDate: '2026-01-10',
      prodCode: 'PC0001',
      unitPrice: 120.0,
    },
    {
      effDate: '2026-11-01',
      prodCode: 'PC0001',
      unitPrice: 150.0,
    },
  ];

  rlsState.salesDetail = [
    {
      transNo: 'TR000001',
      prodCode: 'PC0001',
      quantity: 3,
    },
  ];
}

function assertNoMutationControlsInContainer(container) {
  const interactiveControls = container.querySelectorAll(
    'button, input[type="submit"], input[type="button"], [role="button"]'
  );
  for (const el of interactiveControls) {
    const label = [
      el.textContent || '',
      el.getAttribute('aria-label') || '',
      el.getAttribute('title') || '',
      el.getAttribute('value') || '',
    ]
      .join(' ')
      .trim();
    expect(label).not.toMatch(MUTATION_BUTTON_PATTERN);
  }
}

describe('PR #37 — View-Only Guarantee, Soft-Delete Lifecycle & RLS Bypass Block', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seedFixtures();
    setActorRole(USER_TYPES.USER);
  });

  afterEach(() => {
    cleanup();
  });

  describe('1. View-Only Guarantee across USER, ADMIN, and SUPERADMIN', () => {
    it.each([USER_TYPES.USER, USER_TYPES.ADMIN, USER_TYPES.SUPERADMIN])(
      'SalesPage and SalesDetailModal render ZERO add/edit/delete buttons for %s',
      async (role) => {
        setActorRole(role);

        const view = render(
          <UserRightsProvider>
            <MemoryRouter>
              <SalesPage />
            </MemoryRouter>
          </UserRightsProvider>
        );

        expect(await screen.findByText('TR000001')).toBeInTheDocument();
        expect(screen.getByText('View-Only')).toBeInTheDocument();
        assertNoMutationControlsInContainer(view.container);

        fireEvent.click(
          screen.getByRole('button', { name: 'View Details for TR000001' })
        );

        const dialog = await screen.findByRole('dialog');
        expect(
          await within(dialog).findByText('Thermal Paper Roll')
        ).toBeInTheDocument();
        assertNoMutationControlsInContainer(view.container);
        assertNoMutationControlsInContainer(dialog);

        view.unmount();
      }
    );

    it.each([USER_TYPES.USER, USER_TYPES.ADMIN, USER_TYPES.SUPERADMIN])(
      'ProductCataloguePage and PriceHistoryModal render ZERO add/edit/delete buttons for %s',
      async (role) => {
        setActorRole(role);

        const view = render(
          <UserRightsProvider>
            <MemoryRouter>
              <ProductCataloguePage />
            </MemoryRouter>
          </UserRightsProvider>
        );

        expect(await screen.findByText('PC0001')).toBeInTheDocument();
        expect(screen.getByText('View-Only')).toBeInTheDocument();
        assertNoMutationControlsInContainer(view.container);

        fireEvent.click(
          screen.getByRole('button', { name: 'Price History for PC0001' })
        );

        const dialog = await screen.findByRole('dialog');
        expect(
          await within(dialog).findByText('2026-11-01')
        ).toBeInTheDocument();
        assertNoMutationControlsInContainer(view.container);
        assertNoMutationControlsInContainer(dialog);

        view.unmount();
      }
    );

    it('salesService and productService expose strictly read-only functions', () => {
      const forbiddenExportPattern =
        /^(add|create|insert|update|edit|delete|remove|softDelete|recover|restore)/i;

      for (const exportName of Object.keys(salesService)) {
        expect(exportName).not.toMatch(forbiddenExportPattern);
      }
      for (const exportName of Object.keys(productService)) {
        expect(exportName).not.toMatch(forbiddenExportPattern);
      }
    });
  });

  describe('2. Soft-Delete Visibility & Recovery Lifecycle', () => {
    it('softDeleteCustomer sets record_status = INACTIVE with formatted stamp, hides row from USER, shows in DeletedCustomersPage for ADMIN/SUPERADMIN, and restores via recoverCustomer', async () => {
      // Step A: ADMIN soft-deletes active customer C0001
      setActorRole(USER_TYPES.ADMIN);
      const deleteResult = await softDeleteCustomer('C0001', 'admin_acct');

      expect(deleteResult.error).toBeNull();
      expect(deleteResult.data.record_status).toBe(RECORD_STATUS.INACTIVE);
      expect(deleteResult.data.stamp).toMatch(
        /^DELETE admin_acct \d{4}-\d{2}-\d{2} \d{2}:\d{2} (AM|PM)$/
      );
      expect(deleteResult.data.stamp.length).toBeLessThanOrEqual(60);
      expect(customerDeleteSpy).not.toHaveBeenCalled();

      // Step B: USER in CustomerListPage cannot see INACTIVE C0001 or C0003 (and sees no Audit Stamp)
      setActorRole(USER_TYPES.USER);
      const userListView = render(
        <UserRightsProvider>
          <MemoryRouter>
            <CustomerListPage />
          </MemoryRouter>
        </UserRightsProvider>
      );

      expect(await screen.findByText('Beacon Supply')).toBeInTheDocument();
      expect(screen.queryByText('Acme Trading')).not.toBeInTheDocument();
      expect(screen.queryByText('Legacy Archive Co')).not.toBeInTheDocument();
      expect(screen.queryByText('Audit Stamp')).not.toBeInTheDocument();
      userListView.unmount();

      // Even if USER requests status='ALL', RLS restricts SELECT to ACTIVE only
      const userAllResult = await listCustomers({ status: 'ALL' });
      expect(userAllResult.error).toBeNull();
      expect(
        userAllResult.data.every(
          (row) => row.record_status === RECORD_STATUS.ACTIVE
        )
      ).toBe(true);
      expect(userAllResult.data.map((row) => row.custno)).toEqual(['C0002']);

      // USER navigating directly to /deleted-customers is redirected back to /customers
      const guardedRouteView = render(
        <UserRightsProvider>
          <MemoryRouter initialEntries={[ROUTES.DELETED_CUSTOMERS]}>
            <App />
          </MemoryRouter>
        </UserRightsProvider>
      );
      expect(await screen.findByText('Beacon Supply')).toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: 'Deleted Customers' })
      ).not.toBeInTheDocument();
      guardedRouteView.unmount();

      // Step C: ADMIN opens DeletedCustomersPage, sees INACTIVE rows + stamp, and recovers C0001
      setActorRole(USER_TYPES.ADMIN);
      const adminDeletedView = render(
        <UserRightsProvider>
          <MemoryRouter>
            <DeletedCustomersPage />
          </MemoryRouter>
        </UserRightsProvider>
      );

      expect(await screen.findByText('Acme Trading')).toBeInTheDocument();
      expect(screen.getByText('Legacy Archive Co')).toBeInTheDocument();
      expect(screen.getByText(deleteResult.data.stamp)).toBeInTheDocument();

      fireEvent.click(screen.getByTitle('Recover Acme Trading (C0001)'));

      await waitFor(() => {
        expect(screen.queryByText('Acme Trading')).not.toBeInTheDocument();
      });
      expect(screen.getByRole('status')).toHaveTextContent(
        /Customer Acme Trading \(C0001\) has been recovered and restored to ACTIVE status\./i
      );

      const recoveredInDb = rlsState.customers.find(
        (row) => row.custno === 'C0001'
      );
      expect(recoveredInDb.record_status).toBe(RECORD_STATUS.ACTIVE);
      expect(recoveredInDb.stamp).toMatch(
        /^RECOVER admin_acct \d{4}-\d{2}-\d{2} \d{2}:\d{2} (AM|PM)$/
      );
      adminDeletedView.unmount();

      // Step D: USER now sees recovered C0001 back in CustomerListPage
      setActorRole(USER_TYPES.USER);
      const userAfterRecoverView = render(
        <UserRightsProvider>
          <MemoryRouter>
            <CustomerListPage />
          </MemoryRouter>
        </UserRightsProvider>
      );
      expect(await screen.findByText('Acme Trading')).toBeInTheDocument();
      expect(screen.getByText('Beacon Supply')).toBeInTheDocument();
      userAfterRecoverView.unmount();

      // Step E: SUPERADMIN sees remaining INACTIVE C0003 in DeletedCustomersPage and recovers via service/UI
      setActorRole(USER_TYPES.SUPERADMIN);
      const superDeletedView = render(
        <UserRightsProvider>
          <MemoryRouter>
            <DeletedCustomersPage />
          </MemoryRouter>
        </UserRightsProvider>
      );
      expect(await screen.findByText('Legacy Archive Co')).toBeInTheDocument();
      superDeletedView.unmount();

      const superRecoverResult = await recoverCustomer(
        'C0003',
        'superadmin_acct'
      );
      expect(superRecoverResult.error).toBeNull();
      expect(superRecoverResult.data.record_status).toBe(RECORD_STATUS.ACTIVE);
      expect(superRecoverResult.data.stamp).toMatch(
        /^RECOVER superadmin_acct \d{4}-\d{2}-\d{2} \d{2}:\d{2} (AM|PM)$/
      );
    });
  });

  describe('3. RLS Bypass Block & Zero Hard DELETE Enforcement', () => {
    it.each([
      {
        label: 'USER with default view-only rights',
        role: USER_TYPES.USER,
        rights: DEFAULT_USER_RIGHTS,
      },
      {
        label: 'ADMIN with CUST_ADD/CUST_EDIT/CUST_DEL revoked (0)',
        role: USER_TYPES.ADMIN,
        rights: buildRightsMap({
          [RIGHTS.CUST_VIEW]: 1,
          [RIGHTS.CUST_ADD]: 0,
          [RIGHTS.CUST_EDIT]: 0,
          [RIGHTS.CUST_DEL]: 0,
          [RIGHTS.ADM_USER]: 1,
        }),
      },
    ])('rejects unauthorized INSERT, EDIT, and soft DELETE when rights are 0 ($label)', async ({ role, rights }) => {
      setActorRole(role, rights);

      const addAttempt = await addCustomer(
        {
          custno: 'C9999',
          custname: 'Bypass Corp',
          address: '999 Bypass St',
          payterm: 'COD',
        },
        `${role.toLowerCase()}_acct`
      );
      expect(addAttempt.error).not.toBeNull();
      expect(addAttempt.error.code).toBe('42501');
      expect(
        rlsState.customers.find((c) => c.custno === 'C9999')
      ).toBeUndefined();

      const editAttempt = await updateCustomer(
        'C0001',
        { custname: 'Tampered Name' },
        `${role.toLowerCase()}_acct`
      );
      expect(editAttempt.error).not.toBeNull();
      expect(editAttempt.error.code).toBe('42501');
      expect(
        rlsState.customers.find((c) => c.custno === 'C0001').custname
      ).toBe('Acme Trading');

      const delAttempt = await softDeleteCustomer(
        'C0001',
        `${role.toLowerCase()}_acct`
      );
      expect(delAttempt.error).not.toBeNull();
      expect(delAttempt.error.code).toBe('42501');
      expect(
        rlsState.customers.find((c) => c.custno === 'C0001').record_status
      ).toBe(RECORD_STATUS.ACTIVE);
    });

    it('rejects recoverCustomer attempt by USER on an INACTIVE customer', async () => {
      setActorRole(USER_TYPES.USER);

      const recoverAttempt = await recoverCustomer('C0003', 'user_acct');
      expect(recoverAttempt.error).not.toBeNull();
      expect(recoverAttempt.error.code).toBe('42501');
      expect(
        rlsState.customers.find((c) => c.custno === 'C0003').record_status
      ).toBe(RECORD_STATUS.INACTIVE);
    });

    it.each([USER_TYPES.USER, USER_TYPES.ADMIN, USER_TYPES.SUPERADMIN])(
      'blocks direct hard DELETE bypass on customer and writes on view-only tables for %s',
      async (role) => {
        setActorRole(role);

        const hardDeleteRes = await supabase
          .from(TABLES.CUSTOMER)
          .delete()
          .eq('custno', 'C0001');
        expect(hardDeleteRes.error).not.toBeNull();
        expect(hardDeleteRes.error.code).toBe('42501');
        expect(
          rlsState.customers.find((c) => c.custno === 'C0001')
        ).toBeDefined();

        const viewOnlyTargets = [
          {
            table: TABLES.SALES,
            row: { transNo: 'TR999999', salesDate: '2026-12-01', custNo: 'C0001', empNo: 'E9' },
            keyCol: 'transNo',
            keyVal: 'TR000001',
          },
          {
            table: TABLES.SALES_DETAIL,
            row: { transNo: 'TR000001', prodCode: 'PC9999', quantity: 1 },
            keyCol: 'transNo',
            keyVal: 'TR000001',
          },
          {
            table: TABLES.PRODUCT,
            row: { prodCode: 'PC9999', description: 'Unauthorized', unit: 'pc' },
            keyCol: 'prodCode',
            keyVal: 'PC0001',
          },
          {
            table: TABLES.PRICE_HIST,
            row: { effDate: '2026-12-01', prodCode: 'PC0001', unitPrice: 999.99 },
            keyCol: 'prodCode',
            keyVal: 'PC0001',
          },
        ];

        for (const target of viewOnlyTargets) {
          const ins = await supabase.from(target.table).insert(target.row);
          expect(ins.error).not.toBeNull();
          expect(ins.error.code).toBe('42501');

          const upd = await supabase
            .from(target.table)
            .update({ tampered: true })
            .eq(target.keyCol, target.keyVal);
          expect(upd.error).not.toBeNull();
          expect(upd.error.code).toBe('42501');

          const del = await supabase
            .from(target.table)
            .delete()
            .eq(target.keyCol, target.keyVal);
          expect(del.error).not.toBeNull();
          expect(del.error.code).toBe('42501');
        }
      }
    );

    it('SQL RLS migrations 005 and 006 contain zero DELETE FROM / TRUNCATE and enforce SECURITY DEFINER + SELECT-only invariants', () => {
      const migrationsDir = path.resolve(process.cwd(), 'db/migrations');
      const rlsCustomerSql = fs.readFileSync(
        path.join(migrationsDir, '005_rls_customer.sql'),
        'utf8'
      );
      const rlsViewOnlySql = fs.readFileSync(
        path.join(migrationsDir, '006_rls_view_only.sql'),
        'utf8'
      );

      for (const sql of [rlsCustomerSql, rlsViewOnlySql]) {
        expect(sql).not.toMatch(/\bDELETE\s+FROM\b/i);
        expect(sql).not.toMatch(/\bTRUNCATE\b/i);
      }

      // 005_rls_customer.sql checks
      expect(rlsCustomerSql).toMatch(/FUNCTION\s+public\.get_my_user_type\s*\(/i);
      expect(rlsCustomerSql).toMatch(/FUNCTION\s+public\.has_right\s*\(/i);
      expect(rlsCustomerSql).toMatch(/SECURITY\s+DEFINER/i);
      expect(rlsCustomerSql).toMatch(/SET\s+search_path\s*=\s*''/i);
      expect(rlsCustomerSql).not.toMatch(/\bFOR\s+DELETE\b/i);

      // 006_rls_view_only.sql checks
      expect(rlsViewOnlySql).toMatch(/\bFOR\s+SELECT\b/i);
      expect(rlsViewOnlySql).not.toMatch(/\bFOR\s+INSERT\b/i);
      expect(rlsViewOnlySql).not.toMatch(/\bFOR\s+UPDATE\b/i);
      expect(rlsViewOnlySql).not.toMatch(/\bFOR\s+DELETE\b/i);

      // Verify cmsContract module constants align with seeded modules
      expect(Object.values(MODULES)).toEqual([
        'Cust_Mod',
        'Sales_Mod',
        'Prod_Mod',
        'Adm_Mod',
      ]);
      expect(Object.values(VIEWS)).toContain('product_current_price');
    });
  });
});
