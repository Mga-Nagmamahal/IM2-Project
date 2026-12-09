import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import {
  MODULES,
  RECORD_STATUS,
  RIGHTS,
  ROUTES,
  TABLES,
  USER_TYPES,
  VIEWS,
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

const INITIAL_USERS = [
  SUPERADMIN_USER,
  ADMIN_USER,
  STANDARD_USER,
  INACTIVE_USER,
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
      hasRight: USER_VIEW_ONLY_RIGHTS.has(rightCode) ? 1 : 0,
    });
  }
  return rows;
}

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
    custname: 'Beta Hardware',
    address: '200 Side St',
    payterm: 'COD',
    is_deleted: false,
    stamp: 'ADD admin_e2e 2026-12-01 10:00 AM',
  },
  {
    custno: 'C0003',
    custname: 'Archived Supply',
    address: '300 Old Ave',
    payterm: '45D',
    is_deleted: true,
    stamp: 'DELETE admin_e2e 2026-12-02 11:00 AM',
  },
];

const INITIAL_SALES = [
  {
    transno: 'T0000101',
    salesdate: '2026-11-20',
    custno: 'C0001',
    empno: '00005',
    stamp: 'ADD system 2026-12-01 09:00 AM',
  },
  {
    transno: 'T0000102',
    salesdate: '2026-11-18',
    custno: 'C0002',
    empno: '00015',
    stamp: 'ADD system 2026-12-01 09:00 AM',
  },
];

const INITIAL_SALES_DETAIL = [
  {
    transno: 'T0000101',
    prodcode: 'PC0001',
    quantity: 10,
  },
  {
    transno: 'T0000102',
    prodcode: 'PC0002',
    quantity: 5,
  },
];

const INITIAL_PRODUCTS = [
  {
    prodcode: 'PC0001',
    description: 'Steel Pipe 1in',
    unit: 'mtr',
    stamp: 'ADD system 2026-12-01 09:00 AM',
  },
  {
    prodcode: 'PC0002',
    description: 'Copper Elbow',
    unit: 'ea',
    stamp: 'ADD system 2026-12-01 09:00 AM',
  },
];

const INITIAL_PRICE_HIST = [
  {
    effdate: '2026-11-01',
    prodcode: 'PC0001',
    unitprice: 250.75,
    is_deleted: false,
    stamp: 'ADD system 2026-12-01 09:00 AM',
  },
  {
    effdate: '2026-10-01',
    prodcode: 'PC0001',
    unitprice: 220,
    is_deleted: false,
    stamp: 'ADD system 2026-12-01 09:00 AM',
  },
  {
    effdate: '2026-11-01',
    prodcode: 'PC0002',
    unitprice: 85,
    is_deleted: false,
    stamp: 'ADD system 2026-12-01 09:00 AM',
  },
];

const INITIAL_CUSTOMER_SALES_SUMMARY = [
  {
    custno: 'C0001',
    custname: 'Alpha Corp',
    is_deleted: false,
    stamp: 'ADD admin_e2e 2026-12-01 09:00 AM',
    total_transactions: 8,
    total_spend: 25000.5,
    last_sale_date: '2026-11-25',
  },
  {
    custno: 'C0002',
    custname: 'Beta Hardware',
    is_deleted: false,
    stamp: 'ADD admin_e2e 2026-12-01 10:00 AM',
    total_transactions: 6,
    total_spend: 18500,
    last_sale_date: '2026-11-22',
  },
  {
    custno: 'C0004',
    custname: 'Delta Builders',
    is_deleted: false,
    stamp: 'ADD admin_e2e 2026-12-01 10:00 AM',
    total_transactions: 5,
    total_spend: 15000,
    last_sale_date: '2026-11-20',
  },
  {
    custno: 'C0005',
    custname: 'Epsilon Supply',
    is_deleted: false,
    stamp: 'ADD admin_e2e 2026-12-01 10:00 AM',
    total_transactions: 4,
    total_spend: 12000,
    last_sale_date: '2026-11-18',
  },
  {
    custno: 'C0006',
    custname: 'Foxtrot Steel',
    is_deleted: false,
    stamp: 'ADD admin_e2e 2026-12-01 10:00 AM',
    total_transactions: 4,
    total_spend: 10000,
    last_sale_date: '2026-11-15',
  },
  {
    custno: 'C0007',
    custname: 'Gamma Trading',
    is_deleted: false,
    stamp: 'ADD admin_e2e 2026-12-01 10:00 AM',
    total_transactions: 3,
    total_spend: 9000,
    last_sale_date: '2026-11-14',
  },
  {
    custno: 'C0008',
    custname: 'Helios Industrial',
    is_deleted: false,
    stamp: 'ADD admin_e2e 2026-12-01 10:00 AM',
    total_transactions: 3,
    total_spend: 7500,
    last_sale_date: '2026-11-12',
  },
  {
    custno: 'C0009',
    custname: 'Iota Hardware',
    is_deleted: false,
    stamp: 'ADD admin_e2e 2026-12-01 10:00 AM',
    total_transactions: 2,
    total_spend: 6000,
    last_sale_date: '2026-11-10',
  },
  {
    custno: 'C0010',
    custname: 'Juno Plumbing',
    is_deleted: false,
    stamp: 'ADD admin_e2e 2026-12-01 10:00 AM',
    total_transactions: 2,
    total_spend: 4500,
    last_sale_date: '2026-11-08',
  },
  {
    custno: 'C0011',
    custname: 'Kappa Electric',
    is_deleted: false,
    stamp: 'ADD admin_e2e 2026-12-01 10:00 AM',
    total_transactions: 1,
    total_spend: 2500,
    last_sale_date: '2026-11-05',
  },
  {
    custno: 'C0012',
    custname: 'Lambda Surplus',
    is_deleted: false,
    stamp: 'ADD admin_e2e 2026-12-01 10:00 AM',
    total_transactions: 1,
    total_spend: 1000,
    last_sale_date: '2026-11-01',
  },
  {
    custno: 'C0013',
    custname: 'Zero Spend Co',
    is_deleted: false,
    stamp: 'ADD admin_e2e 2026-12-01 10:00 AM',
    total_transactions: 0,
    total_spend: 0,
    last_sale_date: null,
  },
];

