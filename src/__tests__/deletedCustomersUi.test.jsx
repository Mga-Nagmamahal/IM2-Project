import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { RECORD_STATUS, USER_TYPES } from '../constants/cmsContract';

const { listCustomersMock, restoreCustomerMock, useAuthMock } = vi.hoisted(
  () => ({
    listCustomersMock: vi.fn(),
    restoreCustomerMock: vi.fn(),
    useAuthMock: vi.fn(),
  })
);

vi.mock('../services/customerService', () => ({
  listCustomers: listCustomersMock,
  restoreCustomer: restoreCustomerMock,
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

import DeletedCustomersPage from '../pages/DeletedCustomersPage.jsx';

const MIXED_CUSTOMERS = [
  {
    custno: 'C0001',
    custname: 'Active Alpha Corp',
    address: '100 Active Blvd',
    payterm: '30D',
    is_deleted: false,
    stamp: 'ADD admin_hope 2026-01-01 09:00 AM',
  },
  {
    custno: 'C0002',
    custname: 'Inactive Beta Co',
    address: '202 Rizal Ave, Manila',
    payterm: 'COD',
    is_deleted: true,
    stamp: 'DELETE admin_hope 2026-04-10 02:15 PM',
  },
  {
    custno: 'C0003',
    custname: 'Archived Gamma Ltd',
    address: '305 Ayala Ave, Makati',
    payterm: '45D',
    is_deleted: true,
    stamp: 'DELETE super_hope 2026-04-11 10:30 AM',
  },
];

describe('PR #33 DeletedCustomersPage UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthMock.mockReturnValue({
      profile: {
        userId: 'admin-1',
        username: 'admin_hope',
        email: 'admin@hope.com',
        user_type: USER_TYPES.ADMIN,
        record_status: RECORD_STATUS.ACTIVE,
      },
      user: { id: 'admin-1', email: 'admin@hope.com' },
    });
    listCustomersMock.mockResolvedValue({
      data: MIXED_CUSTOMERS,
      count: MIXED_CUSTOMERS.length,
      error: null,
    });
    restoreCustomerMock.mockResolvedValue({
      data: {
        ...MIXED_CUSTOMERS[1],
        is_deleted: false,
        stamp: 'RESTORE admin_hope 2026-04-12 08:00 AM',
      },
      count: 1,
      error: null,
    });
  });

  describe('Static source guardrails', () => {
    it('contains zero console.log statements and zero hard-delete logic', () => {
      const filePath = path.resolve(
        process.cwd(),
        'src/pages/DeletedCustomersPage.jsx'
      );
      const source = fs.readFileSync(filePath, 'utf8');

      expect(source).not.toMatch(/\bconsole\.log\b/);
      expect(source).not.toMatch(/\.delete\s*\(/);
      expect(source).not.toMatch(/\bDELETE\s+FROM\b/i);
      expect(source).not.toMatch(/\bTRUNCATE\b/i);
    });
  });

  it('renders only is_deleted = true customers and displays the Audit Stamp column', async () => {
    let resolveFetch;
    listCustomersMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        })
    );

    render(
      <MemoryRouter>
        <DeletedCustomersPage />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /^Deleted Customers$/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      /Loading deleted customers\.\.\./i
    );

    resolveFetch({
      data: MIXED_CUSTOMERS,
      count: MIXED_CUSTOMERS.length,
      error: null,
    });

    expect(await screen.findByText('C0002')).toBeInTheDocument();
    expect(listCustomersMock).toHaveBeenCalledWith({
      status: 'DELETED',
      page: 1,
      pageSize: 100,
      sortBy: 'custno',
      ascending: true,
    });

    expect(screen.queryByText('C0001')).not.toBeInTheDocument();
    expect(screen.queryByText('Active Alpha Corp')).not.toBeInTheDocument();

    expect(
      screen.getByRole('columnheader', { name: /Audit Stamp/i })
    ).toBeInTheDocument();
    expect(screen.getByText('Inactive Beta Co')).toBeInTheDocument();
    expect(screen.getByText('202 Rizal Ave, Manila')).toBeInTheDocument();
    expect(screen.getByText('COD')).toBeInTheDocument();
    expect(
      screen.getByText('DELETE admin_hope 2026-04-10 02:15 PM')
    ).toBeInTheDocument();

    expect(screen.getByText('C0003')).toBeInTheDocument();
    expect(screen.getByText('Archived Gamma Ltd')).toBeInTheDocument();
    expect(
      screen.getByText('DELETE super_hope 2026-04-11 10:30 AM')
    ).toBeInTheDocument();

    expect(
      screen.getAllByRole('button', { name: /^Restore$/i })
    ).toHaveLength(2);
  });

  it('filters deleted customers by custno or custname and shows empty state when none match', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <DeletedCustomersPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Inactive Beta Co')).toBeInTheDocument();

    const searchInput = screen.getByLabelText('Search deleted customers');

    await user.type(searchInput, 'c0003');
    expect(screen.getByText('Archived Gamma Ltd')).toBeInTheDocument();
    expect(screen.queryByText('Inactive Beta Co')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByText('Inactive Beta Co')).toBeInTheDocument();
    expect(screen.getByText('Archived Gamma Ltd')).toBeInTheDocument();

    await user.type(searchInput, 'beta');
    expect(screen.getByText('Inactive Beta Co')).toBeInTheDocument();
    expect(screen.queryByText('Archived Gamma Ltd')).not.toBeInTheDocument();

    await user.clear(searchInput);
    await user.type(searchInput, 'NO_SUCH_CUSTOMER');
    expect(screen.getByText('No deleted customers found')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByText('Inactive Beta Co')).toBeInTheDocument();
  });

  it('invokes restoreCustomer on Restore click, removes restored row, shows toast, and shows empty state when last row is restored', async () => {
    const user = userEvent.setup();
    let resolveRestore;
    restoreCustomerMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRestore = resolve;
        })
    );

    render(
      <MemoryRouter>
        <DeletedCustomersPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Inactive Beta Co')).toBeInTheDocument();

    const betaRow = screen.getByText('C0002').closest('tr');
    const restoreBtn = within(betaRow).getByRole('button', {
      name: /^Restore$/i,
    });

    await user.click(restoreBtn);

    expect(restoreCustomerMock).toHaveBeenCalledWith('C0002', 'admin_hope');
    expect(
      within(betaRow).getByRole('button', { name: /Restoring\.\.\./i })
    ).toBeDisabled();

    const gammaRow = screen.getByText('C0003').closest('tr');
    expect(
      within(gammaRow).getByRole('button', { name: /^Restore$/i })
    ).toBeDisabled();

    resolveRestore({
      data: {
        ...MIXED_CUSTOMERS[1],
        is_deleted: false,
        stamp: 'RESTORE admin_hope 2026-04-12 08:00 AM',
      },
      count: 1,
      error: null,
    });

    await waitFor(() => {
      expect(screen.queryByText('C0002')).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Inactive Beta Co')).not.toBeInTheDocument();
    expect(screen.getByText('C0003')).toBeInTheDocument();

    const toast = screen.getByRole('status');
    expect(toast).toHaveTextContent(/Inactive Beta Co \(C0002\)/i);
    expect(toast).toHaveTextContent(/restored/i);

    await user.click(within(toast).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    restoreCustomerMock.mockResolvedValueOnce({
      data: {
        ...MIXED_CUSTOMERS[2],
        is_deleted: false,
      },
      count: 1,
      error: null,
    });
    await user.click(
      within(screen.getByText('C0003').closest('tr')).getByRole('button', {
        name: /^Restore$/i,
      })
    );

    expect(
      await screen.findByText('No deleted customers found')
    ).toBeInTheDocument();
  });

  it('displays error alerts on fetch failure (with Retry) and restore failure (keeping row in list)', async () => {
    const user = userEvent.setup();
    listCustomersMock.mockResolvedValueOnce({
      data: null,
      count: 0,
      error: new Error('Unable to load deleted customers'),
    });

    render(
      <MemoryRouter>
        <DeletedCustomersPage />
      </MemoryRouter>
    );

    const fetchAlert = await screen.findByRole('alert');
    expect(fetchAlert).toHaveTextContent('Unable to load deleted customers');

    listCustomersMock.mockResolvedValueOnce({
      data: MIXED_CUSTOMERS,
      count: MIXED_CUSTOMERS.length,
      error: null,
    });
    await user.click(within(fetchAlert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('C0002')).toBeInTheDocument();

    restoreCustomerMock.mockResolvedValueOnce({
      data: null,
      count: 0,
      error: new Error('RLS policy rejected restore'),
    });

    const betaRow = screen.getByText('C0002').closest('tr');
    await user.click(
      within(betaRow).getByRole('button', { name: /^Restore$/i })
    );

    const restoreAlert = await screen.findByRole('alert');
    expect(restoreAlert).toHaveTextContent('RLS policy rejected restore');
    expect(screen.getByText('C0002')).toBeInTheDocument();
  });
});
