import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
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
  getUsersMock,
  activateUserMock,
  deactivateUserMock,
  getUserRightsMock,
  updateUserRightMock,
  getCustomerSalesSummaryMock,
  getTopCustomersMock,
  getProductRevenueMock,
  exchangeOAuthSessionMock,
} = vi.hoisted(() => ({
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
  getUsersMock: vi.fn(),
  activateUserMock: vi.fn(),
  deactivateUserMock: vi.fn(),
  getUserRightsMock: vi.fn(),
  updateUserRightMock: vi.fn(),
  getCustomerSalesSummaryMock: vi.fn(),
  getTopCustomersMock: vi.fn(),
  getProductRevenueMock: vi.fn(),
  exchangeOAuthSessionMock: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

vi.mock('../services/authService', () => ({
  signInWithEmail: vi.fn(),
  signInWithGoogle: vi.fn(),
  signUpWithEmail: vi.fn(),
  exchangeOAuthSession: exchangeOAuthSessionMock,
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

vi.mock('../services/adminService', () => ({
  SUPERADMIN_MODIFICATION_ERROR: 'SUPERADMIN accounts cannot be modified',
  getUsers: getUsersMock,
  activateUser: activateUserMock,
  deactivateUser: deactivateUserMock,
  getUserRights: getUserRightsMock,
  updateUserRight: updateUserRightMock,
}));

vi.mock('../services/reportsService', () => ({
  getCustomerSalesSummary: getCustomerSalesSummaryMock,
  getTopCustomers: getTopCustomersMock,
  getProductRevenue: getProductRevenueMock,
}));

vi.mock('../services/auditLogService', () => ({
  listAuditLogs: vi.fn().mockResolvedValue({ data: [], count: 0, error: null }),
  getRecordAuditHistory: vi.fn().mockResolvedValue({ data: [], count: 0, error: null }),
}));

import App from '../App.jsx';
import AppShell from '../components/AppShell.jsx';
import CustomerListPage from '../pages/CustomerListPage.jsx';
import CustomerDetailPage from '../pages/CustomerDetailPage.jsx';
import DeletedCustomersPage from '../pages/DeletedCustomersPage.jsx';
import SalesPage from '../pages/SalesPage.jsx';
import ProductCataloguePage from '../pages/ProductCataloguePage.jsx';
import AdminPage from '../pages/AdminPage.jsx';
import CustomerSalesReportPage from '../pages/CustomerSalesReportPage.jsx';
import TopCustomersReportPage from '../pages/TopCustomersReportPage.jsx';
import ProductRevenueReportPage from '../pages/ProductRevenueReportPage.jsx';
import LandingPage from '../pages/LandingPage.jsx';

const SAMPLE_CUSTOMER = {
  custno: 'C0001',
  custname: 'Acme Trading',
  address: '123 Rizal Ave, Manila',
  payterm: '30D',
  is_deleted: false,
  stamp: 'ADD admin 2026-12-01 09:00 AM',
};

const SAMPLE_INACTIVE_CUSTOMER = {
  custno: 'C0099',
  custname: 'Closed Corp',
  address: '789 Taft Ave, Pasay',
  payterm: '45D',
  is_deleted: true,
  stamp: 'DELETE admin 2026-12-03 04:30 PM',
};

const SAMPLE_SALE = {
  transno: 'TR000001',
  salesdate: '2026-11-20',
  custno: 'C0001',
  empno: '00005',
  stamp: 'ADD system 2026-12-01 09:00 AM',
};

const SAMPLE_PRODUCT = {
  prodcode: 'PC0001',
  description: 'Industrial Steel Pipe',
  unit: 'mtr',
  unitprice: 1240,
  effdate: '2026-11-01',
  stamp: 'ADD system 2026-12-01 09:00 AM',
};

const SAMPLE_USER = {
  userId: 'user-standard-1',
  username: 'staff_user',
  firstName: 'Staff',
  lastName: 'User',
  email: 'staff@hope.com',
  user_type: USER_TYPES.USER,
  record_status: RECORD_STATUS.ACTIVE,
  stamp: 'ACTIVATE superadmin 2026-12-01 08:00 AM',
};

const SAMPLE_CUSTOMER_SALES = [
  {
    custno: 'C0001',
    custname: 'Acme Trading',
    stamp: 'ADD admin 2026-12-01 09:00 AM',
    total_transactions: 5,
    total_spend: 12500.5,
    last_sale_date: '2026-11-20',
  },
];

const SAMPLE_TOP_CUSTOMERS = [
  {
    custno: 'C0001',
    custname: 'Acme Trading',
    total_transactions: 5,
    total_spend: 12500.5,
    last_sale_date: '2026-11-20',
  },
];

const SAMPLE_PRODUCT_REVENUE = [
  {
    prodcode: 'PC0001',
    description: 'Industrial Steel Pipe',
    unit: 'mtr',
    current_unit_price: 1240,
    total_quantity_sold: 10,
    total_revenue: 12400,
  },
];

function setAuthState({
  isAuthenticated = true,
  isActive = true,
  loading = false,
  userType = USER_TYPES.ADMIN,
  email = 'admin@hope.com',
  username = 'admin_user',
} = {}) {
  const allRights = new Set(Object.values(RIGHTS));
  useAuthMock.mockReturnValue({
    session: isAuthenticated ? { access_token: 'token-123' } : null,
    user: isAuthenticated ? { id: 'actor-1', email } : null,
    profile: isAuthenticated
      ? {
          userId: 'actor-1',
          username,
          email,
          user_type: userType,
          record_status: isActive
            ? RECORD_STATUS.ACTIVE
            : RECORD_STATUS.INACTIVE,
        }
      : null,
    loading,
    isAuthenticated,
    isActive,
    isSuperAdmin: userType === USER_TYPES.SUPERADMIN,
    hasRight: (code) =>
      userType === USER_TYPES.SUPERADMIN ? true : allRights.has(code),
    signOut: vi.fn().mockResolvedValue({ error: null }),
  });
}

describe('PR #47 — UI Final Polish, Responsive Layouts, Empty/Loading/Error States & Fallback Routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setAuthState();
    exchangeOAuthSessionMock.mockImplementation(() => new Promise(() => {}));
    listCustomersMock.mockImplementation((opts = {}) =>
      Promise.resolve(
        opts?.status === 'DELETED'
          ? { data: [SAMPLE_INACTIVE_CUSTOMER], count: 1, error: null }
          : { data: [SAMPLE_CUSTOMER], count: 1, error: null }
      )
    );
    getCustomersMock.mockResolvedValue({
      data: [SAMPLE_INACTIVE_CUSTOMER],
      error: null,
    });
    getCustomerByIdMock.mockResolvedValue({
      data: SAMPLE_CUSTOMER,
      error: null,
    });
    getAllSalesMock.mockResolvedValue({
      data: [SAMPLE_SALE],
      count: 1,
      error: null,
    });
    getSalesByCustomerMock.mockResolvedValue({
      data: [SAMPLE_SALE],
      error: null,
    });
    getProductsMock.mockResolvedValue({
      data: [SAMPLE_PRODUCT],
      error: null,
    });
    getUsersMock.mockResolvedValue({
      data: [SAMPLE_USER],
      error: null,
    });
    getCustomerSalesSummaryMock.mockResolvedValue({
      data: SAMPLE_CUSTOMER_SALES,
      error: null,
    });
    getTopCustomersMock.mockResolvedValue({
      data: SAMPLE_TOP_CUSTOMERS,
      error: null,
    });
    getProductRevenueMock.mockResolvedValue({
      data: SAMPLE_PRODUCT_REVENUE,
      error: null,
    });
  });

  afterEach(() => {
    cleanup();
  });

  describe('1. Loading states across all 9 core pages', () => {
    it.each([
      {
        name: 'CustomerListPage',
        expectedLabel: /Loading customers\.\.\./i,
        viewOnly: false,
        setupPending: () =>
          listCustomersMock.mockImplementation(() => new Promise(() => {})),
        renderPage: () => (
          <MemoryRouter>
            <CustomerListPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'CustomerDetailPage',
        expectedLabel: /Loading customer details\.\.\./i,
        viewOnly: false,
        setupPending: () =>
          getCustomerByIdMock.mockImplementation(() => new Promise(() => {})),
        renderPage: () => (
          <MemoryRouter initialEntries={[`${ROUTES.CUSTOMERS}/C0001`]}>
            <Routes>
              <Route
                path={ROUTES.CUSTOMER_DETAIL}
                element={<CustomerDetailPage />}
              />
            </Routes>
          </MemoryRouter>
        ),
      },
      {
        name: 'DeletedCustomersPage',
        expectedLabel: /Loading deleted customers\.\.\./i,
        viewOnly: false,
        setupPending: () =>
          listCustomersMock.mockImplementation(() => new Promise(() => {})),
        renderPage: () => (
          <MemoryRouter>
            <DeletedCustomersPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'SalesPage',
        expectedLabel: /Loading sales transactions\.\.\./i,
        viewOnly: true,
        setupPending: () =>
          getAllSalesMock.mockImplementation(() => new Promise(() => {})),
        renderPage: () => (
          <MemoryRouter>
            <SalesPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'ProductCataloguePage',
        expectedLabel: /Loading products\.\.\./i,
        viewOnly: true,
        setupPending: () =>
          getProductsMock.mockImplementation(() => new Promise(() => {})),
        renderPage: () => (
          <MemoryRouter>
            <ProductCataloguePage />
          </MemoryRouter>
        ),
      },
      {
        name: 'AdminPage',
        expectedLabel: /Loading users\.\.\./i,
        viewOnly: false,
        setupPending: () =>
          getUsersMock.mockImplementation(() => new Promise(() => {})),
        renderPage: () => (
          <MemoryRouter>
            <AdminPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'CustomerSalesReportPage',
        expectedLabel: /Loading customer sales summary\.\.\./i,
        viewOnly: true,
        setupPending: () =>
          getCustomerSalesSummaryMock.mockImplementation(
            () => new Promise(() => {})
          ),
        renderPage: () => (
          <MemoryRouter>
            <CustomerSalesReportPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'TopCustomersReportPage',
        expectedLabel: /Loading top customers\.\.\./i,
        viewOnly: true,
        setupPending: () =>
          getTopCustomersMock.mockImplementation(() => new Promise(() => {})),
        renderPage: () => (
          <MemoryRouter>
            <TopCustomersReportPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'ProductRevenueReportPage',
        expectedLabel: /Loading product revenue\.\.\./i,
        viewOnly: true,
        setupPending: () =>
          getProductRevenueMock.mockImplementation(() => new Promise(() => {})),
        renderPage: () => (
          <MemoryRouter>
            <ProductRevenueReportPage />
          </MemoryRouter>
        ),
      },
    ])(
      'renders accessible LoadingSpinner status on $name',
      ({ expectedLabel, viewOnly, setupPending, renderPage }) => {
        setupPending();
        const { container } = render(renderPage());

        const labelEl = screen.getByText(expectedLabel);
        const status = labelEl.closest('[role="status"]');
        expect(status).not.toBeNull();
        expect(status.querySelector('svg')).toBeInTheDocument();
        if (viewOnly) {
          expect(within(container).queryAllByRole('button')).toHaveLength(0);
        }
      }
    );
  });

  describe('2. Empty states across all 8 list and report pages', () => {
    it.each([
      {
        name: 'CustomerListPage',
        expectedEmpty: 'No customers found',
        setupEmpty: () =>
          listCustomersMock.mockResolvedValue({
            data: [],
            count: 0,
            error: null,
          }),
        renderPage: () => (
          <MemoryRouter>
            <CustomerListPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'DeletedCustomersPage',
        expectedEmpty: 'No deleted customers found',
        setupEmpty: () =>
          listCustomersMock.mockResolvedValue({ data: [], count: 0, error: null }),
        renderPage: () => (
          <MemoryRouter>
            <DeletedCustomersPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'SalesPage',
        expectedEmpty: 'No sales recorded',
        setupEmpty: () =>
          getAllSalesMock.mockResolvedValue({ data: [], count: 0, error: null }),
        renderPage: () => (
          <MemoryRouter>
            <SalesPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'ProductCataloguePage',
        expectedEmpty: 'No products found',
        setupEmpty: () =>
          getProductsMock.mockResolvedValue({ data: [], error: null }),
        renderPage: () => (
          <MemoryRouter>
            <ProductCataloguePage />
          </MemoryRouter>
        ),
      },
      {
        name: 'AdminPage',
        expectedEmpty: 'No users found',
        setupEmpty: () =>
          getUsersMock.mockResolvedValue({ data: [], error: null }),
        renderPage: () => (
          <MemoryRouter>
            <AdminPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'CustomerSalesReportPage',
        expectedEmpty: 'No customer sales found',
        setupEmpty: () =>
          getCustomerSalesSummaryMock.mockResolvedValue({
            data: [],
            error: null,
          }),
        renderPage: () => (
          <MemoryRouter>
            <CustomerSalesReportPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'TopCustomersReportPage',
        expectedEmpty: 'No top customers found',
        setupEmpty: () =>
          getTopCustomersMock.mockResolvedValue({ data: [], error: null }),
        renderPage: () => (
          <MemoryRouter>
            <TopCustomersReportPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'ProductRevenueReportPage',
        expectedEmpty: 'No products found',
        setupEmpty: () =>
          getProductRevenueMock.mockResolvedValue({ data: [], error: null }),
        renderPage: () => (
          <MemoryRouter>
            <ProductRevenueReportPage />
          </MemoryRouter>
        ),
      },
    ])(
      'renders empty-state message "$expectedEmpty" on $name',
      async ({ expectedEmpty, setupEmpty, renderPage }) => {
        setupEmpty();
        render(renderPage());

        expect(await screen.findByText(expectedEmpty)).toBeInTheDocument();
        expect(screen.queryByRole('table')).not.toBeInTheDocument();
      }
    );
  });

  describe('3. Error alert banners & Retry recovery across all 9 core pages', () => {
    it.each([
      {
        name: 'CustomerListPage',
        errorMessage: 'Customers service offline',
        setupErrorAndRecovery: () => {
          listCustomersMock
            .mockResolvedValueOnce({
              data: null,
              count: 0,
              error: new Error('Customers service offline'),
            })
            .mockResolvedValueOnce({
              data: [SAMPLE_CUSTOMER],
              count: 1,
              error: null,
            });
        },
        serviceSpy: () => listCustomersMock,
        recoveredText: 'Acme Trading',
        renderPage: () => (
          <MemoryRouter>
            <CustomerListPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'CustomerDetailPage',
        errorMessage: 'Customer lookup failed',
        setupErrorAndRecovery: () => {
          getCustomerByIdMock
            .mockResolvedValueOnce({
              data: null,
              error: new Error('Customer lookup failed'),
            })
            .mockResolvedValueOnce({
              data: SAMPLE_CUSTOMER,
              error: null,
            });
        },
        serviceSpy: () => getCustomerByIdMock,
        recoveredText: 'Acme Trading',
        renderPage: () => (
          <MemoryRouter initialEntries={[`${ROUTES.CUSTOMERS}/C0001`]}>
            <Routes>
              <Route
                path={ROUTES.CUSTOMER_DETAIL}
                element={<CustomerDetailPage />}
              />
            </Routes>
          </MemoryRouter>
        ),
      },
      {
        name: 'DeletedCustomersPage',
        errorMessage: 'Archive fetch failed',
        setupErrorAndRecovery: () => {
          listCustomersMock
            .mockResolvedValueOnce({
              data: null,
              count: 0,
              error: new Error('Archive fetch failed'),
            })
            .mockResolvedValueOnce({
              data: [SAMPLE_INACTIVE_CUSTOMER],
              count: 1,
              error: null,
            });
        },
        serviceSpy: () => listCustomersMock,
        recoveredText: 'Closed Corp',
        renderPage: () => (
          <MemoryRouter>
            <DeletedCustomersPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'SalesPage',
        errorMessage: 'Sales fetch failed',
        setupErrorAndRecovery: () => {
          getAllSalesMock
            .mockResolvedValueOnce({
              data: null,
              count: 0,
              error: new Error('Sales fetch failed'),
            })
            .mockResolvedValueOnce({
              data: [SAMPLE_SALE],
              count: 1,
              error: null,
            });
        },
        serviceSpy: () => getAllSalesMock,
        recoveredText: 'TR000001',
        renderPage: () => (
          <MemoryRouter>
            <SalesPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'ProductCataloguePage',
        errorMessage: 'Catalogue fetch failed',
        setupErrorAndRecovery: () => {
          getProductsMock
            .mockResolvedValueOnce({
              data: null,
              error: new Error('Catalogue fetch failed'),
            })
            .mockResolvedValueOnce({
              data: [SAMPLE_PRODUCT],
              error: null,
            });
        },
        serviceSpy: () => getProductsMock,
        recoveredText: 'Industrial Steel Pipe',
        renderPage: () => (
          <MemoryRouter>
            <ProductCataloguePage />
          </MemoryRouter>
        ),
      },
      {
        name: 'AdminPage',
        errorMessage: 'Users fetch failed',
        setupErrorAndRecovery: () => {
          getUsersMock
            .mockResolvedValueOnce({
              data: null,
              error: new Error('Users fetch failed'),
            })
            .mockResolvedValueOnce({
              data: [SAMPLE_USER],
              error: null,
            });
        },
        serviceSpy: () => getUsersMock,
        recoveredText: 'staff_user',
        renderPage: () => (
          <MemoryRouter>
            <AdminPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'CustomerSalesReportPage',
        errorMessage: 'Customer sales summary failed',
        setupErrorAndRecovery: () => {
          getCustomerSalesSummaryMock
            .mockResolvedValueOnce({
              data: null,
              error: new Error('Customer sales summary failed'),
            })
            .mockResolvedValueOnce({
              data: SAMPLE_CUSTOMER_SALES,
              error: null,
            });
        },
        serviceSpy: () => getCustomerSalesSummaryMock,
        recoveredText: 'Acme Trading',
        renderPage: () => (
          <MemoryRouter>
            <CustomerSalesReportPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'TopCustomersReportPage',
        errorMessage: 'Top customers failed',
        setupErrorAndRecovery: () => {
          getTopCustomersMock
            .mockResolvedValueOnce({
              data: null,
              error: new Error('Top customers failed'),
            })
            .mockResolvedValueOnce({
              data: SAMPLE_TOP_CUSTOMERS,
              error: null,
            });
        },
        serviceSpy: () => getTopCustomersMock,
        recoveredText: 'Acme Trading',
        renderPage: () => (
          <MemoryRouter>
            <TopCustomersReportPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'ProductRevenueReportPage',
        errorMessage: 'Product revenue failed',
        setupErrorAndRecovery: () => {
          getProductRevenueMock
            .mockResolvedValueOnce({
              data: null,
              error: new Error('Product revenue failed'),
            })
            .mockResolvedValueOnce({
              data: SAMPLE_PRODUCT_REVENUE,
              error: null,
            });
        },
        serviceSpy: () => getProductRevenueMock,
        recoveredText: 'Industrial Steel Pipe',
        renderPage: () => (
          <MemoryRouter>
            <ProductRevenueReportPage />
          </MemoryRouter>
        ),
      },
    ])(
      'displays error alert without empty table and recovers on Retry for $name',
      async ({
        errorMessage,
        setupErrorAndRecovery,
        serviceSpy,
        recoveredText,
        renderPage,
      }) => {
        const user = userEvent.setup();
        setupErrorAndRecovery();

        render(renderPage());

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent(errorMessage);
        expect(screen.queryByRole('table')).not.toBeInTheDocument();

        const retryButton = within(alert).getByRole('button', {
          name: /Retry/i,
        });
        await user.click(retryButton);

        expect(serviceSpy()).toHaveBeenCalledTimes(2);
        const matches = await screen.findAllByText(recoveredText);
        expect(matches.length).toBeGreaterThanOrEqual(1);
      }
    );
  });

  describe('4. Responsive overflow-x-auto table wrappers', () => {
    it.each([
      {
        name: 'CustomerListPage',
        readyText: 'Acme Trading',
        renderPage: () => (
          <MemoryRouter>
            <CustomerListPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'DeletedCustomersPage',
        readyText: 'Closed Corp',
        renderPage: () => (
          <MemoryRouter>
            <DeletedCustomersPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'SalesPage',
        readyText: 'TR000001',
        renderPage: () => (
          <MemoryRouter>
            <SalesPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'ProductCataloguePage',
        readyText: 'Industrial Steel Pipe',
        renderPage: () => (
          <MemoryRouter>
            <ProductCataloguePage />
          </MemoryRouter>
        ),
      },
      {
        name: 'AdminPage',
        readyText: 'staff_user',
        renderPage: () => (
          <MemoryRouter>
            <AdminPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'CustomerSalesReportPage',
        readyText: 'Acme Trading',
        renderPage: () => (
          <MemoryRouter>
            <CustomerSalesReportPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'TopCustomersReportPage',
        readyText: 'Acme Trading',
        renderPage: () => (
          <MemoryRouter>
            <TopCustomersReportPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'ProductRevenueReportPage',
        readyText: 'Industrial Steel Pipe',
        renderPage: () => (
          <MemoryRouter>
            <ProductRevenueReportPage />
          </MemoryRouter>
        ),
      },
      {
        name: 'LandingPage',
        readyText: 'Apex Builders Corp.',
        setupAuth: () =>
          setAuthState({ isAuthenticated: false, isActive: false }),
        renderPage: () => (
          <MemoryRouter initialEntries={['/']}>
            <LandingPage />
          </MemoryRouter>
        ),
      },
    ])(
      'wraps data table inside overflow-x-auto container on $name',
      async ({ readyText, setupAuth, renderPage }) => {
        setupAuth?.();
        render(renderPage());

        const matches = await screen.findAllByText(readyText);
        expect(matches.length).toBeGreaterThanOrEqual(1);
        const table = screen.getByRole('table');
        expect(table.closest('.overflow-x-auto')).not.toBeNull();
      }
    );
  });

  describe('5. Mobile navigation toggle and route-change auto-close in AppShell', () => {
    it('opens mobile drawer, closes via close button/backdrop/Escape, and auto-closes on route change', async () => {
      const user = userEvent.setup();
      setAuthState({ userType: USER_TYPES.ADMIN });

      render(
        <MemoryRouter initialEntries={[ROUTES.SALES]}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path={ROUTES.CUSTOMERS} element={<div>Customers View</div>} />
              <Route path={ROUTES.SALES} element={<div>Sales View</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      );

      const menuButton = screen.getByRole('button', {
        name: /Open navigation menu/i,
      });
      expect(menuButton).toHaveAttribute('aria-expanded', 'false');

      // Open drawer & close via close button
      await user.click(menuButton);
      expect(
        screen.getByRole('button', {
          name: /Close navigation menu/i,
          expanded: true,
        })
      ).toBeInTheDocument();
      const drawer = screen.getByRole('dialog', { name: /Mobile navigation/i });
      await user.click(
        within(drawer).getByRole('button', { name: /Close navigation menu/i })
      );
      expect(
        screen.queryByRole('dialog', { name: /Mobile navigation/i })
      ).not.toBeInTheDocument();

      // Re-open & close via backdrop
      await user.click(
        screen.getByRole('button', { name: /Open navigation menu/i })
      );
      await user.click(screen.getByTestId('mobile-sidebar-backdrop'));
      expect(
        screen.queryByRole('dialog', { name: /Mobile navigation/i })
      ).not.toBeInTheDocument();

      // Re-open & close via Escape key
      await user.click(
        screen.getByRole('button', { name: /Open navigation menu/i })
      );
      expect(
        screen.getByRole('dialog', { name: /Mobile navigation/i })
      ).toBeInTheDocument();
      await user.keyboard('{Escape}');
      expect(
        screen.queryByRole('dialog', { name: /Mobile navigation/i })
      ).not.toBeInTheDocument();

      // Re-open & click Navbar brand link to trigger route change -> auto-closes drawer
      await user.click(
        screen.getByRole('button', { name: /Open navigation menu/i })
      );
      expect(
        screen.getByRole('dialog', { name: /Mobile navigation/i })
      ).toBeInTheDocument();
      await user.click(screen.getByRole('link', { name: /HOPE, Inc\. CMS/i }));

      await waitFor(() => {
        expect(screen.getByText('Customers View')).toBeInTheDocument();
        expect(
          screen.queryByRole('dialog', { name: /Mobile navigation/i })
        ).not.toBeInTheDocument();
      });
    });
  });

  describe('6. Fallback and 404 route handling', () => {
    it('redirects unknown wildcard routes cleanly instead of rendering a blank screen', async () => {
      // Authenticated user -> Customers
      setAuthState({ isAuthenticated: true, isActive: true });
      const authView = render(
        <MemoryRouter initialEntries={['/unknown-pr47-route']}>
          <App />
        </MemoryRouter>
      );
      expect(
        await screen.findByRole('heading', { name: /^Customers$/i })
      ).toBeInTheDocument();
      authView.unmount();

      // Unauthenticated user -> Login
      setAuthState({ isAuthenticated: false, isActive: false });
      render(
        <MemoryRouter initialEntries={['/unknown-pr47-route']}>
          <App />
        </MemoryRouter>
      );
      expect(
        screen.getByRole('heading', { name: /Login/i })
      ).toBeInTheDocument();
    });

    it('renders 404 Not Found card with Back to Customers link when customer ID does not exist', async () => {
      getCustomerByIdMock.mockResolvedValueOnce({ data: null, error: null });

      render(
        <MemoryRouter initialEntries={[`${ROUTES.CUSTOMERS}/C9999`]}>
          <Routes>
            <Route
              path={ROUTES.CUSTOMER_DETAIL}
              element={<CustomerDetailPage />}
            />
          </Routes>
        </MemoryRouter>
      );

      expect(
        await screen.findByRole('heading', { name: /Customer not found/i })
      ).toBeInTheDocument();
      expect(screen.getByText(/404 Not Found/i)).toBeInTheDocument();
      const backLinks = screen.getAllByRole('link', {
        name: /Back to Customers/i,
      });
      expect(backLinks.length).toBeGreaterThanOrEqual(1);
      backLinks.forEach((link) => {
        expect(link).toHaveAttribute('href', ROUTES.CUSTOMERS);
      });
    });
  });

  describe('7. Static hygiene and view-only guardrails', () => {
    it.each([
      'src/App.jsx',
      'src/components/AppShell.jsx',
      'src/components/Navbar.jsx',
      'src/components/Sidebar.jsx',
      'src/components/ProtectedRoute.jsx',
      'src/pages/LandingPage.jsx',
      'src/pages/AuthCallbackPage.jsx',
      'src/pages/CustomerListPage.jsx',
      'src/pages/CustomerDetailPage.jsx',
      'src/pages/DeletedCustomersPage.jsx',
      'src/pages/SalesPage.jsx',
      'src/pages/ProductCataloguePage.jsx',
      'src/pages/AdminPage.jsx',
      'src/pages/CustomerSalesReportPage.jsx',
      'src/pages/TopCustomersReportPage.jsx',
      'src/pages/ProductRevenueReportPage.jsx',
    ])('%s contains zero console.log statements', (relativePath) => {
      const filePath = path.resolve(process.cwd(), relativePath);
      const source = fs.readFileSync(filePath, 'utf8');
      expect(source).not.toMatch(/\bconsole\.log\b/);
    });

    it.each([
      'src/pages/SalesPage.jsx',
      'src/pages/ProductCataloguePage.jsx',
      'src/pages/CustomerSalesReportPage.jsx',
      'src/pages/TopCustomersReportPage.jsx',
      'src/pages/ProductRevenueReportPage.jsx',
    ])(
      '%s contains zero add/edit/delete button markup',
      (relativePath) => {
        const filePath = path.resolve(process.cwd(), relativePath);
        const source = fs.readFileSync(filePath, 'utf8');
        expect(source).not.toMatch(
          /<button[\s\S]*?\b(add|edit|delete|create|remove|update|restore|save)\b[\s\S]*?<\/button>/i
        );
      }
    );
  });
});
