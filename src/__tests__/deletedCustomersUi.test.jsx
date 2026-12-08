import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RECORD_STATUS, USER_TYPES } from '../constants/cmsContract';

const { getCustomersMock, recoverCustomerMock, useAuthMock } = vi.hoisted(
  () => ({
    getCustomersMock: vi.fn(),
    recoverCustomerMock: vi.fn(),
    useAuthMock: vi.fn(),
  })
);

vi.mock('../services/customerService', () => ({
  getCustomers: getCustomersMock,
  recoverCustomer: recoverCustomerMock,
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
    record_status: RECORD_STATUS.ACTIVE,
    stamp: 'ADD admin_hope 2026-01-01 09:00 AM',
  },
  {
    custno: 'C0002',
    custname: 'Inactive Beta Co',
    address: '202 Rizal Ave, Manila',
    payterm: 'COD',
    record_status: RECORD_STATUS.INACTIVE,
    stamp: 'DELETE admin_hope 2026-04-10 02:15 PM',
  },
  {
    custno: 'C0003',
    custname: 'Archived Gamma Ltd',
    address: '305 Ayala Ave, Makati',
    payterm: '45D',
    record_status: RECORD_STATUS.INACTIVE,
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
    getCustomersMock.mockResolvedValue({
      data: MIXED_CUSTOMERS,
      count: MIXED_CUSTOMERS.length,
      error: null,
    });
    recoverCustomerMock.mockResolvedValue({
      data: {
        ...MIXED_CUSTOMERS[1],
        record_status: RECORD_STATUS.ACTIVE,
        stamp: 'RECOVER admin_hope 2026-04-12 08:00 AM',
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

  it('renders only INACTIVE customers (never ACTIVE) and displays the Audit Stamp column', async () => {
    let resolveFetch;
    getCustomersMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        })
    );

    render(<DeletedCustomersPage />);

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
    expect(getCustomersMock).toHaveBeenCalledWith({
      status: RECORD_STATUS.INACTIVE,
      pageSize: 100,
    });

    // ACTIVE customer must never be rendered
    expect(screen.queryByText('C0001')).not.toBeInTheDocument();
    expect(screen.queryByText('Active Alpha Corp')).not.toBeInTheDocument();

    // INACTIVE customers and Audit Stamp column must be visible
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
      screen.getAllByRole('button', { name: /^Recover$/i })
    ).toHaveLength(2);
  });

  it('filters inactive customers by custno or custname and shows empty state when none match', async () => {
    const user = userEvent.setup();
    render(<DeletedCustomersPage />);

    expect(await screen.findByText('Inactive Beta Co')).toBeInTheDocument();

    const searchInput = screen.getByLabelText('Search deleted customers');

    // Filter by custno (case-insensitive)
    await user.type(searchInput, 'c0003');
    expect(screen.getByText('Archived Gamma Ltd')).toBeInTheDocument();
    expect(screen.queryByText('Inactive Beta Co')).not.toBeInTheDocument();

    // Clear restores all inactive rows
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByText('Inactive Beta Co')).toBeInTheDocument();
    expect(screen.getByText('Archived Gamma Ltd')).toBeInTheDocument();

    // Filter by custname (case-insensitive)
    await user.type(searchInput, 'beta');
    expect(screen.getByText('Inactive Beta Co')).toBeInTheDocument();
    expect(screen.queryByText('Archived Gamma Ltd')).not.toBeInTheDocument();

    // Empty state on non-matching query
    await user.clear(searchInput);
    await user.type(searchInput, 'NO_SUCH_CUSTOMER');
    expect(screen.getByText('No deleted customers found')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByText('Inactive Beta Co')).toBeInTheDocument();
  });

  it('invokes recoverCustomer on Recover click, removes restored row, shows toast, and shows empty state when last row is recovered', async () => {
    const user = userEvent.setup();
    let resolveRecover;
    recoverCustomerMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRecover = resolve;
        })
    );

    render(<DeletedCustomersPage />);

    expect(await screen.findByText('Inactive Beta Co')).toBeInTheDocument();

    const betaRow = screen.getByText('C0002').closest('tr');
    const recoverBtn = within(betaRow).getByRole('button', {
      name: /^Recover$/i,
    });

    await user.click(recoverBtn);

    expect(recoverCustomerMock).toHaveBeenCalledWith('C0002', 'admin_hope');
    expect(
      within(betaRow).getByRole('button', { name: /Recovering\.\.\./i })
    ).toBeDisabled();

    const gammaRow = screen.getByText('C0003').closest('tr');
    expect(
      within(gammaRow).getByRole('button', { name: /^Recover$/i })
    ).toBeDisabled();

    resolveRecover({
      data: {
        ...MIXED_CUSTOMERS[1],
        record_status: RECORD_STATUS.ACTIVE,
        stamp: 'RECOVER admin_hope 2026-04-12 08:00 AM',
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
    expect(toast).toHaveTextContent(/ACTIVE/i);

    await user.click(within(toast).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    // Recover remaining inactive customer to trigger empty state
    recoverCustomerMock.mockResolvedValueOnce({
      data: {
        ...MIXED_CUSTOMERS[2],
        record_status: RECORD_STATUS.ACTIVE,
      },
      count: 1,
      error: null,
    });
    await user.click(
      within(screen.getByText('C0003').closest('tr')).getByRole('button', {
        name: /^Recover$/i,
      })
    );

    expect(
      await screen.findByText('No deleted customers found')
    ).toBeInTheDocument();
  });

  it('displays error alerts on fetch failure (with Retry) and recovery failure (keeping row in list)', async () => {
    const user = userEvent.setup();
    getCustomersMock.mockResolvedValueOnce({
      data: null,
      count: 0,
      error: new Error('Unable to load deleted customers'),
    });

    render(<DeletedCustomersPage />);

    const fetchAlert = await screen.findByRole('alert');
    expect(fetchAlert).toHaveTextContent('Unable to load deleted customers');

    getCustomersMock.mockResolvedValueOnce({
      data: MIXED_CUSTOMERS,
      count: MIXED_CUSTOMERS.length,
      error: null,
    });
    await user.click(within(fetchAlert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('C0002')).toBeInTheDocument();

    recoverCustomerMock.mockResolvedValueOnce({
      data: null,
      count: 0,
      error: new Error('RLS policy rejected recovery'),
    });

    const betaRow = screen.getByText('C0002').closest('tr');
    await user.click(
      within(betaRow).getByRole('button', { name: /^Recover$/i })
    );

    const recoverAlert = await screen.findByRole('alert');
    expect(recoverAlert).toHaveTextContent('RLS policy rejected recovery');
    expect(screen.getByText('C0002')).toBeInTheDocument();
  });
});