const INITIAL_PRODUCT_REVENUE = [
  {
    prodcode: 'PC0001',
    description: 'Steel Pipe 1in',
    unit: 'mtr',
    current_unit_price: 250.75,
    total_quantity_sold: 40,
    total_revenue: 10030,
  },
  {
    prodcode: 'PC0002',
    description: 'Copper Elbow',
    unit: 'ea',
    current_unit_price: 85,
    total_quantity_sold: 15,
    total_revenue: 1275,
  },
  {
    prodcode: 'PC0003',
    description: 'PVC Conduit 2in',
    unit: 'pc',
    current_unit_price: 120,
    total_quantity_sold: 10,
    total_revenue: 1200,
  },
  {
    prodcode: 'PC0004',
    description: 'Brass Valve',
    unit: 'pc',
    current_unit_price: null,
    total_quantity_sold: 0,
    total_revenue: 0,
  },
];

const MUTATION_BUTTON_NAME_PATTERN =
  /\b(add|edit|delete|create|remove|update|restore|save)\b/i;

function assertNoMutationButtons(container) {
  const controls = container.querySelectorAll(
    'button, input[type="submit"], input[type="button"], [role="button"]'
  );
  for (const el of controls) {
    const label = [
      el.textContent || '',
      el.getAttribute('aria-label') || '',
      el.getAttribute('title') || '',
      el.getAttribute('value') || '',
    ]
      .join(' ')
      .trim();
    expect(label).not.toMatch(MUTATION_BUTTON_NAME_PATTERN);
  }
}

