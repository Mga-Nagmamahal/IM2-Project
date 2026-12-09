import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import {
  RECORD_STATUS,
  RIGHTS,
  ROUTES,
  USER_TYPES,
} from '../constants/cmsContract';

const {
  useAuthMock,
  listCustomersMock,
  createCustomerMock,
  updateCustomerMock,
  softDeleteCustomerMock,
  restoreCustomerMock,
} = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  listCustomersMock: vi.fn(),
  createCustomerMock: vi.fn(),
  updateCustomerMock: vi.fn(),
  softDeleteCustomerMock: vi.fn(),
  restoreCustomerMock: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

vi.mock('../services/customerService', () => ({
  listCustomers: listCustomersMock,
  createCustomer: createCustomerMock,
  updateCustomer: updateCustomerMock,
  softDeleteCustomer: softDeleteCustomerMock,
  restoreCustomer: restoreCustomerMock,
}));

import CustomerListPage from '../pages/CustomerListPage.jsx';

const SAMPLE_CUSTOMERS = [
  {
    custno: 'C0001',
    custname: 'Acme Trading',
    address: '123 Rizal Ave, Manila',
    payterm: '30D',
    record_status: RECORD_STATUS.ACTIVE,
    stamp: 'ADD admin 2026-12-01 09:00 AM',
  },
  {
    custno: 'C0002',
    custname: 'Beacon Supply',
    address: '456 Ayala Blvd, Makati',
    payterms: 'COD',
    record_status: RECORD_STATUS.ACTIVE,
    stamp: 'EDIT admin 2026-12-02 02:15 PM',
  },
];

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

function renderCustomerList(props = {}) {
  return render(
    <MemoryRouter>
      <CustomerListPage searchDebounceMs={0} {...props} />
    </MemoryRouter>
  );
}

