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
  getCustomerByIdMock,
  createCustomerMock,
  updateCustomerMock,
  softDeleteCustomerMock,
  restoreCustomerMock,
  getRecordAuditHistoryMock,
  getSalesByCustomerMock,
  getSalesDetailMock,
} = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  getCustomerByIdMock: vi.fn(),
  createCustomerMock: vi.fn(),
  updateCustomerMock: vi.fn(),
  softDeleteCustomerMock: vi.fn(),
  restoreCustomerMock: vi.fn(),
  getRecordAuditHistoryMock: vi.fn(),
  getSalesByCustomerMock: vi.fn(),
  getSalesDetailMock: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

vi.mock('../services/customerService', () => ({
  getCustomerById: getCustomerByIdMock,
  createCustomer: createCustomerMock,
  updateCustomer: updateCustomerMock,
  softDeleteCustomer: softDeleteCustomerMock,
  restoreCustomer: restoreCustomerMock,
}));

vi.mock('../services/auditLogService', () => ({
  getRecordAuditHistory: getRecordAuditHistoryMock,
}));

vi.mock('../services/salesService', () => ({
  getSalesByCustomer: getSalesByCustomerMock,
  getSalesDetail: getSalesDetailMock,
}));

import CustomerDetailPage from '../pages/CustomerDetailPage.jsx';

const ACTIVE_CUSTOMER = {
  custno: 'C0001',
  custname: 'Acme Trading',
  address: '123 Rizal Ave, Manila',
  payterm: '30D',
  is_deleted: false,
  stamp: 'ADD admin 2026-12-01 09:00 AM',
};

const SECOND_CUSTOMER = {
  custno: 'C0002',
  custname: 'Beacon Supply',
  address: '456 Ayala Blvd, Makati',
  payterm: 'COD',
  is_deleted: false,
  stamp: 'EDIT admin 2026-12-02 02:15 PM',
};

const DELETED_CUSTOMER = {
  custno: 'C0099',
  custname: 'Closed Corp',
  address: '789 Taft Ave, Pasay',
  payterm: '45D',
  is_deleted: true,
  stamp: 'DELETE admin 2026-12-03 04:30 PM',
};

const SAMPLE_AUDIT_HISTORY = [
  {
    audit_id: 12,
    table_name: 'customer',
    action: 'EDIT',
    record_key: 'C0001',
    old_values: { custname: 'Acme Old', payterm: 'COD' },
    new_values: { custname: 'Acme Trading', payterm: '30D' },
    action_by: 'admin',
    action_at: '2026-12-01T01:00:00.000Z',
  },
];

function setAuthState({
  userType = USER_TYPES.ADMIN,
  isSuperAdmin = false,
  allowedRights = [],
} = {}) {
  const rightSet = new Set(allowedRights);
  useAuthMock.mockReturnValue({
    loading: false,
    isSuperAdmin,
    profile: {
      userId: 'user-1',
      email: 'staff@hope.com',
      user_type: userType,
      record_status: RECORD_STATUS.ACTIVE,
    },
    hasRight: (code) => rightSet.has(code),
  });
}

function renderCustomerDetail({
  initialEntry = `${ROUTES.CUSTOMERS}/C0001`,
  routePath = ROUTES.CUSTOMER_DETAIL,
  props = {},
} = {}) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path={routePath}
          element={<CustomerDetailPage {...props} />}
        />
      </Routes>
    </MemoryRouter>
  );
}

