import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RPCS, TABLES, USER_TYPES, VIEWS } from '../constants/cmsContract';
import { formatStamp, STAMP_ACTIONS } from '../utils/stamp';

const { fromMock, rpcMock, createBuilder } = vi.hoisted(() => {
  const state = {
    builder: null,
    rpcBuilder: null,
  };

  const makeBuilder = () => {
    const builder = {
      select: vi.fn(() => builder),
      eq: vi.fn(() => builder),
      or: vi.fn(() => builder),
      order: vi.fn(() => builder),
      insert: vi.fn(() => builder),
      update: vi.fn(() => builder),
      delete: vi.fn(() => builder),
      range: vi.fn(),
      single: vi.fn(),
      maybeSingle: vi.fn(),
    };
    state.builder = builder;
    return builder;
  };

  return {
    fromMock: vi.fn(() => state.builder || makeBuilder()),
    rpcMock: vi.fn(() => state.builder || makeBuilder()),
    createBuilder: makeBuilder,
  };
});

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
  },
}));

import {
  listCustomers,
  getCustomers,
  getCustomerById,
  createCustomer,
  addCustomer,
  updateCustomer,
  softDeleteCustomer,
  restoreCustomer,
  recoverCustomer,
} from '../services/customerService';

const EXPECTED_COLUMNS =
  'custno, custname, address, payterm, is_deleted, stamp';

const SAMPLE_CUSTOMER = {
  custno: 'C0001',
  custname: 'Globus Medical, Inc',
  address: '2560 Gen Armistead Ave Audubon CA 94031',
  payterm: '30D',
  is_deleted: false,
  stamp: 'ADD jdoe 2026-12-05 09:30 AM',
};

describe('formatStamp utility', () => {
  it('formats deterministic AM and PM UTC timestamps in Asia/Manila time', () => {
    const amDate = new Date('2026-12-05T01:05:00.000Z');
    const pmDate = new Date('2026-12-05T14:45:00.000Z');

    expect(formatStamp(STAMP_ACTIONS.ADD, 'jdoe', amDate)).toBe(
      'ADD jdoe 2026-12-05 09:05 AM'
    );
    expect(formatStamp(STAMP_ACTIONS.EDIT, 'admin_1', pmDate)).toBe(
      'EDIT admin_1 2026-12-05 10:45 PM'
    );
  });

  it('normalizes action casing, collapses whitespace in username, and defaults blank inputs', () => {
    const fixedDate = new Date('2026-12-05T04:00:00.000Z');

    expect(formatStamp('  delete ', '  jane   doe  ', fixedDate)).toBe(
      'DELETE jane_doe 2026-12-05 12:00 PM'
    );
    expect(formatStamp('', '   ', fixedDate)).toBe(
      'EDIT system 2026-12-05 12:00 PM'
    );
  });

  it('enforces the 60-character PostgreSQL VARCHAR(60) ceiling while preserving action and timestamp', () => {
    const fixedDate = new Date('2026-12-05T01:05:00.000Z');
    const longUsername = 'u'.repeat(50);

    const stamp = formatStamp(STAMP_ACTIONS.RESTORE, longUsername, fixedDate);

    expect(stamp.length).toBeLessThanOrEqual(60);
    expect(stamp.startsWith('RESTORE ')).toBe(true);
    expect(stamp.endsWith(' 2026-12-05 09:05 AM')).toBe(true);
  });
});