describe('PR #20 CustomerListPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setAuthState({
      userType: USER_TYPES.ADMIN,
      allowedRights: [
        RIGHTS.CUST_VIEW,
        RIGHTS.CUST_ADD,
        RIGHTS.CUST_EDIT,
        RIGHTS.CUST_DEL,
        RIGHTS.ADM_USER,
      ],
    });
    listCustomersMock.mockResolvedValue({
      data: SAMPLE_CUSTOMERS,
      count: SAMPLE_CUSTOMERS.length,
      error: null,
    });
  });

  it('shows loading state then renders customer rows including contract payterm and alias payterms', async () => {
    let resolveFetch;
    listCustomersMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        })
    );

    renderCustomerList();

    expect(screen.getByRole('status')).toHaveTextContent(
      /Loading customers\.\.\./i
    );

    resolveFetch({
      data: SAMPLE_CUSTOMERS,
      count: SAMPLE_CUSTOMERS.length,
      error: null,
    });

    const table = await screen.findByRole('table');
    expect(within(table).getByText('Acme Trading')).toBeInTheDocument();
    expect(within(table).getByText('C0001')).toBeInTheDocument();
    expect(within(table).getByText('123 Rizal Ave, Manila')).toBeInTheDocument();
    expect(within(table).getByText('30D')).toBeInTheDocument();

    expect(within(table).getByText('Beacon Supply')).toBeInTheDocument();
    expect(within(table).getByText('C0002')).toBeInTheDocument();
    expect(within(table).getByText('456 Ayala Blvd, Makati')).toBeInTheDocument();
    expect(within(table).getByText('COD')).toBeInTheDocument();

    expect(listCustomersMock).toHaveBeenCalledWith({
      search: '',
      status: RECORD_STATUS.ACTIVE,
      payterm: '',
      page: 1,
      pageSize: 20,
      sortBy: 'custno',
      ascending: true,
    });

    const viewLinks = screen.getAllByRole('link', { name: 'View' });
    expect(viewLinks).toHaveLength(2);
    expect(viewLinks[0]).toHaveAttribute('href', `${ROUTES.CUSTOMERS}/C0001`);
    expect(viewLinks[1]).toHaveAttribute('href', `${ROUTES.CUSTOMERS}/C0002`);
  });

  it('filters by search input and payment term and resets page to 1', async () => {
    const user = userEvent.setup();
    listCustomersMock.mockResolvedValue({
      data: SAMPLE_CUSTOMERS,
      count: 45,
      error: null,
    });

    renderCustomerList({ pageSize: 20 });
    await screen.findByText('Acme Trading');

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => {
      expect(listCustomersMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2 })
      );
    });

    const searchInput = screen.getByRole('searchbox', {
      name: /Search customers/i,
    });
    await user.type(searchInput, 'Acme');

    await waitFor(() => {
      expect(listCustomersMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          search: 'Acme',
          page: 1,
        })
      );
    });

    const paytermSelect = screen.getByRole('combobox', {
      name: /Filter by payment term/i,
    });
    await user.selectOptions(paytermSelect, '45D');

    await waitFor(() => {
      expect(listCustomersMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          search: 'Acme',
          payterm: '45D',
          page: 1,
        })
      );
    });
  });

  it('switches status tabs for ADMIN and hides status/stamp columns for standard USER', async () => {
    const user = userEvent.setup();
    const { unmount } = renderCustomerList();

    await screen.findByText('Acme Trading');
    expect(screen.getByText('ADD admin 2026-12-01 09:00 AM')).toBeInTheDocument();
    expect(
      screen.getByRole('tablist', { name: /Customer status filter/i })
    ).toBeInTheDocument();

    listCustomersMock.mockResolvedValueOnce({
      data: [INACTIVE_CUSTOMER],
      count: 1,
      error: null,
    });

    await user.click(screen.getByRole('tab', { name: 'Inactive' }));

    await waitFor(() => {
      expect(listCustomersMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          status: RECORD_STATUS.INACTIVE,
          page: 1,
        })
      );
    });
    expect(await screen.findByText('Closed Corp')).toBeInTheDocument();
    expect(screen.getByText('INACTIVE')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'All' }));
    await waitFor(() => {
      expect(listCustomersMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          status: 'ALL',
          page: 1,
        })
      );
    });
    unmount();

    // Standard USER without deleted-view access
    setAuthState({
      userType: USER_TYPES.USER,
      allowedRights: [RIGHTS.CUST_VIEW],
    });

    renderCustomerList();
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Acme Trading')).toBeInTheDocument();

    expect(
      screen.queryByRole('tablist', { name: /Customer status filter/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('ADD admin 2026-12-01 09:00 AM')
    ).not.toBeInTheDocument();
    expect(within(table).queryByText('Status')).not.toBeInTheDocument();
    expect(within(table).queryByText('Audit Stamp')).not.toBeInTheDocument();
  });

  it('paginates forward and backward with disabled boundary buttons', async () => {
    const user = userEvent.setup();
    listCustomersMock.mockResolvedValue({
      data: SAMPLE_CUSTOMERS,
      count: 45,
      error: null,
    });

    renderCustomerList({ pageSize: 20 });
    await screen.findByText('Acme Trading');

    expect(screen.getByText(/Page 1 of 3/i)).toBeInTheDocument();
    const prevButton = screen.getByRole('button', { name: 'Previous' });
    const nextButton = screen.getByRole('button', { name: 'Next' });

    expect(prevButton).toBeDisabled();
    expect(nextButton).toBeEnabled();

    await user.click(nextButton);
    await waitFor(() => {
      expect(listCustomersMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2, pageSize: 20 })
      );
    });
    expect(screen.getByText(/Page 2 of 3/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => {
      expect(listCustomersMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 3, pageSize: 20 })
      );
    });
    expect(screen.getByText(/Page 3 of 3/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Previous' }));
    await waitFor(() => {
      expect(listCustomersMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2, pageSize: 20 })
      );
    });
  });

  it('renders empty state with filter reset and inline error banner with retry', async () => {
    const user = userEvent.setup();
    listCustomersMock.mockResolvedValueOnce({
      data: [],
      count: 0,
      error: null,
    });

    renderCustomerList();

    expect(await screen.findByText(/No customers found/i)).toBeInTheDocument();

    // Apply a filter so Clear filters button appears on empty state
    listCustomersMock.mockResolvedValueOnce({
      data: [],
      count: 0,
      error: null,
    });
    await user.selectOptions(
      screen.getByRole('combobox', { name: /Filter by payment term/i }),
      '30D'
    );
    const clearFiltersBtn = await screen.findByRole('button', {
      name: /Clear filters/i,
    });

    listCustomersMock.mockResolvedValueOnce({
      data: SAMPLE_CUSTOMERS,
      count: 2,
      error: null,
    });
    await user.click(clearFiltersBtn);
    expect(await screen.findByText('Acme Trading')).toBeInTheDocument();

    // Error state & Retry
    listCustomersMock.mockResolvedValueOnce({
      data: null,
      count: 0,
      error: new Error('Database connection failed'),
    });
    await user.click(screen.getByRole('tab', { name: 'Inactive' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Database connection failed');

    listCustomersMock.mockResolvedValueOnce({
      data: [INACTIVE_CUSTOMER],
      count: 1,
      error: null,
    });
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Closed Corp')).toBeInTheDocument();
  });

  it('gates Add, Edit, Delete, and Restore actions by RBAC rights without flashing 403 alerts', async () => {
    const user = userEvent.setup();

    // 1. View-only USER
    setAuthState({
      userType: USER_TYPES.USER,
      allowedRights: [RIGHTS.CUST_VIEW],
    });
    const viewOnly = renderCustomerList();
    await viewOnly.findByText('Acme Trading');

    expect(
      viewOnly.queryByRole('button', { name: /Add Customer/i })
    ).not.toBeInTheDocument();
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

    // 2. CUST_ADD only
    const onAddCustomer = vi.fn();
    setAuthState({
      userType: USER_TYPES.USER,
      allowedRights: [RIGHTS.CUST_VIEW, RIGHTS.CUST_ADD],
    });
    const addOnly = renderCustomerList({ onAddCustomer });
    await addOnly.findByText('Acme Trading');

    await user.click(addOnly.getByRole('button', { name: 'Add Customer' }));
    expect(onAddCustomer).toHaveBeenCalledTimes(1);
    expect(
      addOnly.queryByRole('button', { name: /Edit/i })
    ).not.toBeInTheDocument();
    expect(
      addOnly.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
    addOnly.unmount();

    // 3. CUST_EDIT only
    const onEditCustomer = vi.fn();
    setAuthState({
      userType: USER_TYPES.USER,
      allowedRights: [RIGHTS.CUST_VIEW, RIGHTS.CUST_EDIT],
    });
    const editOnly = renderCustomerList({ onEditCustomer });
    await editOnly.findByText('Acme Trading');

    await user.click(editOnly.getByRole('button', { name: 'Edit Acme Trading' }));
    expect(onEditCustomer).toHaveBeenCalledWith(SAMPLE_CUSTOMERS[0]);
    expect(
      editOnly.queryByRole('button', { name: 'Add Customer' })
    ).not.toBeInTheDocument();
    expect(
      editOnly.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
    editOnly.unmount();

    // 4. CUST_DEL only
    const onDeleteCustomer = vi.fn();
    setAuthState({
      userType: USER_TYPES.USER,
      allowedRights: [RIGHTS.CUST_VIEW, RIGHTS.CUST_DEL],
    });
    const delOnly = renderCustomerList({ onDeleteCustomer });
    await delOnly.findByText('Acme Trading');

    await user.click(
      delOnly.getByRole('button', { name: 'Delete Acme Trading' })
    );
    expect(onDeleteCustomer).toHaveBeenCalledWith(SAMPLE_CUSTOMERS[0]);
    expect(
      delOnly.queryByRole('button', { name: 'Add Customer' })
    ).not.toBeInTheDocument();
    expect(
      delOnly.queryByRole('button', { name: /Edit/i })
    ).not.toBeInTheDocument();
    delOnly.unmount();

    // 5. SUPERADMIN sees Add, Edit, Delete (active) and Restore (inactive) even if hasRight returns false
    const onRestoreCustomer = vi.fn();
    setAuthState({
      userType: USER_TYPES.SUPERADMIN,
      isSuperAdmin: true,
      allowedRights: [],
    });
    listCustomersMock.mockResolvedValue({
      data: [SAMPLE_CUSTOMERS[0], INACTIVE_CUSTOMER],
      count: 2,
      error: null,
    });
    const superView = renderCustomerList({ onRestoreCustomer });
    await superView.findByText('Closed Corp');

    expect(
      superView.getByRole('button', { name: 'Add Customer' })
    ).toBeInTheDocument();
    expect(
      superView.getByRole('button', { name: 'Edit Acme Trading' })
    ).toBeInTheDocument();
    expect(
      superView.getByRole('button', { name: 'Delete Acme Trading' })
    ).toBeInTheDocument();
    expect(
      superView.queryByRole('button', { name: 'Delete Closed Corp' })
    ).not.toBeInTheDocument();

    await user.click(
      superView.getByRole('button', { name: 'Restore Closed Corp' })
    );
    expect(onRestoreCustomer).toHaveBeenCalledWith(INACTIVE_CUSTOMER);
  });
});
