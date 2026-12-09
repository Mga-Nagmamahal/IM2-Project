import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ROUTES } from '../constants/cmsContract';

const {
  getCustomerSalesSummaryMock,
  getTopCustomersMock,
  getProductRevenueMock,
} = vi.hoisted(() => ({
  getCustomerSalesSummaryMock: vi.fn(),
  getTopCustomersMock: vi.fn(),
  getProductRevenueMock: vi.fn(),
}));

vi.mock('../services/reportsService', () => ({
  getCustomerSalesSummary: getCustomerSalesSummaryMock,
  getTopCustomers: getTopCustomersMock,
  getProductRevenue: getProductRevenueMock,
}));

import CustomerSalesReportPage from '../pages/CustomerSalesReportPage.jsx';
import TopCustomersReportPage from '../pages/TopCustomersReportPage.jsx';
import ProductRevenueReportPage from '../pages/ProductRevenueReportPage.jsx';
import ProductRevenuePage from '../pages/ProductRevenuePage.jsx';

const MUTATION_BUTTON_NAME_PATTERN =
  /\b(add|edit|delete|create|remove|update|restore|save)\b/i;

const SAMPLE_CUSTOMER_SALES = [
  {
    custno: 'C0001',
    custname: 'Acme Trading',
    stamp: 'ADD system 2026-12-01 09:00 AM',
    total_transactions: 5,
    total_spend: 12500.5,
    last_sale_date: '2026-11-20',
  },
  {
    custno: 'C0002',
    custname: 'Beta Hardware',
    stamp: 'ADD system 2026-12-01 09:01 AM',
    total_transactions: 2,
    total_spend: 3200,
    last_sale_date: '2026-10-15',
  },
  {
    custno: 'C0003',
    custname: 'Zero Spend Co',
    stamp: 'ADD system 2026-12-01 09:02 AM',
    total_transactions: 0,
    total_spend: 0,
    last_sale_date: null,
  },
];

const SAMPLE_TOP_CUSTOMERS = Array.from({ length: 10 }, (_, idx) => ({
  custno: `C${String(idx + 1).padStart(4, '0')}`,
  custname: `Top Customer ${idx + 1}`,
  total_transactions: 10 - idx,
  total_spend: (10 - idx) * 1000,
  last_sale_date: `2026-11-${String(20 - idx).padStart(2, '0')}`,
}));

const SAMPLE_PRODUCT_REVENUE = [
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
    description: 'Brass Valve',
    unit: 'pc',
    current_unit_price: null,
    total_quantity_sold: 0,
    total_revenue: 0,
  },
  {
    prodcode: 'PC0003',
    description: 'Copper Elbow',
    unit: 'ea',
    current_unit_price: 85,
    total_quantity_sold: 15,
    total_revenue: 1275,
  },
];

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

function setupCsvDownloadSpies() {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const createObjectURLSpy = vi.fn(() => 'blob:mock-report-csv');
  const revokeObjectURLSpy = vi.fn();

  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: createObjectURLSpy,
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: revokeObjectURLSpy,
  });

  const anchorClickSpy = vi
    .spyOn(HTMLAnchorElement.prototype, 'click')
    .mockImplementation(() => {});

  return {
    createObjectURLSpy,
    revokeObjectURLSpy,
    anchorClickSpy,
    restore: () => {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: originalCreateObjectURL,
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: originalRevokeObjectURL,
      });
      anchorClickSpy.mockRestore();
    },
  };
}