describe('PR #21 CustomerDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setAuthState({
      userType: USER_TYPES.ADMIN,
      allowedRights: [
        RIGHTS.CUST_VIEW,
        RIGHTS.CUST_EDIT,
        RIGHTS.CUST_DEL,
        RIGHTS.ADM_USER,
      ],
    });
    getCustomerByIdMock.mockResolvedValue({
      data: ACTIVE_CUSTOMER,
      count: 1,
      error: null,
    });
    getRecordAuditHistoryMock.mockResolvedValue({
      data: SAMPLE_AUDIT_HISTORY,
      count: SAMPLE_AUDIT_HISTORY.length,
      error: null,
    });
    getSalesByCustomerMock.mockResolvedValue({
      data: [
        {
          transno: 'TR000001',
          salesdate: '2010-06-27',
          custno: 'C0001',
          empno: '00005',
          stamp: 'ADD system 2026-12-01 09:00 AM',
        },
      ],
      count: 1,
      error: null,
    });
    getSalesDetailMock.mockResolvedValue({
      data: {
        transno: 'TR000001',
        salesdate: '2010-06-27',
        custno: 'C0001',
        empno: '00005',
        stamp: 'ADD system 2026-12-01 09:00 AM',
        items: [],
        invoiceTotal: 0,
      },
      count: 0,
      error: null,
    });
  });

  it('shows loading state then renders valid customer details, stamp, audit history, and Back to Customers link', async () => {
    let resolveFetch;
    getCustomerByIdMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        })
    );

    renderCustomerDetail();

    expect(screen.getByRole('status')).toHaveTextContent(
      /Loading customer details\.\.\./i
    );
    expect(
      screen.queryByRole('button', { name: /Edit/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Restore/i })
    ).not.toBeInTheDocument();

    resolveFetch({
      data: ACTIVE_CUSTOMER,
      count: 1,
      error: null,
    });

    expect(
      await screen.findByRole('heading', { name: 'Acme Trading' })
    ).toBeInTheDocument();
    expect(getCustomerByIdMock).toHaveBeenCalledWith('C0001');

    expect(screen.getAllByText('C0001').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Acme Trading').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('123 Rizal Ave, Manila')).toBeInTheDocument();
    expect(screen.getByText('30D')).toBeInTheDocument();
    expect(screen.getAllByText('Active').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('ADD admin 2026-12-01 09:00 AM')).toBeInTheDocument();

    expect(await screen.findByText('Audit Log History')).toBeInTheDocument();
    expect(getRecordAuditHistoryMock).toHaveBeenCalledWith('customer', 'C0001');
    expect(screen.getByText(/custname: Acme Old/i)).toBeInTheDocument();

    const backLink = screen.getByRole('link', { name: /Back to Customers/i });
    expect(backLink).toHaveAttribute('href', ROUTES.CUSTOMERS);
  });

  it('supports :id route parameter and lowercase payterm', async () => {
    getCustomerByIdMock.mockResolvedValueOnce({
      data: SECOND_CUSTOMER,
      count: 1,
      error: null,
    });

    renderCustomerDetail({
      initialEntry: '/customers/C0002',
      routePath: '/customers/:id',
    });

    expect(
      await screen.findByRole('heading', { name: 'Beacon Supply' })
    ).toBeInTheDocument();
    expect(getCustomerByIdMock).toHaveBeenCalledWith('C0002');
    expect(screen.getByText('456 Ayala Blvd, Makati')).toBeInTheDocument();
    expect(screen.getByText('COD')).toBeInTheDocument();
  });

  it('renders 404 not-found state when getCustomerById returns null data', async () => {
    getCustomerByIdMock.mockResolvedValueOnce({
      data: null,
      count: 0,
      error: null,
    });

    renderCustomerDetail({
      initialEntry: `${ROUTES.CUSTOMERS}/C9999`,
    });

    expect(
      await screen.findByRole('heading', { name: /Customer not found/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/404 Not Found/i)).toBeInTheDocument();
    expect(screen.getAllByText(/C9999/).length).toBeGreaterThanOrEqual(1);

    const backLinks = screen.getAllByRole('link', {
      name: /Back to Customers/i,
    });
    expect(backLinks.length).toBeGreaterThanOrEqual(1);
    backLinks.forEach((link) => {
      expect(link).toHaveAttribute('href', ROUTES.CUSTOMERS);
    });

    expect(
      screen.queryByRole('button', { name: /Edit/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Restore/i })
    ).not.toBeInTheDocument();
  });

  it('renders error alert with Retry recovery and handles rejected promises', async () => {
    const user = userEvent.setup();
    getCustomerByIdMock.mockResolvedValueOnce({
      data: null,
      count: 0,
      error: new Error('Database connection failed'),
    });

    renderCustomerDetail();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Database connection failed');

    getCustomerByIdMock.mockResolvedValueOnce({
      data: ACTIVE_CUSTOMER,
      count: 1,
      error: null,
    });
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));

    expect(
      await screen.findByRole('heading', { name: 'Acme Trading' })
    ).toBeInTheDocument();
    expect(getCustomerByIdMock).toHaveBeenCalledTimes(2);

    getCustomerByIdMock.mockRejectedValueOnce(new Error('Network timeout'));
    const rejectedView = renderCustomerDetail({
      initialEntry: `${ROUTES.CUSTOMERS}/C0003`,
    });
    const rejectedAlert = await rejectedView.findByRole('alert');
    expect(rejectedAlert).toHaveTextContent('Network timeout');
  });

  it('gates Edit, Delete, and Restore buttons by RBAC rights without flashing 403 alerts', async () => {
    const user = userEvent.setup();

    setAuthState({
      userType: USER_TYPES.USER,
      allowedRights: [RIGHTS.CUST_VIEW],
    });
    const viewOnly = renderCustomerDetail();
    await viewOnly.findByRole('heading', { name: 'Acme Trading' });

    expect(
      viewOnly.queryByRole('button', { name: /Edit/i })
    ).not.toBeInTheDocument();
    expect(
      viewOnly.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
    expect(
      viewOnly.queryByRole('button', { name: /Restore/i })
    ).not.toBeInTheDocument();
    expect(viewOnly.queryByRole('alert')).not.toBeInTheDocument();
    expect(viewOnly.queryByText('Audit Log History')).not.toBeInTheDocument();
    viewOnly.unmount();

    const onEditCustomer = vi.fn();
    setAuthState({
      userType: USER_TYPES.USER,
      allowedRights: [RIGHTS.CUST_VIEW, RIGHTS.CUST_EDIT],
    });
    const editOnly = renderCustomerDetail({ props: { onEditCustomer } });
    await editOnly.findByRole('heading', { name: 'Acme Trading' });

    await user.click(editOnly.getByRole('button', { name: 'Edit Acme Trading' }));
    expect(onEditCustomer).toHaveBeenCalledWith(ACTIVE_CUSTOMER);
    expect(
      editOnly.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
    expect(
      editOnly.queryByRole('button', { name: /Restore/i })
    ).not.toBeInTheDocument();
    editOnly.unmount();

    const onDeleteCustomer = vi.fn();
    setAuthState({
      userType: USER_TYPES.USER,
      allowedRights: [RIGHTS.CUST_VIEW, RIGHTS.CUST_DEL],
    });
    const delOnly = renderCustomerDetail({ props: { onDeleteCustomer } });
    await delOnly.findByRole('heading', { name: 'Acme Trading' });

    await user.click(
      delOnly.getByRole('button', { name: 'Delete Acme Trading' })
    );
    expect(onDeleteCustomer).toHaveBeenCalledWith(ACTIVE_CUSTOMER);
    expect(
      delOnly.queryByRole('button', { name: /Edit/i })
    ).not.toBeInTheDocument();
    expect(
      delOnly.queryByRole('button', { name: /Restore/i })
    ).not.toBeInTheDocument();
    delOnly.unmount();

    const onRestoreCustomer = vi.fn();
    setAuthState({
      userType: USER_TYPES.ADMIN,
      allowedRights: [RIGHTS.CUST_VIEW, RIGHTS.ADM_USER],
    });
    getCustomerByIdMock.mockResolvedValueOnce({
      data: DELETED_CUSTOMER,
      count: 1,
      error: null,
    });
    const adminRestore = renderCustomerDetail({
      initialEntry: `${ROUTES.CUSTOMERS}/C0099`,
      props: { onRestoreCustomer },
    });
    await adminRestore.findByRole('heading', { name: 'Closed Corp' });

    expect(adminRestore.getAllByText('Deleted').length).toBeGreaterThanOrEqual(
      1
    );
    await user.click(
      adminRestore.getByRole('button', { name: 'Restore Closed Corp' })
    );
    expect(onRestoreCustomer).toHaveBeenCalledWith(DELETED_CUSTOMER);
    expect(
      adminRestore.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
    expect(
      adminRestore.queryByRole('button', { name: /Edit/i })
    ).not.toBeInTheDocument();
    adminRestore.unmount();

    setAuthState({
      userType: USER_TYPES.SUPERADMIN,
      isSuperAdmin: true,
      allowedRights: [],
    });
    getCustomerByIdMock.mockResolvedValueOnce({
      data: ACTIVE_CUSTOMER,
      count: 1,
      error: null,
    });
    const superActive = renderCustomerDetail();
    await superActive.findByRole('heading', { name: 'Acme Trading' });

    expect(
      superActive.getByRole('button', { name: 'Edit Acme Trading' })
    ).toBeInTheDocument();
    expect(
      superActive.getByRole('button', { name: 'Delete Acme Trading' })
    ).toBeInTheDocument();
    expect(
      superActive.queryByRole('button', { name: /Restore/i })
    ).not.toBeInTheDocument();
    superActive.unmount();

    getCustomerByIdMock.mockResolvedValueOnce({
      data: DELETED_CUSTOMER,
      count: 1,
      error: null,
    });
    const superInactive = renderCustomerDetail({
      initialEntry: `${ROUTES.CUSTOMERS}/C0099`,
    });
    await superInactive.findByRole('heading', { name: 'Closed Corp' });

    expect(
      superInactive.getByRole('button', { name: 'Edit Closed Corp' })
    ).toBeInTheDocument();
    expect(
      superInactive.getByRole('button', { name: 'Restore Closed Corp' })
    ).toBeInTheDocument();
    expect(
      superInactive.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
  });

  it('embeds SalesHistoryPanel when user has SALES_VIEW right', async () => {
    setAuthState({
      userType: USER_TYPES.USER,
      allowedRights: [RIGHTS.CUST_VIEW, RIGHTS.SALES_VIEW],
    });

    renderCustomerDetail();

    expect(
      await screen.findByRole('heading', { name: /Sales History/i })
    ).toBeInTheDocument();
    expect(getSalesByCustomerMock).toHaveBeenCalledWith('C0001');
    expect(await screen.findByText('TR000001')).toBeInTheDocument();
  });
});
