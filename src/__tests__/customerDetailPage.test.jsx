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
} = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  getCustomerByIdMock: vi.fn(),
  createCustomerMock: vi.fn(),
  updateCustomerMock: vi.fn(),
  softDeleteCustomerMock: vi.fn(),
  restoreCustomerMock: vi.fn(),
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

import CustomerDetailPage from '../pages/CustomerDetailPage.jsx';

const ACTIVE_CUSTOMER = {
  custno: 'C0001',
  custname: 'Acme Trading',
  address: '123 Rizal Ave, Manila',
  payterm: '30D',
  record_status: RECORD_STATUS.ACTIVE,
  stamp: 'ADD admin 2026-12-01 09:00 AM',
};

const PAYTERMS_ALIAS_CUSTOMER = {
  custno: 'C0002',
  custname: 'Beacon Supply',
  address: '456 Ayala Blvd, Makati',
  payterms: 'COD',
  record_status: RECORD_STATUS.ACTIVE,
  stamp: 'EDIT admin 2026-12-02 02:15 PM',
};

const INACTIVE_CUSTOMER = {
  custno: 'C0099',
  custname: 'Closed Corp',
  address: '789 Taft Ave, Pasay',
  payterm: '45D',
  record_status: RECORD_STATUS.INACTIVE,
  stamp: 'DELETE admin 2026-12-03 04:30 PM',
};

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
  });

  it('shows loading state then renders valid customer details and Back to Customers link', async () => {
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
    expect(screen.getAllByText(RECORD_STATUS.ACTIVE).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('ADD admin 2026-12-01 09:00 AM')).toBeInTheDocument();

    const backLink = screen.getByRole('link', { name: /Back to Customers/i });
    expect(backLink).toHaveAttribute('href', ROUTES.CUSTOMERS);
  });

  it('supports :id route parameter and payterms alias', async () => {
    getCustomerByIdMock.mockResolvedValueOnce({
      data: PAYTERMS_ALIAS_CUSTOMER,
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

    // 1. View-only USER: no action buttons and no 403 alert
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
    viewOnly.unmount();

    // 2. CUST_EDIT only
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

    // 3. CUST_DEL only on ACTIVE customer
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

    // 4. ADMIN with ADM_USER on INACTIVE customer sees INACTIVE badge + Restore (no Delete)
    const onRestoreCustomer = vi.fn();
    setAuthState({
      userType: USER_TYPES.ADMIN,
      allowedRights: [RIGHTS.CUST_VIEW, RIGHTS.ADM_USER],
    });
    getCustomerByIdMock.mockResolvedValueOnce({
      data: INACTIVE_CUSTOMER,
      count: 1,
      error: null,
    });
    const adminRestore = renderCustomerDetail({
      initialEntry: `${ROUTES.CUSTOMERS}/C0099`,
      props: { onRestoreCustomer },
    });
    await adminRestore.findByRole('heading', { name: 'Closed Corp' });

    expect(
      adminRestore.getAllByText(RECORD_STATUS.INACTIVE).length
    ).toBeGreaterThanOrEqual(1);
    await user.click(
      adminRestore.getByRole('button', { name: 'Restore Closed Corp' })
    );
    expect(onRestoreCustomer).toHaveBeenCalledWith(INACTIVE_CUSTOMER);
    expect(
      adminRestore.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
    expect(
      adminRestore.queryByRole('button', { name: /Edit/i })
    ).not.toBeInTheDocument();
    adminRestore.unmount();

    // 5. SUPERADMIN bypasses right checks on ACTIVE and INACTIVE customers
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
      data: INACTIVE_CUSTOMER,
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
});
