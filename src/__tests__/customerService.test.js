import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TABLES, RECORD_STATUS, USER_TYPES } from '../constants/cmsContract';
import { formatStamp, STAMP_ACTIONS } from '../utils/stamp';

const { fromMock, createBuilder } = vi.hoisted(() => {
  const state = {
    builder: null,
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
    createBuilder: makeBuilder,
    getBuilder: () => state.builder,
  };
});

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    from: fromMock,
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
  'custno, custname, address, payterm, record_status, stamp';

const SAMPLE_CUSTOMER = {
  custno: 'C0001',
  custname: 'Globus Medical, Inc',
  address: '2560 Gen Armistead Ave Audubon CA 94031',
  payterm: '30D',
  record_status: 'ACTIVE',
  stamp: 'ADD jdoe 2026-12-05 09:30 AM',
};

describe('formatStamp utility', () => {
  it('formats deterministic AM and PM UTC timestamps in Asia/Manila time', () => {
    // 2026-12-05T01:05:00Z -> 2026-12-05 09:05 AM (UTC+8)
    const amDate = new Date('2026-12-05T01:05:00.000Z');
    // 2026-12-05T14:45:00Z -> 2026-12-05 10:45 PM (UTC+8)
    const pmDate = new Date('2026-12-05T14:45:00.000Z');

    expect(formatStamp(STAMP_ACTIONS.ADD, 'jdoe', amDate)).toBe(
      'ADD jdoe 2026-12-05 09:05 AM'
    );
    expect(formatStamp(STAMP_ACTIONS.EDIT, 'admin_1', pmDate)).toBe(
      'EDIT admin_1 2026-12-05 10:45 PM'
    );
  });

  it('normalizes action casing, collapses whitespace in username, and defaults blank inputs', () => {
    const fixedDate = new Date('2026-12-05T04:00:00.000Z'); // 12:00 PM Manila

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

    const stamp = formatStamp(STAMP_ACTIONS.RECOVER, longUsername, fixedDate);

    expect(stamp.length).toBeLessThanOrEqual(60);
    expect(stamp.startsWith('RECOVER ')).toBe(true);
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
    it('queries active customers with default sorting and pagination', async () => {
      builder.range.mockResolvedValue({
        data: [SAMPLE_CUSTOMER],
        count: 82,
        error: null,
      });

      const result = await listCustomers();

      expect(fromMock).toHaveBeenCalledWith(TABLES.CUSTOMER);
      expect(builder.select).toHaveBeenCalledWith(EXPECTED_COLUMNS, {
        count: 'exact',
      });
      expect(builder.eq).toHaveBeenCalledWith(
        'record_status',
        RECORD_STATUS.ACTIVE
      );
      expect(builder.order).toHaveBeenCalledWith('custno', { ascending: true });
      expect(builder.range).toHaveBeenCalledWith(0, 19);
      expect(result).toEqual({
        data: [SAMPLE_CUSTOMER],
        count: 82,
        error: null,
      });
    });

    it('supports INACTIVE and ALL status filters and rejects invalid statuses', async () => {
      builder.range.mockResolvedValue({
        data: [],
        count: 0,
        error: null,
      });

      await listCustomers({ status: RECORD_STATUS.INACTIVE });
      expect(builder.eq).toHaveBeenCalledWith(
        'record_status',
        RECORD_STATUS.INACTIVE
      );

      vi.clearAllMocks();
      builder = createBuilder();
      builder.range.mockResolvedValue({
        data: [SAMPLE_CUSTOMER],
        count: 1,
        error: null,
      });

      await listCustomers({ status: 'ALL' });
      expect(builder.eq).not.toHaveBeenCalled();

      for (const badStatus of ['DELETED', 'UNKNOWN']) {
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
      expect(builder.eq).toHaveBeenCalledWith(
        'record_status',
        RECORD_STATUS.ACTIVE
      );

      vi.clearAllMocks();
      builder = createBuilder();
      builder.range.mockResolvedValue({
        data: [SAMPLE_CUSTOMER],
        count: 1,
        error: null,
      });

      await getCustomers(USER_TYPES.ADMIN);
      expect(builder.eq).not.toHaveBeenCalled();

      vi.clearAllMocks();
      builder = createBuilder();
      builder.range.mockResolvedValue({
        data: [SAMPLE_CUSTOMER],
        count: 1,
        error: null,
      });

      await getCustomers(USER_TYPES.SUPERADMIN);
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
    it('inserts exact schema columns with ACTIVE status and ADD stamp', async () => {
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

      expect(fromMock).toHaveBeenCalledWith(TABLES.CUSTOMER);
      expect(builder.insert).toHaveBeenCalledTimes(1);
      const insertedPayload = builder.insert.mock.calls[0][0];
      expect(insertedPayload.custno).toBe('C0083');
      expect(insertedPayload.custname).toBe('Acme Corp');
      expect(insertedPayload.address).toBe('123 Main St');
      expect(insertedPayload.payterm).toBe('COD');
      expect(insertedPayload.record_status).toBe(RECORD_STATUS.ACTIVE);
      expect(insertedPayload.stamp).toMatch(
        /^ADD jdoe \d{4}-\d{2}-\d{2} \d{2}:\d{2} (AM|PM)$/
      );
      expect(insertedPayload.stamp.length).toBeLessThanOrEqual(60);
      expect(builder.select).toHaveBeenCalledWith(EXPECTED_COLUMNS);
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

      expect(fromMock).not.toHaveBeenCalled();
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
    it('updates editable fields and EDIT stamp while ignoring custno and record_status', async () => {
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
          record_status: 'INACTIVE',
          custname: ' Updated Name ',
          address: '   ',
          payterm: '45d',
        },
        'admin1'
      );

      expect(builder.update).toHaveBeenCalledTimes(1);
      const patch = builder.update.mock.calls[0][0];
      expect(patch).not.toHaveProperty('custno');
      expect(patch).not.toHaveProperty('record_status');
      expect(patch.custname).toBe('Updated Name');
      expect(patch.address).toBeNull();
      expect(patch.payterm).toBe('45D');
      expect(patch.stamp).toMatch(
        /^EDIT admin1 \d{4}-\d{2}-\d{2} \d{2}:\d{2} (AM|PM)$/
      );
      expect(builder.eq).toHaveBeenCalledWith('custno', 'C0001');
      expect(builder.select).toHaveBeenCalledWith(EXPECTED_COLUMNS);
      expect(res).toEqual({ data: updatedRow, count: 1, error: null });
    });

    it('rejects invalid custno, empty updates, oversized values, and invalid payterm', async () => {
      const cases = [
        ['', { custname: 'Valid' }],
        ['C0001', {}],
        ['C0001', { custno: 'C0002', record_status: 'INACTIVE' }],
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

      expect(fromMock).not.toHaveBeenCalled();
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
    it('sets record_status to INACTIVE with DELETE stamp and never calls delete()', async () => {
      const inactiveRow = {
        ...SAMPLE_CUSTOMER,
        record_status: RECORD_STATUS.INACTIVE,
      };
      builder.single.mockResolvedValue({ data: inactiveRow, error: null });

      const res = await softDeleteCustomer(' C0001 ', 'admin1');

      expect(builder.delete).not.toHaveBeenCalled();
      expect(builder.update).toHaveBeenCalledTimes(1);
      const patch = builder.update.mock.calls[0][0];
      expect(patch.record_status).toBe(RECORD_STATUS.INACTIVE);
      expect(patch.stamp).toMatch(
        /^DELETE admin1 \d{4}-\d{2}-\d{2} \d{2}:\d{2} (AM|PM)$/
      );
      expect(builder.eq).toHaveBeenCalledWith('custno', 'C0001');
      expect(builder.select).toHaveBeenCalledWith(EXPECTED_COLUMNS);
      expect(res).toEqual({ data: inactiveRow, count: 1, error: null });
    });

    it('validates custno and handles Supabase errors without throwing', async () => {
      const invalid = await softDeleteCustomer('', 'admin1');
      expect(invalid.data).toBeNull();
      expect(invalid.count).toBe(0);
      expect(invalid.error).toBeInstanceOf(Error);
      expect(fromMock).not.toHaveBeenCalled();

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
    it('sets record_status to ACTIVE with RECOVER stamp', async () => {
      builder.single.mockResolvedValue({
        data: SAMPLE_CUSTOMER,
        error: null,
      });

      const res = await restoreCustomer(' C0001 ', 'superadmin');

      expect(builder.update).toHaveBeenCalledTimes(1);
      const patch = builder.update.mock.calls[0][0];
      expect(patch.record_status).toBe(RECORD_STATUS.ACTIVE);
      expect(patch.stamp).toMatch(
        /^RECOVER superadmin \d{4}-\d{2}-\d{2} \d{2}:\d{2} (AM|PM)$/
      );
      expect(builder.eq).toHaveBeenCalledWith('custno', 'C0001');
      expect(builder.select).toHaveBeenCalledWith(EXPECTED_COLUMNS);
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
      expect(fromMock).not.toHaveBeenCalled();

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