describe('customerService', () => {
  let builder;

  beforeEach(() => {
    vi.clearAllMocks();
    builder = createBuilder();
  });

  describe('listCustomers & getCustomers', () => {
    it('queries customer_active view for active customers with default sorting and pagination', async () => {
      builder.range.mockResolvedValue({
        data: [SAMPLE_CUSTOMER],
        count: 82,
        error: null,
      });

      const result = await listCustomers();

      expect(fromMock).toHaveBeenCalledWith(VIEWS.CUSTOMER_ACTIVE);
      expect(builder.select).toHaveBeenCalledWith(EXPECTED_COLUMNS, {
        count: 'exact',
      });
      expect(builder.eq).not.toHaveBeenCalled();
      expect(builder.order).toHaveBeenCalledWith('custno', { ascending: true });
      expect(builder.range).toHaveBeenCalledWith(0, 19);
      expect(result).toEqual({
        data: [SAMPLE_CUSTOMER],
        count: 82,
        error: null,
      });
    });

    it('supports DELETED (is_deleted=true), isDeleted boolean, and ALL status filters and rejects invalid statuses', async () => {
      builder.range.mockResolvedValue({
        data: [],
        count: 0,
        error: null,
      });

      await listCustomers({ status: 'DELETED' });
      expect(fromMock).toHaveBeenCalledWith(TABLES.CUSTOMER);
      expect(builder.eq).toHaveBeenCalledWith('is_deleted', true);

      vi.clearAllMocks();
      builder = createBuilder();
      builder.range.mockResolvedValue({
        data: [],
        count: 0,
        error: null,
      });

      await listCustomers({ isDeleted: true });
      expect(fromMock).toHaveBeenCalledWith(TABLES.CUSTOMER);
      expect(builder.eq).toHaveBeenCalledWith('is_deleted', true);

      vi.clearAllMocks();
      builder = createBuilder();
      builder.range.mockResolvedValue({
        data: [SAMPLE_CUSTOMER],
        count: 1,
        error: null,
      });

      await listCustomers({ status: 'ALL' });
      expect(fromMock).toHaveBeenCalledWith(TABLES.CUSTOMER);
      expect(builder.eq).not.toHaveBeenCalled();

      for (const badStatus of ['INACTIVE', 'UNKNOWN']) {
        const invalidResult = await listCustomers({ status: badStatus });
        expect(invalidResult.data).toBeNull();
        expect(invalidResult.count).toBe(0);
        expect(invalidResult.error).toBeInstanceOf(Error);
        expect(invalidResult.error.message).toMatch(/status filter/i);
      }
    });

    it('applies sanitized search across customer columns and payterm filtering', async () => {
      builder.range.mockResolvedValue({
        data: [SAMPLE_CUSTOMER],
        count: 1,
        error: null,
      });

      const result = await listCustomers({
        search: '  Globus, (Med) ',
        payterm: '30d',
      });

      expect(builder.eq).toHaveBeenCalledWith('payterm', '30D');
      expect(builder.or).toHaveBeenCalledWith(
        'custno.ilike.%Globus Med%,custname.ilike.%Globus Med%,address.ilike.%Globus Med%,payterm.ilike.%Globus Med%'
      );
      expect(result.error).toBeNull();

      const badPayterm = await listCustomers({ payterm: '90D' });
      expect(badPayterm.data).toBeNull();
      expect(badPayterm.count).toBe(0);
      expect(badPayterm.error).toBeInstanceOf(Error);
      expect(badPayterm.error.message).toMatch(/payment term/i);
    });

    it('applies 1-based pagination ranges and rejects invalid page or pageSize', async () => {
      builder.range.mockResolvedValue({
        data: [],
        count: 25,
        error: null,
      });

      await listCustomers({ page: 3, pageSize: 10 });
      expect(builder.range).toHaveBeenCalledWith(20, 29);

      const badPage = await listCustomers({ page: 0 });
      expect(badPage.data).toBeNull();
      expect(badPage.count).toBe(0);
      expect(badPage.error).toBeInstanceOf(Error);

      const badPageSize = await listCustomers({ pageSize: 101 });
      expect(badPageSize.data).toBeNull();
      expect(badPageSize.count).toBe(0);
      expect(badPageSize.error).toBeInstanceOf(Error);
    });

    it('maps getCustomers role shortcuts and forwards option objects', async () => {
      builder.range.mockResolvedValue({
        data: [SAMPLE_CUSTOMER],
        count: 1,
        error: null,
      });

      await getCustomers(USER_TYPES.USER);
      expect(fromMock).toHaveBeenCalledWith(VIEWS.CUSTOMER_ACTIVE);

      vi.clearAllMocks();
      builder = createBuilder();
      builder.range.mockResolvedValue({
        data: [SAMPLE_CUSTOMER],
        count: 1,
        error: null,
      });

      await getCustomers(USER_TYPES.ADMIN);
      expect(fromMock).toHaveBeenCalledWith(TABLES.CUSTOMER);
      expect(builder.eq).not.toHaveBeenCalled();

      vi.clearAllMocks();
      builder = createBuilder();
      builder.range.mockResolvedValue({
        data: [SAMPLE_CUSTOMER],
        count: 1,
        error: null,
      });

      await getCustomers(USER_TYPES.SUPERADMIN);
      expect(fromMock).toHaveBeenCalledWith(TABLES.CUSTOMER);
      expect(builder.eq).not.toHaveBeenCalled();

      vi.clearAllMocks();
      builder = createBuilder();
      builder.range.mockResolvedValue({
        data: [SAMPLE_CUSTOMER],
        count: 1,
        error: null,
      });

      await getCustomers({ search: 'RF' });
      expect(builder.or).toHaveBeenCalledWith(
        'custno.ilike.%RF%,custname.ilike.%RF%,address.ilike.%RF%,payterm.ilike.%RF%'
      );
    });

    it('normalizes Supabase query errors and caught exceptions without throwing', async () => {
      builder.range.mockResolvedValue({
        data: null,
        count: null,
        error: { message: 'RLS denied', code: '42501', status: 403 },
      });

      const errRes = await listCustomers();
      expect(errRes.data).toBeNull();
      expect(errRes.count).toBe(0);
      expect(errRes.error).toBeInstanceOf(Error);
      expect(errRes.error.message).toBe('RLS denied');
      expect(errRes.error.code).toBe('42501');
      expect(errRes.error.status).toBe(403);

      builder.range.mockRejectedValue(new Error('Network timeout'));
      const thrownRes = await listCustomers();
      expect(thrownRes.data).toBeNull();
      expect(thrownRes.count).toBe(0);
      expect(thrownRes.error).toBeInstanceOf(Error);
      expect(thrownRes.error.message).toBe('Network timeout');
    });
  });

  describe('getCustomerById', () => {
    it('fetches a customer by trimmed custno and returns count 1 or 0 when missing', async () => {
      builder.maybeSingle.mockResolvedValue({
        data: SAMPLE_CUSTOMER,
        error: null,
      });

      const found = await getCustomerById('  C0001  ');
      expect(builder.select).toHaveBeenCalledWith(EXPECTED_COLUMNS);
      expect(builder.eq).toHaveBeenCalledWith('custno', 'C0001');
      expect(found).toEqual({ data: SAMPLE_CUSTOMER, count: 1, error: null });

      builder.maybeSingle.mockResolvedValue({ data: null, error: null });
      const missing = await getCustomerById('C9999');
      expect(missing).toEqual({ data: null, count: 0, error: null });
    });

    it('rejects blank or oversized custno without calling Supabase', async () => {
      for (const badId of ['', '   ', 'C00001']) {
        const res = await getCustomerById(badId);
        expect(res.data).toBeNull();
        expect(res.count).toBe(0);
        expect(res.error).toBeInstanceOf(Error);
      }
      expect(fromMock).not.toHaveBeenCalled();
    });

    it('normalizes Supabase errors and thrown exceptions', async () => {
      builder.maybeSingle.mockResolvedValue({
        data: null,
        error: { message: 'Database unavailable', status: 503 },
      });

      const errRes = await getCustomerById('C0001');
      expect(errRes.data).toBeNull();
      expect(errRes.count).toBe(0);
      expect(errRes.error.message).toBe('Database unavailable');

      builder.maybeSingle.mockRejectedValue(new Error('Unexpected crash'));
      const thrownRes = await getCustomerById('C0001');
      expect(thrownRes.data).toBeNull();
      expect(thrownRes.count).toBe(0);
      expect(thrownRes.error.message).toBe('Unexpected crash');
    });
  });

  describe('createCustomer & addCustomer', () => {
    it('invokes rpc_create_customer with validated payload and actor identity', async () => {
      builder.single.mockResolvedValue({
        data: SAMPLE_CUSTOMER,
        error: null,
      });

      const res = await createCustomer(
        {
          custno: ' C0083 ',
          custname: ' Acme Corp ',
          address: ' 123 Main St ',
          payterm: 'cod',
        },
        'jdoe'
      );

      expect(rpcMock).toHaveBeenCalledWith(RPCS.CREATE_CUSTOMER, {
        p_custno: 'C0083',
        p_custname: 'Acme Corp',
        p_address: '123 Main St',
        p_payterm: 'COD',
        p_actor: 'jdoe',
      });
      expect(res).toEqual({ data: SAMPLE_CUSTOMER, count: 1, error: null });
    });

    it('exposes addCustomer as an alias of createCustomer', () => {
      expect(addCustomer).toBe(createCustomer);
    });

    it('validates required fields, schema lengths, and payterm before calling Supabase', async () => {
      const invalidPayloads = [
        { custno: '', custname: 'Acme', payterm: 'COD' },
        { custno: 'C12345', custname: 'Acme', payterm: 'COD' },
        { custno: 'C0001', custname: '   ', payterm: 'COD' },
        { custno: 'C0001', custname: 'A'.repeat(21), payterm: 'COD' },
        {
          custno: 'C0001',
          custname: 'Acme',
          address: 'B'.repeat(51),
          payterm: 'COD',
        },
        { custno: 'C0001', custname: 'Acme', payterm: 'NET60' },
      ];

      for (const payload of invalidPayloads) {
        const res = await createCustomer(payload, 'jdoe');
        expect(res.data).toBeNull();
        expect(res.count).toBe(0);
        expect(res.error).toBeInstanceOf(Error);
      }

      expect(rpcMock).not.toHaveBeenCalled();
    });

    it('normalizes duplicate primary key errors and thrown exceptions', async () => {
      builder.single.mockResolvedValue({
        data: null,
        error: {
          message: 'duplicate key value violates unique constraint',
          code: '23505',
        },
      });

      const dupRes = await createCustomer(
        {
          custno: 'C0001',
          custname: 'Globus',
          address: '',
          payterm: '30D',
        },
        'jdoe'
      );

      expect(dupRes.data).toBeNull();
      expect(dupRes.count).toBe(0);
      expect(dupRes.error).toBeInstanceOf(Error);
      expect(dupRes.error.code).toBe('23505');

      builder.single.mockRejectedValue(new Error('Insert failed'));
      const errRes = await createCustomer(
        {
          custno: 'C0002',
          custname: 'RF Industries',
          payterm: '45D',
        },
        'jdoe'
      );
      expect(errRes.data).toBeNull();
      expect(errRes.count).toBe(0);
      expect(errRes.error.message).toBe('Insert failed');
    });
  });

  describe('updateCustomer', () => {
    it('invokes rpc_update_customer with editable fields only while ignoring custno and is_deleted', async () => {
      const updatedRow = {
        ...SAMPLE_CUSTOMER,
        custname: 'Updated Name',
        payterm: '45D',
      };
      builder.single.mockResolvedValue({ data: updatedRow, error: null });

      const res = await updateCustomer(
        ' C0001 ',
        {
          custno: 'HACK1',
          is_deleted: true,
          custname: ' Updated Name ',
          address: '   ',
          payterm: '45d',
        },
        'admin1'
      );

      expect(rpcMock).toHaveBeenCalledWith(RPCS.UPDATE_CUSTOMER, {
        p_custno: 'C0001',
        p_updates: {
          custname: 'Updated Name',
          address: null,
          payterm: '45D',
        },
        p_actor: 'admin1',
      });
      expect(res).toEqual({ data: updatedRow, count: 1, error: null });
    });

    it('rejects invalid custno, empty updates, oversized values, and invalid payterm', async () => {
      const cases = [
        ['', { custname: 'Valid' }],
        ['C0001', {}],
        ['C0001', { custno: 'C0002', is_deleted: true }],
        ['C0001', { custname: 'X'.repeat(21) }],
        ['C0001', { address: 'Y'.repeat(51) }],
        ['C0001', { payterm: 'BAD' }],
      ];

      for (const [id, patch] of cases) {
        const res = await updateCustomer(id, patch, 'admin1');
        expect(res.data).toBeNull();
        expect(res.count).toBe(0);
        expect(res.error).toBeInstanceOf(Error);
      }

      expect(rpcMock).not.toHaveBeenCalled();
    });

    it('normalizes Supabase errors and thrown exceptions', async () => {
      builder.single.mockResolvedValue({
        data: null,
        error: { message: 'Update forbidden', status: 403 },
      });

      const errRes = await updateCustomer('C0001', { payterm: 'COD' }, 'admin1');
      expect(errRes.data).toBeNull();
      expect(errRes.count).toBe(0);
      expect(errRes.error.message).toBe('Update forbidden');

      builder.single.mockRejectedValue(new Error('Socket closed'));
      const thrownRes = await updateCustomer(
        'C0001',
        { payterm: 'COD' },
        'admin1'
      );
      expect(thrownRes.data).toBeNull();
      expect(thrownRes.count).toBe(0);
      expect(thrownRes.error.message).toBe('Socket closed');
    });
  });

  describe('softDeleteCustomer', () => {
    it('invokes rpc_soft_delete_customer and never calls delete()', async () => {
      const deletedRow = {
        ...SAMPLE_CUSTOMER,
        is_deleted: true,
        stamp: 'DELETE admin1 2026-12-05 10:00 AM',
      };
      builder.single.mockResolvedValue({ data: deletedRow, error: null });

      const res = await softDeleteCustomer(' C0001 ', 'admin1');

      expect(builder.delete).not.toHaveBeenCalled();
      expect(rpcMock).toHaveBeenCalledWith(RPCS.SOFT_DELETE_CUSTOMER, {
        p_custno: 'C0001',
        p_actor: 'admin1',
      });
      expect(res).toEqual({ data: deletedRow, count: 1, error: null });
    });

    it('parses trg_check_children active-related-record trigger errors with clear metadata', async () => {
      builder.single.mockResolvedValue({
        data: null,
        error: {
          message:
            'Cannot delete customer row: 3 active related record(s) still exist.',
          code: 'P0001',
        },
      });

      const res = await softDeleteCustomer('C0001', 'admin1');
      expect(res.data).toBeNull();
      expect(res.count).toBe(0);
      expect(res.error).toBeInstanceOf(Error);
      expect(res.error.isActiveChildrenError).toBe(true);
      expect(res.error.blockedTable).toBe('customer');
      expect(res.error.activeChildCount).toBe(3);
      expect(res.error.message).toMatch(/3 active related record\(s\)/i);
    });

    it('validates custno and handles Supabase errors without throwing', async () => {
      const invalid = await softDeleteCustomer('', 'admin1');
      expect(invalid.data).toBeNull();
      expect(invalid.count).toBe(0);
      expect(invalid.error).toBeInstanceOf(Error);
      expect(rpcMock).not.toHaveBeenCalled();

      builder.single.mockResolvedValue({
        data: null,
        error: { message: 'Missing CUST_DEL right' },
      });
      const errRes = await softDeleteCustomer('C0001', 'user1');
      expect(errRes.data).toBeNull();
      expect(errRes.count).toBe(0);
      expect(errRes.error.message).toBe('Missing CUST_DEL right');

      builder.single.mockRejectedValue(new Error('Delete RPC error'));
      const thrownRes = await softDeleteCustomer('C0001', 'user1');
      expect(thrownRes.data).toBeNull();
      expect(thrownRes.count).toBe(0);
      expect(thrownRes.error.message).toBe('Delete RPC error');
    });
  });

  describe('restoreCustomer & recoverCustomer', () => {
    it('invokes rpc_restore_customer with actor username', async () => {
      builder.single.mockResolvedValue({
        data: SAMPLE_CUSTOMER,
        error: null,
      });

      const res = await restoreCustomer(' C0001 ', 'superadmin');

      expect(rpcMock).toHaveBeenCalledWith(RPCS.RESTORE_CUSTOMER, {
        p_custno: 'C0001',
        p_actor: 'superadmin',
      });
      expect(res).toEqual({ data: SAMPLE_CUSTOMER, count: 1, error: null });
    });

    it('exposes recoverCustomer as an alias of restoreCustomer', () => {
      expect(recoverCustomer).toBe(restoreCustomer);
    });

    it('validates custno and handles Supabase errors without throwing', async () => {
      const invalid = await restoreCustomer('TOO_LONG_ID', 'superadmin');
      expect(invalid.data).toBeNull();
      expect(invalid.count).toBe(0);
      expect(invalid.error).toBeInstanceOf(Error);
      expect(rpcMock).not.toHaveBeenCalled();

      builder.single.mockResolvedValue({
        data: null,
        error: { message: 'Recovery rejected' },
      });
      const errRes = await restoreCustomer('C0001', 'superadmin');
      expect(errRes.data).toBeNull();
      expect(errRes.count).toBe(0);
      expect(errRes.error.message).toBe('Recovery rejected');

      builder.single.mockRejectedValue(new Error('Restore exception'));
      const thrownRes = await restoreCustomer('C0001', 'superadmin');
      expect(thrownRes.data).toBeNull();
      expect(thrownRes.count).toBe(0);
      expect(thrownRes.error.message).toBe('Restore exception');
    });
  });
});
