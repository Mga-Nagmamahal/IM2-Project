import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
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
  getAllSalesMock,
  getSalesByCustomerMock,
  getSalesDetailMock,
  getCustomerByIdMock,
  getRecordAuditHistoryMock,
} = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  getAllSalesMock: vi.fn(),
  getSalesByCustomerMock: vi.fn(),
  getSalesDetailMock: vi.fn(),
  getCustomerByIdMock: vi.fn(),
  getRecordAuditHistoryMock: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

vi.mock('../services/salesService', () => ({
  getAllSales: getAllSalesMock,
  getSalesByCustomer: getSalesByCustomerMock,
  getSalesDetail: getSalesDetailMock,
}));

vi.mock('../services/customerService', () => ({
  getCustomerById: getCustomerByIdMock,
  softDeleteCustomer: vi.fn(),
  restoreCustomer: vi.fn(),
}));

vi.mock('../services/auditLogService', () => ({
  getRecordAuditHistory: getRecordAuditHistoryMock,
}));

import SalesDetailModal from '../components/SalesDetailModal.jsx';
import SalesHistoryPanel from '../components/SalesHistoryPanel.jsx';
import SalesPage from '../pages/SalesPage.jsx';
import CustomerDetailPage from '../pages/CustomerDetailPage.jsx';

const SAMPLE_CUSTOMER = {
  custno: 'C0001',
  custname: 'Acme Trading',
  address: '123 Rizal Ave, Manila',
  payterm: '30D',
  is_deleted: false,
  stamp: 'ADD admin 2026-12-01 09:00 AM',
};

const SAMPLE_SALES = [
  {
    transno: 'TR000124',
    salesdate: '2010-08-15',
    custno: 'C0001',
    empno: '00005',
    stamp: 'ADD system 2026-12-01 09:00 AM',
  },
  {
    transno: 'TR000090',
    salesdate: '2010-06-10',
    custno: 'C0002',
    empno: '00015',
    stamp: 'ADD system 2026-12-01 09:01 AM',
  },
];

const SAMPLE_DETAIL = {
  transno: 'TR000124',
  salesdate: '2010-08-15',
  custno: 'C0001',
  empno: '00005',
  stamp: 'ADD system 2026-12-01 09:00 AM',
  sale: SAMPLE_SALES[0],
  items: [
    {
      transno: 'TR000124',
      prodcode: 'PC0001',
      description: 'Desktop Computer',
      unit: 'pc',
      quantity: 2,
      unitprice: 454.54,
      effdate: '2010-07-12',
      priceSource: 'pricehist',
      subtotal: 909.08,
    },
    {
      transno: 'TR000124',
      prodcode: 'MD0001',
      description: 'Modem Adapter',
      unit: 'ea',
      quantity: 3.5,
      unitprice: 131.65,
      effdate: '2010-08-01',
      priceSource: 'pricehist',
      subtotal: 460.78,
    },
  ],
  invoiceTotal: 1369.86,
};

const MUTATION_BUTTON_NAME_PATTERN =
  /\b(add|edit|delete|create|remove|update|restore|save)\b/i;

function assertNoMutationButtons(container) {
  const buttons = within(container).queryAllByRole('button');
  for (const button of buttons) {
    const label = `${button.textContent || ''} ${button.getAttribute('aria-label') || ''}`;
    expect(label).not.toMatch(MUTATION_BUTTON_NAME_PATTERN);
  }
}

function setAuthState({
  userType = USER_TYPES.USER,
  isSuperAdmin = false,
  allowedRights = [RIGHTS.CUST_VIEW, RIGHTS.SALES_VIEW, RIGHTS.SD_VIEW],
} = {}) {
  const rightSet = new Set(allowedRights);
  useAuthMock.mockReturnValue({
    loading: false,
    isSuperAdmin,
    user: { id: 'user-1', email: 'staff@hope.com' },
    profile: {
      userId: 'user-1',
      username: 'staff_user',
      email: 'staff@hope.com',
      user_type: userType,
      record_status: RECORD_STATUS.ACTIVE,
    },
    hasRight: (code) => rightSet.has(code),
  });
}

