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
  listCustomersMock,
  getCustomerByIdMock,
  createCustomerMock,
  updateCustomerMock,
  softDeleteCustomerMock,
  restoreCustomerMock,
} = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  listCustomersMock: vi.fn(),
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
  listCustomers: listCustomersMock,
  getCustomerById: getCustomerByIdMock,
  createCustomer: createCustomerMock,
  updateCustomer: updateCustomerMock,
  softDeleteCustomer: softDeleteCustomerMock,
  restoreCustomer: restoreCustomerMock,
}));

import CustomerFormModal from '../components/customers/CustomerFormModal.jsx';
import CustomerListPage from '../pages/CustomerListPage.jsx';
import CustomerDetailPage from '../pages/CustomerDetailPage.jsx';

const ACTIVE_CUSTOMER = {
  custno: 'C0001',
  custname: 'Acme Trading',
  address: '123 Rizal Ave, Manila',
  payterm: '30D',
  record_status: RECORD_STATUS.ACTIVE,
  stamp: 'ADD jdoe_admin 2026-12-01 09:00 AM',
};

const PAYTERMS_ALIAS_CUSTOMER = {
  custno: 'C0002',
  custname: 'Beacon Supply',
  address: '456 Ayala Blvd, Makati',
  payterms: 'COD',
  record_status: RECORD_STATUS.ACTIVE,
  stamp: 'EDIT jdoe_admin 2026-12-02 02:15 PM',
};

const INACTIVE_CUSTOMER = {
  custno: 'C0099',
  custname: 'Closed Corp',
  address: '789 Taft Ave, Pasay',
  payterm: '45D',
  record_status: RECORD_STATUS.INACTIVE,
  stamp: 'DELETE jdoe_admin 2026-12-03 04:30 PM',
};

function setAuthState({
  userType = USER_TYPES.ADMIN,
  isSuperAdmin = false,
  allowedRights = [],
  username = 'jdoe_admin',
  email = 'jdoe@hope.com',
} = {}) {
  const rightSet = new Set(allowedRights);
  useAuthMock.mockReturnValue({
    loading: false,
    isSuperAdmin,
    user: { id: 'user-1', email },
    profile: {
      userId: 'user-1',
      username,
      email,
      user_type: userType,
      record_status: RECORD_STATUS.ACTIVE,
    },
    hasRight: (code) => rightSet.has(code),
  });
}

function renderListPage() {
  return render(
    <MemoryRouter>
      <CustomerListPage searchDebounceMs={0} />
    </MemoryRouter>
  );
}

function renderDetailPage(custno = 'C0001') {
  return render(
    <MemoryRouter initialEntries={[`${ROUTES.CUSTOMERS}/${custno}`]}>
      <Routes>
        <Route
          path={ROUTES.CUSTOMER_DETAIL}
          element={<CustomerDetailPage />}
        />
      </Routes>
    </MemoryRouter>
  );
}