describe('PR #44 View-Only Reports UI', () => {
  let csvSpies = null;

  beforeEach(() => {
    vi.clearAllMocks();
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
    if (csvSpies) {
      csvSpies.restore();
      csvSpies = null;
    }
    cleanup();
  });

  describe('Static source guardrails', () => {
    it.each([
      'src/pages/CustomerSalesReportPage.jsx',
      'src/pages/TopCustomersReportPage.jsx',
      'src/pages/ProductRevenueReportPage.jsx',
      'src/pages/ProductRevenuePage.jsx',
      'src/utils/reportExport.js',
    ])(
      '%s contains zero console.log, zero DB mutations, and zero add/edit/delete button markup',
      (relativePath) => {
        const filePath = path.resolve(process.cwd(), relativePath);
        const source = fs.readFileSync(filePath, 'utf8');

        expect(source).not.toMatch(/\bconsole\.log\b/);
        expect(source).not.toMatch(/\.insert\s*\(/);
        expect(source).not.toMatch(/\.update\s*\(/);
        expect(source).not.toMatch(/\.upsert\s*\(/);
        expect(source).not.toMatch(/\.delete\s*\(/);
        expect(source).not.toMatch(/\bDELETE\s+FROM\b/i);
        expect(source).not.toMatch(/\bTRUNCATE\b/);
        expect(source).not.toMatch(
          /<button[\s\S]*?\b(add|edit|delete|create|remove|update|restore|save)\b[\s\S]*?<\/button>/i
        );
      }
    );

    it('re-exports ProductRevenueReportPage from ProductRevenuePage', () => {
      expect(ProductRevenuePage).toBe(ProductRevenueReportPage);
    });
  });

  describe('CustomerSalesReportPage', () => {
    it('renders loading state with zero buttons, then renders KPI cards, formatted metrics, customer links, stamp, and zero mutation buttons', async () => {
      let resolveSummary;
      getCustomerSalesSummaryMock.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSummary = resolve;
          })
      );

      const { container } = render(
        <MemoryRouter>
          <CustomerSalesReportPage />
        </MemoryRouter>
      );

      expect(
        screen.getByRole('heading', { name: /^Customer Sales Report$/i })
      ).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(
        /Loading customer sales summary\.\.\./i
      );
      expect(within(container).queryAllByRole('button')).toHaveLength(0);

      resolveSummary({ data: SAMPLE_CUSTOMER_SALES, error: null });

      expect(await screen.findByText('Acme Trading')).toBeInTheDocument();
      expect(getCustomerSalesSummaryMock).toHaveBeenCalledTimes(1);

      expect(screen.getByText('Total Customers')).toBeInTheDocument();
      expect(
        screen.getAllByText('Total Transactions').length
      ).toBeGreaterThanOrEqual(2);
      expect(screen.getByText('Grand Total Spend')).toBeInTheDocument();
      expect(screen.getByText('PHP 15,700.50')).toBeInTheDocument();

      const acmeLink = screen.getByRole('link', { name: 'C0001' });
      expect(acmeLink).toHaveAttribute('href', `${ROUTES.CUSTOMERS}/C0001`);
      expect(screen.getByText('PHP 12,500.50')).toBeInTheDocument();
      expect(screen.getByText('2026-11-20')).toBeInTheDocument();
      expect(screen.getByText('ADD system 2026-12-01 09:00 AM')).toBeInTheDocument();
      expect(screen.getByText('Beta Hardware')).toBeInTheDocument();
      expect(screen.getByText('PHP 3,200.00')).toBeInTheDocument();
      expect(screen.getByText('Zero Spend Co')).toBeInTheDocument();
      expect(screen.getByText('—')).toBeInTheDocument();

      assertNoMutationButtons(container);
    });

    it('filters by custno and custname, updates KPI totals, supports sorting, Clear, and empty state', async () => {
      const user = userEvent.setup();
      const { container } = render(
        <MemoryRouter>
          <CustomerSalesReportPage />
        </MemoryRouter>
      );

      expect(await screen.findByText('Acme Trading')).toBeInTheDocument();

      const searchInput = screen.getByLabelText('Search customer sales');

      await user.type(searchInput, 'c0002');
      expect(screen.getByText('Beta Hardware')).toBeInTheDocument();
      expect(screen.queryByText('Acme Trading')).not.toBeInTheDocument();
      expect(screen.getAllByText('PHP 3,200.00').length).toBeGreaterThanOrEqual(
        2
      );

      await user.click(screen.getByRole('button', { name: 'Clear' }));
      expect(screen.getByText('Acme Trading')).toBeInTheDocument();
      expect(screen.getByText('Beta Hardware')).toBeInTheDocument();

      await user.type(searchInput, 'acme');
      expect(screen.getByText('Acme Trading')).toBeInTheDocument();
      expect(screen.queryByText('Beta Hardware')).not.toBeInTheDocument();

      await user.clear(searchInput);
      await user.type(searchInput, 'NO_MATCHING_CUST');
      expect(screen.getByText('No customer sales found')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Clear search' }));
      expect(screen.getByText('Acme Trading')).toBeInTheDocument();

      await user.click(
        screen.getByRole('button', { name: 'Sort by Customer No' })
      );
      let dataRows = screen.getAllByRole('row').slice(1);
      expect(dataRows[0]).toHaveTextContent('C0001');
      expect(dataRows[2]).toHaveTextContent('C0003');

      await user.click(
        screen.getByRole('button', { name: 'Sort by Customer No' })
      );
      dataRows = screen.getAllByRole('row').slice(1);
      expect(dataRows[0]).toHaveTextContent('C0003');
      expect(dataRows[2]).toHaveTextContent('C0001');

      assertNoMutationButtons(container);
    });

    it('exports customer sales CSV and recovers from errors via Retry', async () => {
      const user = userEvent.setup();
      csvSpies = setupCsvDownloadSpies();

      getCustomerSalesSummaryMock.mockResolvedValueOnce({
        data: null,
        error: new Error('Summary view failed'),
      });

      const { container } = render(
        <MemoryRouter>
          <CustomerSalesReportPage />
        </MemoryRouter>
      );

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Summary view failed');
      assertNoMutationButtons(container);

      getCustomerSalesSummaryMock.mockResolvedValueOnce({
        data: SAMPLE_CUSTOMER_SALES,
        error: null,
      });

      await user.click(within(alert).getByRole('button', { name: 'Retry' }));
      expect(await screen.findByText('Acme Trading')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Export CSV' }));
      expect(csvSpies.createObjectURLSpy).toHaveBeenCalledTimes(1);
      expect(csvSpies.anchorClickSpy).toHaveBeenCalledTimes(1);
      expect(csvSpies.revokeObjectURLSpy).toHaveBeenCalledWith(
        'blob:mock-report-csv'
      );
      assertNoMutationButtons(container);
    });
  });

  describe('TopCustomersReportPage', () => {
    it('fetches top 10 customers, displays #1-#10 ranks, progress bars, KPI cards, CSV export, and zero mutation buttons', async () => {
      const user = userEvent.setup();
      csvSpies = setupCsvDownloadSpies();

      const shuffled = [...SAMPLE_TOP_CUSTOMERS].reverse();
      getTopCustomersMock.mockResolvedValueOnce({
        data: shuffled,
        error: null,
      });

      const { container } = render(
        <MemoryRouter>
          <TopCustomersReportPage />
        </MemoryRouter>
      );

      expect(
        screen.getByRole('heading', { name: /^Top Customers Report$/i })
      ).toBeInTheDocument();
      expect(within(container).queryAllByRole('button')).toHaveLength(0);

      expect(
        await screen.findByRole('link', { name: 'C0001' })
      ).toBeInTheDocument();
      expect(getTopCustomersMock).toHaveBeenCalledWith(10);

      const rows = screen.getAllByRole('row').slice(1);
      expect(rows).toHaveLength(10);
      expect(rows[0]).toHaveTextContent('#1');
      expect(rows[0]).toHaveTextContent('C0001');
      expect(rows[0]).toHaveTextContent('Top Customer 1');
      expect(rows[0]).toHaveTextContent('PHP 10,000.00');
      expect(rows[9]).toHaveTextContent('#10');
      expect(rows[9]).toHaveTextContent('C0010');
      expect(rows[9]).toHaveTextContent('PHP 1,000.00');

      const bars = screen.getAllByRole('progressbar');
      expect(bars).toHaveLength(10);
      expect(bars[0]).toHaveAttribute('aria-valuenow', '100');
      expect(bars[9]).toHaveAttribute('aria-valuenow', '10');

      expect(screen.getByText('Ranked Customers')).toBeInTheDocument();
      expect(screen.getByText('Top Customer Spend')).toBeInTheDocument();
      expect(screen.getByText('Combined Top Spend')).toBeInTheDocument();
      expect(screen.getByText('PHP 55,000.00')).toBeInTheDocument();

      expect(screen.getByRole('link', { name: 'C0001' })).toHaveAttribute(
        'href',
        `${ROUTES.CUSTOMERS}/C0001`
      );

      await user.click(screen.getByRole('button', { name: 'Export CSV' }));
      expect(csvSpies.createObjectURLSpy).toHaveBeenCalledTimes(1);
      expect(csvSpies.anchorClickSpy).toHaveBeenCalledTimes(1);

      assertNoMutationButtons(container);
    });

    it('renders empty state and error Retry recovery with zero mutation buttons', async () => {
      const user = userEvent.setup();
      getTopCustomersMock.mockResolvedValueOnce({
        data: null,
        error: new Error('Leaderboard unavailable'),
      });

      const { container } = render(
        <MemoryRouter>
          <TopCustomersReportPage />
        </MemoryRouter>
      );

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Leaderboard unavailable');
      assertNoMutationButtons(container);

      getTopCustomersMock.mockResolvedValueOnce({
        data: [],
        error: null,
      });

      await user.click(within(alert).getByRole('button', { name: 'Retry' }));
      expect(
        await screen.findByText('No top customers found')
      ).toBeInTheDocument();
      assertNoMutationButtons(container);
    });
  });

  describe('ProductRevenueReportPage', () => {
    it('renders loading state with zero buttons, then renders product revenue metrics, KPIs, and zero mutation buttons', async () => {
      let resolveRevenue;
      getProductRevenueMock.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRevenue = resolve;
          })
      );

      const { container } = render(<ProductRevenueReportPage />);

      expect(
        screen.getByRole('heading', { name: /^Product Revenue Report$/i })
      ).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(
        /Loading product revenue\.\.\./i
      );
      expect(within(container).queryAllByRole('button')).toHaveLength(0);

      resolveRevenue({ data: SAMPLE_PRODUCT_REVENUE, error: null });

      expect(await screen.findByText('Steel Pipe 1in')).toBeInTheDocument();
      expect(getProductRevenueMock).toHaveBeenCalledTimes(1);

      expect(screen.getByText('Total Products')).toBeInTheDocument();
      expect(screen.getByText('Total Units Sold')).toBeInTheDocument();
      expect(screen.getByText('Grand Total Revenue')).toBeInTheDocument();
      expect(screen.getByText('55')).toBeInTheDocument();
      expect(screen.getByText('PHP 11,305.00')).toBeInTheDocument();

      expect(screen.getByText('PC0001')).toBeInTheDocument();
      expect(screen.getByText('mtr')).toBeInTheDocument();
      expect(screen.getByText('PHP 250.75')).toBeInTheDocument();
      expect(screen.getByText('PHP 10,030.00')).toBeInTheDocument();

      expect(screen.getByText('Brass Valve')).toBeInTheDocument();
      expect(screen.getByText('—')).toBeInTheDocument();
      expect(screen.getByText('PHP 0.00')).toBeInTheDocument();

      assertNoMutationButtons(container);
    });

    it('filters by prodcode and description, sorts columns, exports CSV, and recovers via Retry', async () => {
      const user = userEvent.setup();
      csvSpies = setupCsvDownloadSpies();

      getProductRevenueMock.mockResolvedValueOnce({
        data: null,
        error: new Error('Product revenue failed'),
      });

      const { container } = render(<ProductRevenueReportPage />);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Product revenue failed');
      assertNoMutationButtons(container);

      getProductRevenueMock.mockResolvedValueOnce({
        data: SAMPLE_PRODUCT_REVENUE,
        error: null,
      });

      await user.click(within(alert).getByRole('button', { name: 'Retry' }));
      expect(await screen.findByText('Steel Pipe 1in')).toBeInTheDocument();

      const searchInput = screen.getByLabelText('Search product revenue');

      await user.type(searchInput, 'pc0003');
      expect(screen.getByText('Copper Elbow')).toBeInTheDocument();
      expect(screen.queryByText('Steel Pipe 1in')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Clear' }));
      expect(screen.getByText('Steel Pipe 1in')).toBeInTheDocument();

      await user.type(searchInput, 'brass');
      expect(screen.getByText('Brass Valve')).toBeInTheDocument();
      expect(screen.queryByText('Copper Elbow')).not.toBeInTheDocument();

      await user.clear(searchInput);
      await user.type(searchInput, 'MISSING_SKU');
      expect(screen.getByText('No products found')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Clear search' }));
      expect(screen.getByText('Steel Pipe 1in')).toBeInTheDocument();

      await user.click(
        screen.getByRole('button', { name: 'Sort by Product Code' })
      );
      let rows = screen.getAllByRole('row').slice(1);
      expect(rows[0]).toHaveTextContent('PC0001');
      expect(rows[2]).toHaveTextContent('PC0003');

      await user.click(
        screen.getByRole('button', { name: 'Sort by Product Code' })
      );
      rows = screen.getAllByRole('row').slice(1);
      expect(rows[0]).toHaveTextContent('PC0003');
      expect(rows[2]).toHaveTextContent('PC0001');

      await user.click(screen.getByRole('button', { name: 'Export CSV' }));
      expect(csvSpies.createObjectURLSpy).toHaveBeenCalledTimes(1);
      expect(csvSpies.anchorClickSpy).toHaveBeenCalledTimes(1);

      assertNoMutationButtons(container);
    });
  });
});