describe('PR #31 Sales & Drilldown View-Only UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setAuthState();
    getAllSalesMock.mockResolvedValue({
      data: SAMPLE_SALES,
      count: SAMPLE_SALES.length,
      error: null,
    });
    getSalesByCustomerMock.mockResolvedValue({
      data: [SAMPLE_SALES[0]],
      count: 1,
      error: null,
    });
    getSalesDetailMock.mockResolvedValue({
      data: SAMPLE_DETAIL,
      count: SAMPLE_DETAIL.items.length,
      error: null,
    });
    getCustomerByIdMock.mockResolvedValue({
      data: SAMPLE_CUSTOMER,
      count: 1,
      error: null,
    });
    getRecordAuditHistoryMock.mockResolvedValue({
      data: [],
      count: 0,
      error: null,
    });
  });

  describe('Static source guardrails', () => {
    it('contains zero console.log, zero DB writes, and zero add/edit/delete button markup', () => {
      const viewOnlyFiles = [
        path.resolve(process.cwd(), 'src/pages/SalesPage.jsx'),
        path.resolve(process.cwd(), 'src/components/SalesHistoryPanel.jsx'),
        path.resolve(process.cwd(), 'src/components/SalesDetailModal.jsx'),
      ];

      for (const filePath of viewOnlyFiles) {
        const source = fs.readFileSync(filePath, 'utf8');
        expect(source).not.toMatch(/\bconsole\.log\b/);
        expect(source).not.toMatch(/\.insert\s*\(/);
        expect(source).not.toMatch(/\.update\s*\(/);
        expect(source).not.toMatch(/\.upsert\s*\(/);
        expect(source).not.toMatch(/\.delete\s*\(/);
        expect(source).not.toMatch(/<button[\s\S]*?\b(add|edit|delete|create|remove|restore)\b[\s\S]*?<\/button>/i);
      }
    });
  });

  describe('SalesDetailModal', () => {
    it('does not render when isOpen is false', () => {
      render(
        <SalesDetailModal
          isOpen={false}
          transno="TR000124"
          onClose={vi.fn()}
        />
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(getSalesDetailMock).not.toHaveBeenCalled();
    });

    it('renders loading state, transaction header, stamp (for ADMIN), line items, grand total, and ONLY a Close button', async () => {
      setAuthState({ userType: USER_TYPES.ADMIN });
      const user = userEvent.setup();
      let resolveDetail;
      getSalesDetailMock.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveDetail = resolve;
          })
      );
      const onClose = vi.fn();

      render(
        <SalesDetailModal
          isOpen
          transno="TR000124"
          sale={SAMPLE_SALES[0]}
          onClose={onClose}
        />
      );

      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByRole('status')).toHaveTextContent(
        /Loading sales details\.\.\./i
      );
      expect(within(dialog).getAllByRole('button')).toHaveLength(1);
      expect(
        within(dialog).getByRole('button', { name: 'Close' })
      ).toBeInTheDocument();

      resolveDetail({
        data: SAMPLE_DETAIL,
        count: 2,
        error: null,
      });

      expect(await within(dialog).findByText('Desktop Computer')).toBeInTheDocument();
      expect(getSalesDetailMock).toHaveBeenCalledWith('TR000124');

      expect(within(dialog).getAllByText('TR000124').length).toBeGreaterThanOrEqual(1);
      expect(within(dialog).getByText('2010-08-15')).toBeInTheDocument();
      expect(within(dialog).getByText('C0001')).toBeInTheDocument();
      expect(within(dialog).getByText('00005')).toBeInTheDocument();
      expect(within(dialog).getByText('ADD system 2026-12-01 09:00 AM')).toBeInTheDocument();

      expect(within(dialog).getByText('PC0001')).toBeInTheDocument();
      expect(within(dialog).getByText('pc')).toBeInTheDocument();
      expect(within(dialog).getByText('PHP 454.54')).toBeInTheDocument();
      expect(within(dialog).getByText('PHP 909.08')).toBeInTheDocument();

      expect(within(dialog).getByText('MD0001')).toBeInTheDocument();
      expect(within(dialog).getByText('Modem Adapter')).toBeInTheDocument();
      expect(within(dialog).getByText('ea')).toBeInTheDocument();
      expect(within(dialog).getByText('3.5')).toBeInTheDocument();
      expect(within(dialog).getByText('PHP 131.65')).toBeInTheDocument();
      expect(within(dialog).getByText('PHP 460.78')).toBeInTheDocument();

      expect(within(dialog).getByText('Grand Total')).toBeInTheDocument();
      expect(within(dialog).getByText('PHP 1,369.86')).toBeInTheDocument();

      const modalButtons = within(dialog).getAllByRole('button');
      expect(modalButtons).toHaveLength(1);
      expect(modalButtons[0]).toHaveTextContent('Close');
      assertNoMutationButtons(dialog);

      await user.click(modalButtons[0]);
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('hides Audit Stamp from USER in SalesDetailModal, SalesHistoryPanel, and SalesPage', async () => {
      setAuthState({ userType: USER_TYPES.USER });

      const modalView = render(
        <SalesDetailModal
          isOpen
          transno="TR000124"
          sale={SAMPLE_SALES[0]}
          onClose={vi.fn()}
        />
      );
      const dialog = await screen.findByRole('dialog');
      expect(
        await within(dialog).findByText('Desktop Computer')
      ).toBeInTheDocument();
      expect(within(dialog).queryByText('Audit Stamp')).not.toBeInTheDocument();
      expect(
        within(dialog).queryByText('ADD system 2026-12-01 09:00 AM')
      ).not.toBeInTheDocument();
      modalView.unmount();

      const panelView = render(<SalesHistoryPanel custno="C0001" />);
      expect(await screen.findByText('TR000124')).toBeInTheDocument();
      expect(screen.queryByText('Audit Stamp')).not.toBeInTheDocument();
      expect(
        screen.queryByText('ADD system 2026-12-01 09:00 AM')
      ).not.toBeInTheDocument();
      panelView.unmount();

      const pageView = render(
        <MemoryRouter>
          <SalesPage pageSize={1} searchDebounceMs={0} />
        </MemoryRouter>
      );
      expect(await screen.findByText('TR000124')).toBeInTheDocument();
      expect(screen.queryByText('Audit Stamp')).not.toBeInTheDocument();
      expect(
        screen.queryByText('ADD system 2026-12-01 09:00 AM')
      ).not.toBeInTheDocument();
      pageView.unmount();
    });

    it('renders error and empty item states with ONLY the Close button', async () => {
      getSalesDetailMock.mockResolvedValueOnce({
        data: null,
        count: 0,
        error: new Error('Unable to read salesdetail'),
      });

      const { rerender } = render(
        <SalesDetailModal isOpen transno="TR000124" onClose={vi.fn()} />
      );

      let dialog = screen.getByRole('dialog');
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'Unable to read salesdetail'
      );
      expect(within(dialog).getAllByRole('button')).toHaveLength(1);
      assertNoMutationButtons(dialog);

      getSalesDetailMock.mockResolvedValueOnce({
        data: {
          ...SAMPLE_SALES[0],
          sale: SAMPLE_SALES[0],
          items: [],
          invoiceTotal: 0,
        },
        count: 0,
        error: null,
      });

      rerender(
        <SalesDetailModal isOpen transno="TR000090" onClose={vi.fn()} />
      );

      dialog = screen.getByRole('dialog');
      expect(
        await within(dialog).findByText(
          'No line items recorded for this transaction.'
        )
      ).toBeInTheDocument();
      expect(within(dialog).getByText('Grand Total: PHP 0.00')).toBeInTheDocument();
      expect(within(dialog).getAllByRole('button')).toHaveLength(1);
    });
  });

  describe('SalesHistoryPanel and CustomerDetailPage wiring', () => {
    it('renders customer transactions, opens SalesDetailModal on View Items, and handles empty and error states', async () => {
      setAuthState({ userType: USER_TYPES.ADMIN });
      const user = userEvent.setup();
      render(<SalesHistoryPanel custno="C0001" />);

      expect(
        await screen.findByRole('button', { name: 'View Items for TR000124' })
      ).toBeInTheDocument();
      expect(getSalesByCustomerMock).toHaveBeenCalledWith('C0001');
      expect(screen.getByText('TR000124')).toBeInTheDocument();
      expect(screen.getByText('2010-08-15')).toBeInTheDocument();
      expect(screen.getByText('00005')).toBeInTheDocument();
      expect(screen.getByText('ADD system 2026-12-01 09:00 AM')).toBeInTheDocument();

      await user.click(
        screen.getByRole('button', { name: 'View Items for TR000124' })
      );

      const dialog = await screen.findByRole('dialog');
      expect(
        await within(dialog).findByText('Desktop Computer')
      ).toBeInTheDocument();
      expect(within(dialog).getByText('PHP 1,369.86')).toBeInTheDocument();
      assertNoMutationButtons(dialog);

      await user.click(within(dialog).getByRole('button', { name: 'Close' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });

      getSalesByCustomerMock.mockResolvedValueOnce({
        data: null,
        count: 0,
        error: new Error('Sales lookup failed'),
      });
      const { unmount } = render(<SalesHistoryPanel custno="C0002" />);
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Sales lookup failed');

      getSalesByCustomerMock.mockResolvedValueOnce({
        data: [],
        count: 0,
        error: null,
      });
      await user.click(within(alert).getByRole('button', { name: 'Retry' }));
      expect(await screen.findByText('No sales recorded')).toBeInTheDocument();
      unmount();
    });

    it('wires SalesHistoryPanel inside CustomerDetailPage and opens SalesDetailModal', async () => {
      const user = userEvent.setup();

      render(
        <MemoryRouter initialEntries={[`${ROUTES.CUSTOMERS}/C0001`]}>
          <Routes>
            <Route
              path={ROUTES.CUSTOMER_DETAIL}
              element={<CustomerDetailPage />}
            />
          </Routes>
        </MemoryRouter>
      );

      expect(
        await screen.findByRole('heading', { name: 'Acme Trading' })
      ).toBeInTheDocument();
      expect(
        await screen.findByRole('heading', { name: 'Sales History' })
      ).toBeInTheDocument();
      expect(
        await screen.findByRole('button', { name: 'View Items for TR000124' })
      ).toBeInTheDocument();

      await user.click(
        screen.getByRole('button', { name: 'View Items for TR000124' })
      );

      const dialog = await screen.findByRole('dialog');
      expect(
        await within(dialog).findByText('Desktop Computer')
      ).toBeInTheDocument();
      expect(within(dialog).getByText('PHP 1,369.86')).toBeInTheDocument();
    });
  });

  describe('SalesPage', () => {
    it('renders sales records, filters by search and customer number, paginates, and opens drilldown modal with zero mutation buttons', async () => {
      setAuthState({ userType: USER_TYPES.ADMIN });
      const user = userEvent.setup();

      const { container } = render(
        <MemoryRouter>
          <SalesPage pageSize={1} searchDebounceMs={0} />
        </MemoryRouter>
      );

      expect(
        await screen.findByRole('button', { name: 'View Details for TR000124' })
      ).toBeInTheDocument();
      expect(screen.getByText('TR000124')).toBeInTheDocument();
      expect(screen.getByText('2010-08-15')).toBeInTheDocument();
      expect(screen.getByText('C0001')).toBeInTheDocument();
      expect(screen.getByText('00005')).toBeInTheDocument();
      expect(screen.getByText('ADD system 2026-12-01 09:00 AM')).toBeInTheDocument();
      assertNoMutationButtons(container);

      getAllSalesMock.mockResolvedValueOnce({
        data: [SAMPLE_SALES[1]],
        count: 1,
        error: null,
      });
      await user.type(screen.getByLabelText('Search sales'), 'TR000090');

      await waitFor(() => {
        expect(getAllSalesMock).toHaveBeenLastCalledWith({
          search: 'TR000090',
          custno: '',
          page: 1,
          pageSize: 1,
        });
      });
      expect(await screen.findByText('TR000090')).toBeInTheDocument();

      getAllSalesMock.mockResolvedValueOnce({
        data: [SAMPLE_SALES[0]],
        count: 2,
        error: null,
      });
      await user.clear(screen.getByLabelText('Search sales'));
      await user.type(screen.getByLabelText('Filter by customer no'), 'C0001');

      await waitFor(() => {
        expect(getAllSalesMock).toHaveBeenLastCalledWith({
          search: '',
          custno: 'C0001',
          page: 1,
          pageSize: 1,
        });
      });

      getAllSalesMock.mockResolvedValueOnce({
        data: [SAMPLE_SALES[1]],
        count: 2,
        error: null,
      });
      await user.click(screen.getByRole('button', { name: 'Next' }));
      await waitFor(() => {
        expect(getAllSalesMock).toHaveBeenLastCalledWith({
          search: '',
          custno: 'C0001',
          page: 2,
          pageSize: 1,
        });
      });

      await user.click(screen.getByText('TR000090'));
      let dialog = await screen.findByRole('dialog');
      expect(getSalesDetailMock).toHaveBeenCalledWith('TR000090');
      assertNoMutationButtons(dialog);
      await user.click(within(dialog).getByRole('button', { name: 'Close' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });

      await user.click(
        screen.getByRole('button', { name: 'View Details for TR000090' })
      );
      dialog = await screen.findByRole('dialog');
      expect(
        await within(dialog).findByText('Desktop Computer')
      ).toBeInTheDocument();
      assertNoMutationButtons(container);
    });

    it('displays error alert with Retry recovery on SalesPage', async () => {
      const user = userEvent.setup();
      getAllSalesMock.mockResolvedValueOnce({
        data: null,
        count: 0,
        error: new Error('Unable to query sales'),
      });

      render(
        <MemoryRouter>
          <SalesPage searchDebounceMs={0} />
        </MemoryRouter>
      );

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Unable to query sales');

      getAllSalesMock.mockResolvedValueOnce({
        data: SAMPLE_SALES,
        count: 2,
        error: null,
      });
      await user.click(within(alert).getByRole('button', { name: 'Retry' }));
      expect(await screen.findByText('TR000124')).toBeInTheDocument();
    });
  });
});