const {
  dbState,
  authListeners,
  onAuthStateChangeMock,
  getSessionMock,
  signInWithPasswordMock,
  signOutMock,
  fromMock,
  resetDb,
} = vi.hoisted(() => {
  const listeners = new Set();
  const state = {
    tables: {},
    currentSession: null,
  };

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

  function compareValues(left, right) {
    if (left === right) {
      return 0;
    }
    if (left === null || left === undefined) {
      return -1;
    }
    if (right === null || right === undefined) {
      return 1;
    }
    if (typeof left === 'number' && typeof right === 'number') {
      return left - right;
    }
    return String(left).localeCompare(String(right));
  }

  function createQueryBuilder(tableOrView) {
    const predicates = [];
    const orders = [];
    let orClause = '';
    let rangeBounds = null;
    let limitCount = null;
    let operation = 'select';
    let insertPayload = null;
    let updatePatch = null;

    const resolveSourceRows = () => {
      if (tableOrView === VIEWS.CUSTOMER_ACTIVE) {
        return (state.tables[TABLES.CUSTOMER] || []).filter(
          (row) => !row.is_deleted
        );
      }
      if (tableOrView === VIEWS.SALES_ACTIVE) {
        return (state.tables[TABLES.SALES] || []).filter(
          (row) => !row.is_deleted
        );
      }
      if (tableOrView === VIEWS.SALES_DETAIL_ACTIVE) {
        return (state.tables[TABLES.SALES_DETAIL] || []).filter(
          (row) => !row.is_deleted
        );
      }
      if (tableOrView === VIEWS.PRODUCT_ACTIVE) {
        return (state.tables[TABLES.PRODUCT] || []).filter(
          (row) => !row.is_deleted
        );
      }
      if (tableOrView === VIEWS.PRICE_HIST_ACTIVE) {
        return (state.tables[TABLES.PRICE_HIST] || []).filter(
          (row) => !row.is_deleted
        );
      }
      if (tableOrView === VIEWS.PRODUCT_CURRENT_PRICE) {
        const products = (state.tables[TABLES.PRODUCT] || []).filter(
          (row) => !row.is_deleted
        );
        const prices = (state.tables[TABLES.PRICE_HIST] || []).filter(
          (row) => !row.is_deleted
        );
        return products.map((prod) => {
          const hist = prices
            .filter((ph) => ph.prodcode === prod.prodcode)
            .sort((a, b) => String(b.effdate).localeCompare(String(a.effdate)));
          const latest = hist[0] || null;
          return {
            prodcode: prod.prodcode,
            description: prod.description,
            unit: prod.unit,
            stamp: prod.stamp,
            unitprice: latest ? latest.unitprice : null,
            current_unit_price: latest ? latest.unitprice : null,
            effdate: latest ? latest.effdate : null,
            current_eff_date: latest ? latest.effdate : null,
          };
        });
      }
      return state.tables[tableOrView] || [];
    };

    const execute = () => {
      const sourceRows = resolveSourceRows();

      if (operation === 'insert') {
        const rowsToInsert = Array.isArray(insertPayload)
          ? insertPayload
          : [insertPayload];
        const inserted = rowsToInsert.map((row) => ({
          ...row,
          stamp: row.stamp ?? 'ADD test_actor 2026-12-09 05:00 PM',
        }));
        for (const row of inserted) {
          sourceRows.push(row);
        }
        return {
          data: inserted.map((row) => ({ ...row })),
          count: inserted.length,
          error: null,
        };
      }

      let matched = sourceRows.filter((row) =>
        predicates.every((fn) => fn(row))
      );
      matched = applyOrFilter(matched, orClause);

      if (operation === 'update') {
        const updated = matched.map((row) => {
          Object.assign(row, updatePatch);
          if (tableOrView === TABLES.PRICE_HIST) {
            row.stamp = 'EDIT test_actor 2026-12-09 05:05 PM';
          }
          return { ...row };
        });
        return {
          data: updated,
          count: updated.length,
          error: null,
        };
      }

      if (operation === 'delete') {
        return {
          data: [],
          count: 0,
          error: new Error('DELETE not permitted.'),
        };
      }

      const cloned = matched.map((row) => ({ ...row }));
      if (orders.length > 0) {
        cloned.sort((a, b) => {
          for (const { column, ascending } of orders) {
            const cmp = compareValues(a[column], b[column]);
            if (cmp !== 0) {
              return ascending ? cmp : -cmp;
            }
          }
          return 0;
        });
      }

      const totalCount = cloned.length;
      let sliced = rangeBounds
        ? cloned.slice(rangeBounds.from, rangeBounds.to + 1)
        : cloned;
      if (typeof limitCount === 'number') {
        sliced = sliced.slice(0, limitCount);
      }

      return {
        data: sliced,
        count: totalCount,
        error: null,
      };
    };

    const builder = {
      select: vi.fn(() => builder),
      eq: vi.fn((column, value) => {
        predicates.push((row) => row[column] === value);
        return builder;
      }),
      gt: vi.fn((column, value) => {
        predicates.push((row) => Number(row[column]) > Number(value));
        return builder;
      }),
      lte: vi.fn((column, value) => {
        predicates.push((row) => String(row[column] ?? '') <= String(value));
        return builder;
      }),
      in: vi.fn((column, values) => {
        const allowed = new Set(Array.isArray(values) ? values : []);
        predicates.push((row) => allowed.has(row[column]));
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
      limit: vi.fn((count) => {
        limitCount = count;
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

  const signInWithPassword = vi.fn(async () => ({
    data: { session: state.currentSession, user: state.currentSession?.user ?? null },
    error: null,
  }));

  const signOut = vi.fn(async () => {
    state.currentSession = null;
    return { error: null };
  });

  return {
    dbState: state,
    authListeners: listeners,
    onAuthStateChangeMock: onAuthStateChange,
    getSessionMock: getSession,
    signInWithPasswordMock: signInWithPassword,
    signOutMock: signOut,
    fromMock: vi.fn((tableOrView) => createQueryBuilder(tableOrView)),
    resetDb: (seededTables) => {
      state.tables = Object.fromEntries(
        Object.entries(seededTables).map(([key, rows]) => [
          key,
          rows.map((row) => ({ ...row })),
        ])
      );
      state.currentSession = null;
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
  },
}));

import App from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { UserRightsProvider } from '../context/UserRightsContext.jsx';
import { SUPERADMIN_MODIFICATION_ERROR } from '../services/adminService';

function createSessionFor(userRecord) {
  return {
    access_token: `tok-${userRecord.userId}`,
    user: {
      id: userRecord.userId,
      email: userRecord.email,
    },
  };
}

function LocationObserver() {
  const location = useLocation();
  return (
    <span data-testid="current-location" className="sr-only">
      {`${location.pathname}${location.search}`}
    </span>
  );
}

function renderFullApp(initialEntry = ROUTES.CUSTOMERS) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <UserRightsProvider>
          <LocationObserver />
          <App />
        </UserRightsProvider>
      </AuthProvider>
    </MemoryRouter>
  );
}

function seedAllTables() {
  resetDb({
    [TABLES.USER]: INITIAL_USERS,
    [TABLES.USER_MODULE_RIGHTS]: createInitialRightsRows(),
    [TABLES.CUSTOMER]: INITIAL_CUSTOMERS,
    [TABLES.SALES]: INITIAL_SALES,
    [TABLES.SALES_DETAIL]: INITIAL_SALES_DETAIL,
    [TABLES.PRODUCT]: INITIAL_PRODUCTS,
    [TABLES.PRICE_HIST]: INITIAL_PRICE_HIST,
    [TABLES.AUDIT_LOG]: [],
    [VIEWS.CUSTOMER_SALES_SUMMARY]: INITIAL_CUSTOMER_SALES_SUMMARY,
    [VIEWS.PRODUCT_REVENUE]: INITIAL_PRODUCT_REVENUE,
  });
}

describe('PR #50 — Sprint 3 Full E2E Acceptance Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seedAllTables();
  });

  afterEach(() => {
    cleanup();
    authListeners.clear();
  });

  describe('Group A — All 3 Reports Full Acceptance & View-Only Parity', () => {
    it('CustomerSalesReportPage loads aggregated KPIs, filters cleanly, sorts columns, links to customer detail, and exposes zero mutation controls', async () => {
      const user = userEvent.setup();
      dbState.currentSession = createSessionFor(STANDARD_USER);

      const { container } = renderFullApp(ROUTES.REPORTS_CUSTOMER_SALES);

      expect(
        await screen.findByRole('heading', { name: /^Customer Sales Report$/i })
      ).toBeInTheDocument();
      expect(await screen.findByText('Alpha Corp')).toBeInTheDocument();

      // Sum across all 12 seeded customer_sales_summary rows:
      // Total Customers = 12, Total Transactions = 39, Grand Total Spend = PHP 111,000.50
      const totalCustomersCard = screen.getByText('Total Customers').closest('div');
      expect(within(totalCustomersCard).getByText('12')).toBeInTheDocument();
      expect(screen.getByText('39')).toBeInTheDocument();
      expect(screen.getByText('PHP 111,000.50')).toBeInTheDocument();

      const alphaLink = screen.getByRole('link', { name: 'C0001' });
      expect(alphaLink).toHaveAttribute('href', `${ROUTES.CUSTOMERS}/C0001`);

      // Filter by customer name and confirm KPI totals recalculate
      const searchInput = screen.getByLabelText('Search customer sales');
      await user.type(searchInput, 'Beta Hardware');
      expect(screen.getByText('Beta Hardware')).toBeInTheDocument();
      expect(screen.queryByText('Alpha Corp')).not.toBeInTheDocument();
      expect(screen.getAllByText('PHP 18,500.00').length).toBeGreaterThanOrEqual(
        2
      );

      // Empty search state + Clear search reset
      await user.clear(searchInput);
      await user.type(searchInput, 'NON_EXISTENT_CUSTOMER');
      expect(screen.getByText('No customer sales found')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Clear search' }));
      expect(screen.getByText('Alpha Corp')).toBeInTheDocument();

      // Sort by Customer No ascending -> descending and verify aria-sort
      const sortCustNoBtn = screen.getByRole('button', {
        name: 'Sort by Customer No',
      });
      await user.click(sortCustNoBtn);
      expect(sortCustNoBtn.closest('th')).toHaveAttribute(
        'aria-sort',
        'ascending'
      );
      let rows = screen.getAllByRole('row').slice(1);
      expect(rows[0]).toHaveTextContent('C0001');
      expect(rows[rows.length - 1]).toHaveTextContent('C0013');

      await user.click(sortCustNoBtn);
      expect(sortCustNoBtn.closest('th')).toHaveAttribute(
        'aria-sort',
        'descending'
      );
      rows = screen.getAllByRole('row').slice(1);
      expect(rows[0]).toHaveTextContent('C0013');
      expect(rows[rows.length - 1]).toHaveTextContent('C0001');

      // Sort by Total Spend (defaults to descending on switch)
      const sortSpendBtn = screen.getByRole('button', {
        name: 'Sort by Total Spend',
      });
      await user.click(sortSpendBtn);
      expect(sortSpendBtn.closest('th')).toHaveAttribute(
        'aria-sort',
        'descending'
      );
      rows = screen.getAllByRole('row').slice(1);
      expect(rows[0]).toHaveTextContent('C0001');

      assertNoMutationButtons(container);
    });

    it('TopCustomersReportPage caps at top 10 positive-spend customers, excludes zero-spend rows, displays rank bars, and exposes zero mutation controls', async () => {
      dbState.currentSession = createSessionFor(STANDARD_USER);

      const { container } = renderFullApp(ROUTES.REPORTS_TOP_CUSTOMERS);

      expect(
        await screen.findByRole('heading', { name: /^Top Customers Report$/i })
      ).toBeInTheDocument();
      expect(await screen.findByRole('link', { name: 'C0001' })).toBeInTheDocument();

      const rows = screen.getAllByRole('row').slice(1);
      expect(rows).toHaveLength(10);
      expect(rows[0]).toHaveTextContent('#1');
      expect(rows[0]).toHaveTextContent('C0001');
      expect(rows[0]).toHaveTextContent('PHP 25,000.50');
      expect(rows[9]).toHaveTextContent('#10');
      expect(rows[9]).toHaveTextContent('C0011');
      expect(rows[9]).toHaveTextContent('PHP 2,500.00');

      // 11th positive customer (C0012) and zero-spend customer (C0013) are excluded
      expect(screen.queryByText('Lambda Surplus')).not.toBeInTheDocument();
      expect(screen.queryByText('Zero Spend Co')).not.toBeInTheDocument();

      // KPIs: Ranked Customers = 10, Top Spend = PHP 25,000.50, Combined Top 10 = PHP 110,000.50
      const rankedCustomersCard = screen
        .getByText('Ranked Customers')
        .closest('div');
      expect(within(rankedCustomersCard).getByText('10')).toBeInTheDocument();
      expect(screen.getByText('PHP 110,000.50')).toBeInTheDocument();

      const progressBars = screen.getAllByRole('progressbar');
      expect(progressBars).toHaveLength(10);
      expect(progressBars[0]).toHaveAttribute('aria-valuenow', '100');
      expect(progressBars[9]).toHaveAttribute('aria-valuenow', '10');

      expect(screen.getByRole('link', { name: 'C0001' })).toHaveAttribute(
        'href',
        `${ROUTES.CUSTOMERS}/C0001`
      );

      assertNoMutationButtons(container);
    });

    it('ProductRevenueReportPage loads aggregated revenue KPIs, filters & sorts cleanly, handles null prices, and exposes zero mutation controls', async () => {
      const user = userEvent.setup();
      dbState.currentSession = createSessionFor(STANDARD_USER);

      const { container } = renderFullApp(ROUTES.REPORTS_PRODUCT_REVENUE);

      expect(
        await screen.findByRole('heading', {
          name: /^Product Revenue Report$/i,
        })
      ).toBeInTheDocument();
      expect(await screen.findByText('Steel Pipe 1in')).toBeInTheDocument();

      // Total Products = 4, Total Units Sold = 65, Grand Total Revenue = PHP 12,505.00
      const totalProductsCard = screen.getByText('Total Products').closest('div');
      expect(within(totalProductsCard).getByText('4')).toBeInTheDocument();
      expect(screen.getByText('65')).toBeInTheDocument();
      expect(screen.getByText('PHP 12,505.00')).toBeInTheDocument();

      // Null unit price renders em-dash and zero revenue renders PHP 0.00
      expect(screen.getByText('Brass Valve')).toBeInTheDocument();
      expect(screen.getByText('—')).toBeInTheDocument();
      expect(screen.getAllByText('PHP 0.00').length).toBeGreaterThanOrEqual(1);

      const searchInput = screen.getByLabelText('Search product revenue');
      await user.type(searchInput, 'PC0003');
      expect(screen.getByText('PVC Conduit 2in')).toBeInTheDocument();
      expect(screen.queryByText('Steel Pipe 1in')).not.toBeInTheDocument();

      await user.clear(searchInput);
      await user.type(searchInput, 'NO_SUCH_PRODUCT');
      expect(screen.getByText('No products found')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Clear search' }));
      expect(screen.getByText('Steel Pipe 1in')).toBeInTheDocument();

      // Sort by Product Code ascending -> descending
      const sortProdBtn = screen.getByRole('button', {
        name: 'Sort by Product Code',
      });
      await user.click(sortProdBtn);
      let rows = screen.getAllByRole('row').slice(1);
      expect(rows[0]).toHaveTextContent('PC0001');
      expect(rows[3]).toHaveTextContent('PC0004');

      await user.click(sortProdBtn);
      rows = screen.getAllByRole('row').slice(1);
      expect(rows[0]).toHaveTextContent('PC0004');
      expect(rows[3]).toHaveTextContent('PC0001');

      assertNoMutationButtons(container);
    });

    it.each([
      ['USER', STANDARD_USER],
      ['ADMIN', ADMIN_USER],
      ['SUPERADMIN', SUPERADMIN_USER],
    ])(
      'View-Only Parity (%s): all 3 reports, /sales, and /products expose zero add/edit/delete controls',
      async (_roleLabel, actor) => {
        const viewOnlyRoutes = [
          {
            route: ROUTES.REPORTS_CUSTOMER_SALES,
            heading: /^Customer Sales Report$/i,
            sentinel: 'Alpha Corp',
          },
          {
            route: ROUTES.REPORTS_TOP_CUSTOMERS,
            heading: /^Top Customers Report$/i,
            sentinel: 'Beta Hardware',
          },
          {
            route: ROUTES.REPORTS_PRODUCT_REVENUE,
            heading: /^Product Revenue Report$/i,
            sentinel: 'Steel Pipe 1in',
          },
          {
            route: ROUTES.SALES,
            heading: /^Sales$/i,
            sentinel: 'T0000101',
          },
          {
            route: ROUTES.PRODUCTS,
            heading: /^Product Catalogue$/i,
            sentinel: 'Steel Pipe 1in',
          },
        ];

        for (const entry of viewOnlyRoutes) {
          dbState.currentSession = createSessionFor(actor);
          const { container, unmount } = renderFullApp(entry.route);

          expect(
            await screen.findByRole('heading', { name: entry.heading })
          ).toBeInTheDocument();
          expect(await screen.findByText(entry.sentinel)).toBeInTheDocument();
          assertNoMutationButtons(container);

          unmount();
        }
      }
    );
  });

  describe('Group B — Full Application Route Smoke Test Across All 8 Routes (USER / ADMIN / SUPERADMIN)', () => {
    it('USER: accesses /customers, /sales, /products, and all 3 reports; is blocked and redirected from /deleted-customers and /admin', async () => {
      dbState.currentSession = createSessionFor(STANDARD_USER);

      // 1. /customers
      {
        const { unmount } = renderFullApp(ROUTES.CUSTOMERS);
        expect(
          await screen.findByRole('heading', { name: /^Customers$/i })
        ).toBeInTheDocument();
        expect(await screen.findByText('Beta Hardware')).toBeInTheDocument();
        expect(screen.queryByText('Archived Supply')).not.toBeInTheDocument();
        expect(screen.queryByText('Audit Stamp')).not.toBeInTheDocument();
        expect(
          screen.queryByRole('button', { name: /Add Customer/i })
        ).not.toBeInTheDocument();
        unmount();
      }

      // 2. /sales
      {
        const { container, unmount } = renderFullApp(ROUTES.SALES);
        expect(
          await screen.findByRole('heading', { name: /^Sales$/i })
        ).toBeInTheDocument();
        expect(await screen.findByText('T0000101')).toBeInTheDocument();
        expect(screen.queryByText('Audit Stamp')).not.toBeInTheDocument();
        assertNoMutationButtons(container);
        unmount();
      }

      // 3. /products
      {
        const { container, unmount } = renderFullApp(ROUTES.PRODUCTS);
        expect(
          await screen.findByRole('heading', { name: /^Product Catalogue$/i })
        ).toBeInTheDocument();
        expect(await screen.findByText('Steel Pipe 1in')).toBeInTheDocument();
        expect(screen.queryByText('Audit Stamp')).not.toBeInTheDocument();
        assertNoMutationButtons(container);
        unmount();
      }

      // 4. /reports/customer-sales
      {
        const { container, unmount } = renderFullApp(
          ROUTES.REPORTS_CUSTOMER_SALES
        );
        expect(
          await screen.findByRole('heading', {
            name: /^Customer Sales Report$/i,
          })
        ).toBeInTheDocument();
        expect(await screen.findByText('Beta Hardware')).toBeInTheDocument();
        expect(screen.queryByText('Audit Stamp')).not.toBeInTheDocument();
        assertNoMutationButtons(container);
        unmount();
      }

      // 5. /reports/top-customers
      {
        const { container, unmount } = renderFullApp(
          ROUTES.REPORTS_TOP_CUSTOMERS
        );
        expect(
          await screen.findByRole('heading', { name: /^Top Customers Report$/i })
        ).toBeInTheDocument();
        expect(await screen.findByText('Beta Hardware')).toBeInTheDocument();
        assertNoMutationButtons(container);
        unmount();
      }

      // 6. /reports/product-revenue
      {
        const { container, unmount } = renderFullApp(
          ROUTES.REPORTS_PRODUCT_REVENUE
        );
        expect(
          await screen.findByRole('heading', {
            name: /^Product Revenue Report$/i,
          })
        ).toBeInTheDocument();
        expect(await screen.findByText('Steel Pipe 1in')).toBeInTheDocument();
        assertNoMutationButtons(container);
        unmount();
      }

      // 7. /deleted-customers -> redirected to /customers
      {
        const { unmount } = renderFullApp(ROUTES.DELETED_CUSTOMERS);
        await waitFor(() => {
          expect(screen.getByTestId('current-location')).toHaveTextContent(
            ROUTES.CUSTOMERS
          );
        });
        expect(
          screen.queryByRole('heading', { name: /^Deleted Customers$/i })
        ).not.toBeInTheDocument();
        unmount();
      }

      // 8. /admin -> redirected to /customers
      {
        const { unmount } = renderFullApp(ROUTES.ADMIN);
        await waitFor(() => {
          expect(screen.getByTestId('current-location')).toHaveTextContent(
            ROUTES.CUSTOMERS
          );
        });
        expect(
          screen.queryByRole('heading', { name: /^Admin$/i })
        ).not.toBeInTheDocument();
        unmount();
      }
    });

    it('ADMIN: accesses all 8 routes, sees Deleted Customers recovery, and enforces SUPERADMIN row protection on /admin', async () => {
      dbState.currentSession = createSessionFor(ADMIN_USER);

      const standardRoutes = [
        {
          route: ROUTES.CUSTOMERS,
          heading: /^Customers$/i,
          sentinel: 'Alpha Corp',
          viewOnly: false,
        },
        {
          route: ROUTES.SALES,
          heading: /^Sales$/i,
          sentinel: 'T0000101',
          viewOnly: true,
        },
        {
          route: ROUTES.PRODUCTS,
          heading: /^Product Catalogue$/i,
          sentinel: 'Steel Pipe 1in',
          viewOnly: true,
        },
        {
          route: ROUTES.REPORTS_CUSTOMER_SALES,
          heading: /^Customer Sales Report$/i,
          sentinel: 'Alpha Corp',
          viewOnly: true,
        },
        {
          route: ROUTES.REPORTS_TOP_CUSTOMERS,
          heading: /^Top Customers Report$/i,
          sentinel: 'Beta Hardware',
          viewOnly: true,
        },
        {
          route: ROUTES.REPORTS_PRODUCT_REVENUE,
          heading: /^Product Revenue Report$/i,
          sentinel: 'Steel Pipe 1in',
          viewOnly: true,
        },
      ];

      for (const entry of standardRoutes) {
        const { container, unmount } = renderFullApp(entry.route);
        expect(
          await screen.findByRole('heading', { name: entry.heading })
        ).toBeInTheDocument();
        expect(await screen.findByText(entry.sentinel)).toBeInTheDocument();
        expect(screen.getByTestId('current-location')).toHaveTextContent(
          entry.route
        );
        if (entry.viewOnly) {
          assertNoMutationButtons(container);
        }
        unmount();
      }

      // 7. /deleted-customers
      {
        const { unmount } = renderFullApp(ROUTES.DELETED_CUSTOMERS);
        expect(
          await screen.findByRole('heading', { name: /^Deleted Customers$/i })
        ).toBeInTheDocument();
        expect(await screen.findByText('Archived Supply')).toBeInTheDocument();
        expect(
          screen.getByRole('button', { name: /Restore/i })
        ).toBeEnabled();
        unmount();
      }

      // 8. /admin with SUPERADMIN protection
      {
        const { unmount } = renderFullApp(ROUTES.ADMIN);
        expect(
          await screen.findByRole('heading', { name: /^Admin$/i })
        ).toBeInTheDocument();
        expect(await screen.findByText('jcesperanza')).toBeInTheDocument();
        expect(screen.getByText('user_e2e')).toBeInTheDocument();

        const superadminRow = screen.getByText('jcesperanza').closest('tr');
        const protectedBadge = within(superadminRow).getByText('Protected');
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
        expect(superManageBtn).toHaveAttribute(
          'title',
          SUPERADMIN_MODIFICATION_ERROR
        );
        expect(superToggleBtn).toBeDisabled();
        expect(superToggleBtn).toHaveAttribute(
          'title',
          SUPERADMIN_MODIFICATION_ERROR
        );
        unmount();
      }
    });

    it('SUPERADMIN: accesses all 8 routes cleanly without redirect while keeping view-only routes immutable', async () => {
      dbState.currentSession = createSessionFor(SUPERADMIN_USER);

      const all8Routes = [
        {
          route: ROUTES.CUSTOMERS,
          heading: /^Customers$/i,
          sentinel: 'Alpha Corp',
          viewOnly: false,
        },
        {
          route: ROUTES.SALES,
          heading: /^Sales$/i,
          sentinel: 'T0000101',
          viewOnly: true,
        },
        {
          route: ROUTES.PRODUCTS,
          heading: /^Product Catalogue$/i,
          sentinel: 'Steel Pipe 1in',
          viewOnly: true,
        },
        {
          route: ROUTES.REPORTS_CUSTOMER_SALES,
          heading: /^Customer Sales Report$/i,
          sentinel: 'Alpha Corp',
          viewOnly: true,
        },
        {
          route: ROUTES.REPORTS_TOP_CUSTOMERS,
          heading: /^Top Customers Report$/i,
          sentinel: 'Beta Hardware',
          viewOnly: true,
        },
        {
          route: ROUTES.REPORTS_PRODUCT_REVENUE,
          heading: /^Product Revenue Report$/i,
          sentinel: 'Steel Pipe 1in',
          viewOnly: true,
        },
        {
          route: ROUTES.DELETED_CUSTOMERS,
          heading: /^Deleted Customers$/i,
          sentinel: 'Archived Supply',
          viewOnly: false,
        },
        {
          route: ROUTES.ADMIN,
          heading: /^Admin$/i,
          sentinel: 'admin_e2e',
          viewOnly: false,
        },
      ];

      for (const entry of all8Routes) {
        const { container, unmount } = renderFullApp(entry.route);
        expect(
          await screen.findByRole('heading', { name: entry.heading })
        ).toBeInTheDocument();
        expect(await screen.findByText(entry.sentinel)).toBeInTheDocument();
        expect(screen.getByTestId('current-location')).toHaveTextContent(
          entry.route
        );
        if (entry.viewOnly) {
          assertNoMutationButtons(container);
        }
        unmount();
      }
    });
  });

  describe('Group C — Pricehist Add/Edit E2E & Production Hygiene Guardrails', () => {
    it('restricts PriceHistoryModal to Read-Only for STANDARD_USER & ADMIN_USER without Products write rights, and allows adding/editing for SUPERADMIN_USER', async () => {
      const user = userEvent.setup();

      // 1. Normal STANDARD_USER sees Read-Only table without Add/Edit controls
      dbState.currentSession = createSessionFor(STANDARD_USER);
      const userView = renderFullApp(ROUTES.PRODUCTS);

      expect(await screen.findByText('Steel Pipe 1in')).toBeInTheDocument();
      expect(screen.getByText('View-Only')).toBeInTheDocument();

      await user.click(
        screen.getByRole('button', { name: 'Price History for PC0001' })
      );

      let dialog = await screen.findByRole('dialog');
      await within(dialog).findByText('PHP 250.75');
      expect(within(dialog).getByText('Read-Only')).toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: 'Add Price' })).not.toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: /Edit/i })).not.toBeInTheDocument();
      userView.unmount();

      // 2. ADMIN_USER without explicit Products write rights also sees Read-Only mode
      dbState.currentSession = createSessionFor(ADMIN_USER);
      const adminView = renderFullApp(ROUTES.PRODUCTS);

      expect(await screen.findByText('Steel Pipe 1in')).toBeInTheDocument();
      expect(screen.getByText('View-Only')).toBeInTheDocument();

      await user.click(
        screen.getByRole('button', { name: 'Price History for PC0001' })
      );

      dialog = await screen.findByRole('dialog');
      await within(dialog).findByText('PHP 250.75');
      expect(within(dialog).getByText('Read-Only')).toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: 'Add Price' })).not.toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: /Edit/i })).not.toBeInTheDocument();
      adminView.unmount();

      // 3. SUPERADMIN_USER sees Price Management and can add and edit pricehist entries
      dbState.currentSession = createSessionFor(SUPERADMIN_USER);
      renderFullApp(ROUTES.PRODUCTS);

      expect(await screen.findByText('Steel Pipe 1in')).toBeInTheDocument();
      expect(screen.getByText('Price Management')).toBeInTheDocument();
      expect(screen.getByText('PHP 250.75')).toBeInTheDocument();

      await user.click(
        screen.getByRole('button', { name: 'Price History for PC0001' })
      );

      dialog = await screen.findByRole('dialog');
      await within(dialog).findByText('PHP 250.75');
      expect(within(dialog).getByText('Price Management')).toBeInTheDocument();

      await user.type(within(dialog).getByLabelText('Effective Date'), '2026-12-01');
      await user.type(within(dialog).getByLabelText('Unit Price'), '310.50');
      await user.click(within(dialog).getByRole('button', { name: 'Add Price' }));

      expect(await within(dialog).findByRole('status')).toHaveTextContent(
        /Added price PHP 310\.50 effective 2026-12-01/i
      );
      expect(await screen.findAllByText('PHP 310.50')).not.toHaveLength(0);

      await user.click(
        within(dialog).getByRole('button', { name: 'Edit price for 2026-12-01' })
      );
      const editInput = within(dialog).getByLabelText(
        'Edit unit price for 2026-12-01'
      );
      await user.clear(editInput);
      await user.type(editInput, '325.00');
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));

      expect(await within(dialog).findByRole('status')).toHaveTextContent(
        /Updated price for 2026-12-01 to PHP 325\.00/i
      );
      expect(await screen.findAllByText('PHP 325.00')).not.toHaveLength(0);
    });

    it('SQL migrations (009, 010, 011_restrict & 011_reconcile) exist and contain zero DELETE FROM or TRUNCATE statements', () => {
      for (const file of [
        'db/migrations/009_audit_identity_and_rpc.sql',
        'db/migrations/010_pricehist_write_rls.sql',
        'db/migrations/011_restrict_pricehist_rls.sql',
        'db/migrations/011_reconcile_rbac_rls.sql',
      ]) {
        const fullPath = path.resolve(process.cwd(), file);
        expect(fs.existsSync(fullPath)).toBe(true);
        const sql = fs.readFileSync(fullPath, 'utf8');
        const uncommentedSql = sql.replace(/--.*$/gm, '');
        expect(uncommentedSql).not.toMatch(/\bDELETE\s+FROM\b/i);
        expect(uncommentedSql).not.toMatch(/\bTRUNCATE\s+(?!ON\b)/i);
      }
      const pricehistMigrationSql = fs.readFileSync(
        path.resolve(process.cwd(), 'db/migrations/010_pricehist_write_rls.sql'),
        'utf8'
      );
      expect(pricehistMigrationSql).toMatch(
        /REVOKE\s+DELETE,\s*TRUNCATE\s+ON\s+public\.pricehist/i
      );
      const restrictPricehistSql = fs.readFileSync(
        path.resolve(process.cwd(), 'db/migrations/011_restrict_pricehist_rls.sql'),
        'utf8'
      );
      expect(restrictPricehistSql).toMatch(
        /REVOKE\s+DELETE,\s*TRUNCATE\s+ON\s+public\.pricehist/i
      );
      expect(restrictPricehistSql).toMatch(/DROP\s+POLICY\s+IF\s+EXISTS/i);

      const reconcileRbacSql = fs.readFileSync(
        path.resolve(process.cwd(), 'db/migrations/011_reconcile_rbac_rls.sql'),
        'utf8'
      );
      expect(reconcileRbacSql).toMatch(/NULLIF\(auth\.jwt\(\)\s*->>\s*'email',\s*''\)/i);
      expect(reconcileRbacSql).toMatch(/public\.is_superadmin_user/i);
      expect(reconcileRbacSql).toMatch(/public\.product_revenue/i);
      expect(reconcileRbacSql).toMatch(/FROM\s+public\.customer_active\b/i);
    });

    it('Sprint 3 pages and services contain zero console.log statements', () => {
      for (const file of [
        'src/pages/AdminPage.jsx',
        'src/pages/CustomerSalesReportPage.jsx',
        'src/pages/TopCustomersReportPage.jsx',
        'src/pages/ProductRevenueReportPage.jsx',
        'src/pages/ProductRevenuePage.jsx',
        'src/pages/SalesPage.jsx',
        'src/pages/ProductCataloguePage.jsx',
        'src/components/PriceHistoryModal.jsx',
        'src/services/adminService.js',
        'src/services/reportsService.js',
        'src/services/productService.js',
        'src/utils/auditStampVisibility.js',
      ]) {
        const fullPath = path.resolve(process.cwd(), file);
        const src = fs.readFileSync(fullPath, 'utf8');
        expect(src).not.toMatch(/\bconsole\.log\b/);
      }
    });
  });
});