describe('PR #22 Customer CRUD Modals & Soft-Delete / Restore', () => {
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
      data: [ACTIVE_CUSTOMER, PAYTERMS_ALIAS_CUSTOMER],
      count: 2,
      error: null,
    });
    getCustomerByIdMock.mockResolvedValue({
      data: ACTIVE_CUSTOMER,
      count: 1,
      error: null,
    });
  });

  it('submits Add Customer modal from CustomerListPage with actor username, loading state, and auto-refresh', async () => {
    const user = userEvent.setup();
    let resolveCreate;
    createCustomerMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        })
    );

    renderListPage();
    await screen.findByText('Acme Trading');

    await user.click(screen.getByRole('button', { name: 'Add Customer' }));

    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Add Customer' })
    ).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Customer No'), 'C0100');
    await user.type(
      within(dialog).getByLabelText('Customer Name'),
      'Delta Ventures'
    );
    await user.type(
      within(dialog).getByLabelText('Address'),
      '101 Shaw Blvd, Mandaluyong'
    );
    await user.selectOptions(within(dialog).getByLabelText('Payment Term'), '45D');

    const createdRecord = {
      custno: 'C0100',
      custname: 'Delta Ventures',
      address: '101 Shaw Blvd, Mandaluyong',
      payterm: '45D',
      record_status: RECORD_STATUS.ACTIVE,
      stamp: 'ADD jdoe_admin 2026-12-06 10:00 AM',
    };

    listCustomersMock.mockResolvedValueOnce({
      data: [ACTIVE_CUSTOMER, PAYTERMS_ALIAS_CUSTOMER, createdRecord],
      count: 3,
      error: null,
    });

    await user.click(
      within(dialog).getByRole('button', { name: 'Create Customer' })
    );

    expect(
      within(dialog).getByRole('button', { name: 'Creating...' })
    ).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(createCustomerMock).toHaveBeenCalledWith(
      {
        custno: 'C0100',
        custname: 'Delta Ventures',
        address: '101 Shaw Blvd, Mandaluyong',
        payterm: '45D',
      },
      'jdoe_admin'
    );

    resolveCreate({
      data: createdRecord,
      count: 1,
      error: null,
    });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Delta Ventures')).toBeInTheDocument();
    expect(listCustomersMock).toHaveBeenCalledTimes(2);
  });

  it('submits Edit Customer modal from CustomerListPage with read-only custno, payterms prefill, and auto-refresh', async () => {
    const user = userEvent.setup();
    const updatedCustomer = {
      ...PAYTERMS_ALIAS_CUSTOMER,
      custname: 'Beacon Supply Corp',
      address: '888 Paseo de Roxas',
      payterm: '45D',
      stamp: 'EDIT jdoe_admin 2026-12-06 10:15 AM',
    };

    updateCustomerMock.mockResolvedValueOnce({
      data: updatedCustomer,
      count: 1,
      error: null,
    });

    renderListPage();
    await screen.findByText('Beacon Supply');

    await user.click(
      screen.getByRole('button', { name: 'Edit Beacon Supply' })
    );

    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Edit Customer' })
    ).toBeInTheDocument();

    const custnoInput = within(dialog).getByLabelText('Customer No');
    expect(custnoInput).toHaveValue('C0002');
    expect(custnoInput).toHaveAttribute('readonly');
    expect(custnoInput).toBeDisabled();

    const nameInput = within(dialog).getByLabelText('Customer Name');
    const addressInput = within(dialog).getByLabelText('Address');
    const paytermSelect = within(dialog).getByLabelText('Payment Term');

    expect(nameInput).toHaveValue('Beacon Supply');
    expect(paytermSelect).toHaveValue('COD');

    await user.clear(nameInput);
    await user.type(nameInput, 'Beacon Supply Corp');
    await user.clear(addressInput);
    await user.type(addressInput, '888 Paseo de Roxas');
    await user.selectOptions(paytermSelect, '45D');

    listCustomersMock.mockResolvedValueOnce({
      data: [ACTIVE_CUSTOMER, updatedCustomer],
      count: 2,
      error: null,
    });

    await user.click(
      within(dialog).getByRole('button', { name: 'Save Changes' })
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(updateCustomerMock).toHaveBeenCalledWith(
      'C0002',
      {
        custname: 'Beacon Supply Corp',
        address: '888 Paseo de Roxas',
        payterm: '45D',
      },
      'jdoe_admin'
    );
    expect(await screen.findByText('Beacon Supply Corp')).toBeInTheDocument();
    expect(listCustomersMock).toHaveBeenCalledTimes(2);
  });

  it('submits Edit Customer modal from CustomerDetailPage and refreshes detail view', async () => {
    const user = userEvent.setup();
    const updatedDetail = {
      ...ACTIVE_CUSTOMER,
      custname: 'Acme Global',
      address: '999 Ortigas Ave',
      payterm: 'COD',
      stamp: 'EDIT jdoe_admin 2026-12-06 10:30 AM',
    };

    updateCustomerMock.mockResolvedValueOnce({
      data: updatedDetail,
      count: 1,
      error: null,
    });

    renderDetailPage('C0001');
    await screen.findByRole('heading', { name: 'Acme Trading' });

    await user.click(screen.getByRole('button', { name: 'Edit Acme Trading' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('Customer No')).toBeDisabled();

    const nameInput = within(dialog).getByLabelText('Customer Name');
    const addressInput = within(dialog).getByLabelText('Address');
    const paytermSelect = within(dialog).getByLabelText('Payment Term');

    await user.clear(nameInput);
    await user.type(nameInput, 'Acme Global');
    await user.clear(addressInput);
    await user.type(addressInput, '999 Ortigas Ave');
    await user.selectOptions(paytermSelect, 'COD');

    getCustomerByIdMock.mockResolvedValueOnce({
      data: updatedDetail,
      count: 1,
      error: null,
    });

    await user.click(
      within(dialog).getByRole('button', { name: 'Save Changes' })
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    expect(updateCustomerMock).toHaveBeenCalledWith(
      'C0001',
      {
        custname: 'Acme Global',
        address: '999 Ortigas Ave',
        payterm: 'COD',
      },
      'jdoe_admin'
    );
    expect(
      await screen.findByRole('heading', { name: 'Acme Global' })
    ).toBeInTheDocument();
    expect(getCustomerByIdMock).toHaveBeenCalledTimes(2);
  });

  it('confirms Soft Delete on CustomerListPage, supports Cancel, handles loading and errors, and refreshes list', async () => {
    const user = userEvent.setup();

    renderListPage();
    await screen.findByText('Acme Trading');

    // Cancel closes dialog without calling softDeleteCustomer
    await user.click(
      screen.getByRole('button', { name: 'Delete Acme Trading' })
    );
    let dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Soft Delete Customer' })
    ).toBeInTheDocument();
    expect(dialog).toHaveTextContent('Acme Trading (C0001)');

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(softDeleteCustomerMock).not.toHaveBeenCalled();

    // Error keeps dialog open with inline alert
    softDeleteCustomerMock.mockResolvedValueOnce({
      data: null,
      count: 0,
      error: new Error('Permission denied by RLS'),
    });
    await user.click(
      screen.getByRole('button', { name: 'Delete Acme Trading' })
    );
    dialog = screen.getByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: 'Confirm Delete' })
    );

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Permission denied by RLS'
    );

    // Confirming with pending promise shows loading state then closes & refreshes
    let resolveDelete;
    softDeleteCustomerMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDelete = resolve;
        })
    );
    listCustomersMock.mockResolvedValueOnce({
      data: [PAYTERMS_ALIAS_CUSTOMER],
      count: 1,
      error: null,
    });

    await user.click(
      within(dialog).getByRole('button', { name: 'Confirm Delete' })
    );
    expect(
      within(dialog).getByRole('button', { name: 'Deleting...' })
    ).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(softDeleteCustomerMock).toHaveBeenLastCalledWith(
      'C0001',
      'jdoe_admin'
    );

    resolveDelete({
      data: { ...ACTIVE_CUSTOMER, record_status: RECORD_STATUS.INACTIVE },
      count: 1,
      error: null,
    });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(listCustomersMock).toHaveBeenCalledTimes(2);
  });

  it('confirms Soft Delete and Restore on CustomerDetailPage and refreshes detail state', async () => {
    const user = userEvent.setup();
    const deactivatedCustomer = {
      ...ACTIVE_CUSTOMER,
      record_status: RECORD_STATUS.INACTIVE,
      stamp: 'DELETE jdoe_admin 2026-12-06 11:00 AM',
    };
    const restoredCustomer = {
      ...deactivatedCustomer,
      record_status: RECORD_STATUS.ACTIVE,
      stamp: 'RECOVER jdoe_admin 2026-12-06 11:05 AM',
    };

    renderDetailPage('C0001');
    await screen.findByRole('heading', { name: 'Acme Trading' });

    // Soft Delete flow
    softDeleteCustomerMock.mockResolvedValueOnce({
      data: deactivatedCustomer,
      count: 1,
      error: null,
    });
    getCustomerByIdMock.mockResolvedValueOnce({
      data: deactivatedCustomer,
      count: 1,
      error: null,
    });

    await user.click(
      screen.getByRole('button', { name: 'Delete Acme Trading' })
    );
    const deleteDialog = screen.getByRole('dialog');
    await user.click(
      within(deleteDialog).getByRole('button', { name: 'Confirm Delete' })
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(softDeleteCustomerMock).toHaveBeenCalledWith('C0001', 'jdoe_admin');
    expect(
      await screen.findByRole('button', { name: 'Restore Acme Trading' })
    ).toBeInTheDocument();

    // Restore flow (first test inline error, then success)
    restoreCustomerMock.mockResolvedValueOnce({
      data: null,
      count: 0,
      error: new Error('Restore failed'),
    });
    await user.click(
      screen.getByRole('button', { name: 'Restore Acme Trading' })
    );
    const restoreDialog = screen.getByRole('dialog');
    expect(
      within(restoreDialog).getByRole('heading', { name: 'Restore Customer' })
    ).toBeInTheDocument();

    await user.click(
      within(restoreDialog).getByRole('button', { name: 'Confirm Restore' })
    );
    expect(await within(restoreDialog).findByRole('alert')).toHaveTextContent(
      'Restore failed'
    );

    restoreCustomerMock.mockResolvedValueOnce({
      data: restoredCustomer,
      count: 1,
      error: null,
    });
    getCustomerByIdMock.mockResolvedValueOnce({
      data: restoredCustomer,
      count: 1,
      error: null,
    });

    await user.click(
      within(restoreDialog).getByRole('button', { name: 'Confirm Restore' })
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(restoreCustomerMock).toHaveBeenLastCalledWith('C0001', 'jdoe_admin');
    expect(
      await screen.findByRole('button', { name: 'Delete Acme Trading' })
    ).toBeInTheDocument();
    expect(getCustomerByIdMock).toHaveBeenCalledTimes(3);
  });

  it('confirms Restore on CustomerListPage Inactive tab and refreshes list', async () => {
    const user = userEvent.setup();

    renderListPage();
    await screen.findByText('Acme Trading');

    listCustomersMock.mockResolvedValueOnce({
      data: [INACTIVE_CUSTOMER],
      count: 1,
      error: null,
    });
    await user.click(screen.getByRole('tab', { name: 'Inactive' }));
    await screen.findByText('Closed Corp');

    restoreCustomerMock.mockResolvedValueOnce({
      data: { ...INACTIVE_CUSTOMER, record_status: RECORD_STATUS.ACTIVE },
      count: 1,
      error: null,
    });
    listCustomersMock.mockResolvedValueOnce({
      data: [],
      count: 0,
      error: null,
    });

    await user.click(screen.getByRole('button', { name: 'Restore Closed Corp' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Closed Corp (C0099)');

    await user.click(
      within(dialog).getByRole('button', { name: 'Confirm Restore' })
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(restoreCustomerMock).toHaveBeenCalledWith('C0099', 'jdoe_admin');
    expect(await screen.findByText('No customers found')).toBeInTheDocument();
  });

  it('displays client validation errors and service errors inside CustomerFormModal without closing', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSuccess = vi.fn();

    render(
      <CustomerFormModal
        isOpen
        mode="create"
        onClose={onClose}
        onSuccess={onSuccess}
      />
    );

    // Required validation
    await user.click(screen.getByRole('button', { name: 'Create Customer' }));
    expect(
      screen.getByText('Customer number (custno) is required.')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Customer name (custname) is required.')
    ).toBeInTheDocument();
    expect(createCustomerMock).not.toHaveBeenCalled();

    // Max-length validation
    await user.type(screen.getByLabelText('Customer No'), 'C12345');
    await user.type(
      screen.getByLabelText('Customer Name'),
      'A'.repeat(21)
    );
    await user.type(screen.getByLabelText('Address'), 'B'.repeat(51));
    await user.click(screen.getByRole('button', { name: 'Create Customer' }));

    expect(
      screen.getByText('Customer number (custno) must be 5 characters or fewer.')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Customer name (custname) must be 20 characters or fewer.')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Address must be 50 characters or fewer.')
    ).toBeInTheDocument();
    expect(createCustomerMock).not.toHaveBeenCalled();

    // Service error stays open and renders alert
    await user.clear(screen.getByLabelText('Customer No'));
    await user.type(screen.getByLabelText('Customer No'), 'C0101');
    await user.clear(screen.getByLabelText('Customer Name'));
    await user.type(screen.getByLabelText('Customer Name'), 'Valid Name');
    await user.clear(screen.getByLabelText('Address'));
    await user.type(screen.getByLabelText('Address'), 'Valid Address');

    createCustomerMock.mockResolvedValueOnce({
      data: null,
      count: 0,
      error: new Error('Duplicate custno C0101'),
    });

    await user.click(screen.getByRole('button', { name: 'Create Customer' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Duplicate custno C0101'
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('enforces strict RBAC gating across list and detail modal actions', async () => {
    const user = userEvent.setup();

    // 1. View-only USER sees zero mutation buttons
    setAuthState({
      userType: USER_TYPES.USER,
      allowedRights: [RIGHTS.CUST_VIEW],
    });
    const listViewOnly = renderListPage();
    await listViewOnly.findByText('Acme Trading');
    expect(
      listViewOnly.queryByRole('button', { name: /Add Customer/i })
    ).not.toBeInTheDocument();
    expect(
      listViewOnly.queryByRole('button', { name: /Edit/i })
    ).not.toBeInTheDocument();
    expect(
      listViewOnly.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
    expect(
      listViewOnly.queryByRole('button', { name: /Restore/i })
    ).not.toBeInTheDocument();
    listViewOnly.unmount();

    const detailViewOnly = renderDetailPage('C0001');
    await detailViewOnly.findByRole('heading', { name: 'Acme Trading' });
    expect(
      detailViewOnly.queryByRole('button', { name: /Edit/i })
    ).not.toBeInTheDocument();
    expect(
      detailViewOnly.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
    expect(
      detailViewOnly.queryByRole('button', { name: /Restore/i })
    ).not.toBeInTheDocument();
    detailViewOnly.unmount();

    // 2. CUST_ADD-only user can open Create modal, sees no Edit/Delete
    setAuthState({
      userType: USER_TYPES.USER,
      allowedRights: [RIGHTS.CUST_VIEW, RIGHTS.CUST_ADD],
    });
    const addOnly = renderListPage();
    await addOnly.findByText('Acme Trading');
    await user.click(addOnly.getByRole('button', { name: 'Add Customer' }));
    expect(
      within(addOnly.getByRole('dialog')).getByRole('heading', {
        name: 'Add Customer',
      })
    ).toBeInTheDocument();
    expect(
      addOnly.queryByRole('button', { name: /Edit/i })
    ).not.toBeInTheDocument();
    expect(
      addOnly.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
    addOnly.unmount();

    // 3. CUST_EDIT-only user can open Edit modal, sees no Add/Delete
    setAuthState({
      userType: USER_TYPES.USER,
      allowedRights: [RIGHTS.CUST_VIEW, RIGHTS.CUST_EDIT],
    });
    const editOnly = renderDetailPage('C0001');
    await editOnly.findByRole('heading', { name: 'Acme Trading' });
    await user.click(
      editOnly.getByRole('button', { name: 'Edit Acme Trading' })
    );
    expect(
      within(editOnly.getByRole('dialog')).getByRole('heading', {
        name: 'Edit Customer',
      })
    ).toBeInTheDocument();
    expect(
      editOnly.queryByRole('button', { name: /Delete/i })
    ).not.toBeInTheDocument();
    editOnly.unmount();

    // 4. CUST_DEL-only user can open Soft Delete dialog, sees no Add/Edit
    setAuthState({
      userType: USER_TYPES.USER,
      allowedRights: [RIGHTS.CUST_VIEW, RIGHTS.CUST_DEL],
    });
    const delOnly = renderDetailPage('C0001');
    await delOnly.findByRole('heading', { name: 'Acme Trading' });
    await user.click(
      delOnly.getByRole('button', { name: 'Delete Acme Trading' })
    );
    expect(
      within(delOnly.getByRole('dialog')).getByRole('heading', {
        name: 'Soft Delete Customer',
      })
    ).toBeInTheDocument();
    expect(
      delOnly.queryByRole('button', { name: /Edit/i })
    ).not.toBeInTheDocument();
    delOnly.unmount();

    // 5. ADMIN with ADM_USER can open Restore dialog on INACTIVE customer
    setAuthState({
      userType: USER_TYPES.ADMIN,
      allowedRights: [RIGHTS.CUST_VIEW, RIGHTS.ADM_USER],
    });
    getCustomerByIdMock.mockResolvedValueOnce({
      data: INACTIVE_CUSTOMER,
      count: 1,
      error: null,
    });
    const adminRestore = renderDetailPage('C0099');
    await adminRestore.findByRole('heading', { name: 'Closed Corp' });
    await user.click(
      adminRestore.getByRole('button', { name: 'Restore Closed Corp' })
    );
    expect(
      within(adminRestore.getByRole('dialog')).getByRole('heading', {
        name: 'Restore Customer',
      })
    ).toBeInTheDocument();
    adminRestore.unmount();

    // 6. SUPERADMIN bypasses right checks for Add, Edit, Delete, Restore
    setAuthState({
      userType: USER_TYPES.SUPERADMIN,
      isSuperAdmin: true,
      allowedRights: [],
    });
    listCustomersMock.mockResolvedValueOnce({
      data: [ACTIVE_CUSTOMER, INACTIVE_CUSTOMER],
      count: 2,
      error: null,
    });
    const superList = renderListPage();
    await superList.findByText('Closed Corp');
    expect(
      superList.getByRole('button', { name: 'Add Customer' })
    ).toBeInTheDocument();
    expect(
      superList.getByRole('button', { name: 'Edit Acme Trading' })
    ).toBeInTheDocument();
    expect(
      superList.getByRole('button', { name: 'Delete Acme Trading' })
    ).toBeInTheDocument();
    expect(
      superList.getByRole('button', { name: 'Restore Closed Corp' })
    ).toBeInTheDocument();
  });
});
