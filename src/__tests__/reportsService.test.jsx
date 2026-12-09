import { describe, it, expect, vi, beforeEach } from 'vitest';
import { VIEWS } from '../constants/cmsContract';

const { fromMock, queueBuilder, resetMockState } = vi.hoisted(() => {
  const state = {
    queue: [],
  };

  const createChainableBuilder = (resolution = { data: null, error: null }) => {
    const builder = {
      select: vi.fn(() => builder),
      eq: vi.fn(() => builder),
      or: vi.fn(() => builder),
      gt: vi.fn(() => builder),
      order: vi.fn(() => builder),
      limit: vi.fn(() => builder),
      insert: vi.fn(() => builder),
      update: vi.fn(() => builder),
      upsert: vi.fn(() => builder),
      delete: vi.fn(() => builder),
      then: (resolve, reject) =>
        Promise.resolve(resolution).then(resolve, reject),
    };
    return builder;
  };

  return {
    fromMock: vi.fn(() => {
      const next = state.queue.length
        ? state.queue.shift()
        : createChainableBuilder();
      return next;
    }),
    queueBuilder: (resolution, overrideSetup) => {
      const builder = createChainableBuilder(resolution);
      if (typeof overrideSetup === 'function') {
        overrideSetup(builder);
      }
      state.queue.push(builder);
      return builder;
    },
    resetMockState: () => {
      state.queue = [];
    },
  };
});

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    from: fromMock,
  },
}));

import {
  getCustomerSalesSummary,
  getTopCustomers,
  getProductRevenue,
} from '../services/reportsService';

const SAMPLE_CUSTOMER_SUMMARY = [
  {
    custno: 'C0001',
    custname: 'Acme Trading',
    is_deleted: false,
    stamp: 'ADD system 2026-12-01 09:00 AM',
    total_transactions: '5',
    total_spend: '12500.50',
    last_sale_date: '2026-11-20',
  },
  {
    custno: 'C0002',
    custname: 'Beta Hardware',
    is_deleted: false,
    stamp: 'ADD system 2026-12-01 09:01 AM',
    total_transactions: 0,
    total_spend: '0.00',
    last_sale_date: null,
  },
];

const SAMPLE_PRODUCT_REVENUE = [
  {
    prodcode: 'PC0001',
    description: 'Steel Pipe 1in',
    unit: 'mtr',
    current_unit_price: '250.75',
    total_quantity_sold: '40.00',
    total_revenue: '10030.00',
  },
  {
    prodcode: 'PC0002',
    description: 'Brass Valve',
    unit: 'pc',
    current_unit_price: null,
    total_quantity_sold: '0.00',
    total_revenue: '0.00',
  },
];

describe('reportsService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockState();
  });

  describe('getCustomerSalesSummary', () => {
    it('queries VIEWS.CUSTOMER_SALES_SUMMARY (is_deleted = false) with default descending total_spend sort', async () => {
      const builder = queueBuilder({
        data: SAMPLE_CUSTOMER_SUMMARY,
        error: null,
      });

      const result = await getCustomerSalesSummary();

      expect(fromMock).toHaveBeenCalledWith(VIEWS.CUSTOMER_SALES_SUMMARY);
      expect(builder.select).toHaveBeenCalledWith(
        'custno, custname, is_deleted, stamp, total_transactions, total_spend, last_sale_date'
      );
      expect(builder.eq).toHaveBeenCalledWith('is_deleted', false);
      expect(builder.or).not.toHaveBeenCalled();
      expect(builder.order).toHaveBeenNthCalledWith(1, 'total_spend', {
        ascending: false,
      });
      expect(builder.order).toHaveBeenNthCalledWith(2, 'custno', {
        ascending: true,
      });
      expect(builder.insert).not.toHaveBeenCalled();
      expect(builder.update).not.toHaveBeenCalled();
      expect(builder.upsert).not.toHaveBeenCalled();
      expect(builder.delete).not.toHaveBeenCalled();
      expect(result).toEqual({
        data: [
          {
            custno: 'C0001',
            custname: 'Acme Trading',
            is_deleted: false,
            stamp: 'ADD system 2026-12-01 09:00 AM',
            total_transactions: 5,
            total_spend: 12500.5,
            last_sale_date: '2026-11-20',
          },
          {
            custno: 'C0002',
            custname: 'Beta Hardware',
            is_deleted: false,
            stamp: 'ADD system 2026-12-01 09:01 AM',
            total_transactions: 0,
            total_spend: 0,
            last_sale_date: null,
          },
        ],
        error: null,
      });
    });

    it('sanitizes search punctuation and filters across custno and custname', async () => {
      const builder = queueBuilder({
        data: [SAMPLE_CUSTOMER_SUMMARY[0]],
        error: null,
      });

      const result = await getCustomerSalesSummary({ search: '  Acme, (C001) ' });

      expect(builder.or).toHaveBeenCalledWith(
        'custno.ilike.%Acme C001%,custname.ilike.%Acme C001%'
      );
      expect(result.error).toBeNull();
      expect(result.data).toHaveLength(1);
      expect(result.data[0].custno).toBe('C0001');
    });

    it('supports custom sortBy and ascending, avoids duplicate custno tie-breaker, and falls back on invalid sortBy', async () => {
      const custnoBuilder = queueBuilder({
        data: SAMPLE_CUSTOMER_SUMMARY,
        error: null,
      });

      await getCustomerSalesSummary({ sortBy: 'custno', ascending: true });

      expect(custnoBuilder.order).toHaveBeenCalledTimes(1);
      expect(custnoBuilder.order).toHaveBeenCalledWith('custno', {
        ascending: true,
      });

      const fallbackBuilder = queueBuilder({
        data: SAMPLE_CUSTOMER_SUMMARY,
        error: null,
      });

      await getCustomerSalesSummary({
        sortBy: 'invalid_column',
        ascending: true,
      });

      expect(fallbackBuilder.order).toHaveBeenNthCalledWith(1, 'total_spend', {
        ascending: true,
      });
      expect(fallbackBuilder.order).toHaveBeenNthCalledWith(2, 'custno', {
        ascending: true,
      });
    });

    it('normalizes Supabase query errors and thrown exceptions without throwing', async () => {
      queueBuilder({
        data: null,
        error: { message: 'View permission denied', code: '42501', status: 403 },
      });

      const errRes = await getCustomerSalesSummary();
      expect(errRes.data).toBeNull();
      expect(errRes.error).toBeInstanceOf(Error);
      expect(errRes.error.message).toBe('View permission denied');
      expect(errRes.error.code).toBe('42501');
      expect(errRes.error.status).toBe(403);

      queueBuilder(null, (builder) => {
        builder.order.mockImplementationOnce(() => builder);
        builder.order.mockRejectedValueOnce(new Error('Network error'));
      });

      const thrownRes = await getCustomerSalesSummary();
      expect(thrownRes.data).toBeNull();
      expect(thrownRes.error).toBeInstanceOf(Error);
      expect(thrownRes.error.message).toBe('Network error');
    });
  });

  describe('getTopCustomers', () => {
    it('queries VIEWS.CUSTOMER_SALES_SUMMARY (is_deleted = false) ordered by total_spend descending and enforces top-10 limit', async () => {
      const twelvePlusRows = [
        ...Array.from({ length: 12 }, (_, idx) => ({
          custno: `C${String(idx + 1).padStart(4, '0')}`,
          custname: `Customer ${idx + 1}`,
          is_deleted: false,
          total_transactions: idx + 1,
          total_spend: String((idx + 1) * 100),
          last_sale_date: '2026-12-01',
        })),
        {
          custno: 'C9999',
          custname: 'Zero Spend',
          is_deleted: false,
          total_transactions: 0,
          total_spend: '0.00',
          last_sale_date: null,
        },
        {
          custno: 'C9998',
          custname: 'Negative Spend',
          is_deleted: false,
          total_transactions: 1,
          total_spend: '-50.00',
          last_sale_date: null,
        },
      ];

      const builder = queueBuilder({
        data: twelvePlusRows,
        error: null,
      });

      const result = await getTopCustomers();

      expect(fromMock).toHaveBeenCalledWith(VIEWS.CUSTOMER_SALES_SUMMARY);
      expect(builder.eq).toHaveBeenCalledWith('is_deleted', false);
      expect(builder.gt).toHaveBeenCalledWith('total_spend', 0);
      expect(builder.order).toHaveBeenNthCalledWith(1, 'total_spend', {
        ascending: false,
      });
      expect(builder.order).toHaveBeenNthCalledWith(2, 'custno', {
        ascending: true,
      });
      expect(builder.limit).toHaveBeenCalledWith(10);
      expect(builder.insert).not.toHaveBeenCalled();
      expect(builder.delete).not.toHaveBeenCalled();

      expect(result.error).toBeNull();
      expect(result.data).toHaveLength(10);
      expect(result.data[0].custno).toBe('C0012');
      expect(result.data[0].total_spend).toBe(1200);
      expect(result.data[9].custno).toBe('C0003');
      expect(result.data[9].total_spend).toBe(300);
      expect(result.data.every((row) => row.total_spend > 0)).toBe(true);
    });

    it('supports a custom limit', async () => {
      const rows = [
        {
          custno: 'C0002',
          custname: 'Second',
          is_deleted: false,
          total_transactions: 2,
          total_spend: '500.00',
          last_sale_date: '2026-12-01',
        },
        {
          custno: 'C0001',
          custname: 'First',
          is_deleted: false,
          total_transactions: 4,
          total_spend: '900.00',
          last_sale_date: '2026-12-02',
        },
      ];
      const builder = queueBuilder({ data: rows, error: null });

      const result = await getTopCustomers(5);

      expect(builder.limit).toHaveBeenCalledWith(5);
      expect(result.error).toBeNull();
      expect(result.data.map((r) => r.custno)).toEqual(['C0001', 'C0002']);
    });

    it('rejects invalid limits before calling Supabase', async () => {
      for (const invalidLimit of [0, -1, 1.5, '10', null]) {
        const res = await getTopCustomers(invalidLimit);
        expect(res.data).toBeNull();
        expect(res.error).toBeInstanceOf(Error);
        expect(res.error.message).toBe('Limit must be a positive integer.');
      }

      expect(fromMock).not.toHaveBeenCalled();
    });

    it('normalizes Supabase errors and thrown exceptions in getTopCustomers', async () => {
      queueBuilder({
        data: null,
        error: { message: 'Database unavailable', status: 503 },
      });

      const errRes = await getTopCustomers();
      expect(errRes.data).toBeNull();
      expect(errRes.error).toBeInstanceOf(Error);
      expect(errRes.error.message).toBe('Database unavailable');
      expect(errRes.error.status).toBe(503);

      queueBuilder(null, (builder) => {
        builder.limit.mockRejectedValueOnce(new Error('Request aborted'));
      });

      const thrownRes = await getTopCustomers();
      expect(thrownRes.data).toBeNull();
      expect(thrownRes.error).toBeInstanceOf(Error);
      expect(thrownRes.error.message).toBe('Request aborted');
    });
  });

  describe('getProductRevenue', () => {
    it('queries VIEWS.PRODUCT_REVENUE with lowercase prodcode and normalizes numeric fields', async () => {
      const builder = queueBuilder({
        data: SAMPLE_PRODUCT_REVENUE,
        error: null,
      });

      const result = await getProductRevenue();

      expect(fromMock).toHaveBeenCalledWith(VIEWS.PRODUCT_REVENUE);
      expect(builder.select).toHaveBeenCalledWith(
        'prodcode, description, unit, current_unit_price, total_quantity_sold, total_revenue'
      );
      expect(builder.or).not.toHaveBeenCalled();
      expect(builder.order).toHaveBeenNthCalledWith(1, 'total_revenue', {
        ascending: false,
      });
      expect(builder.order).toHaveBeenNthCalledWith(2, 'prodcode', {
        ascending: true,
      });
      expect(builder.insert).not.toHaveBeenCalled();
      expect(builder.delete).not.toHaveBeenCalled();
      expect(result).toEqual({
        data: [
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
        ],
        error: null,
      });
    });

    it('sanitizes search punctuation and filters across prodcode and description', async () => {
      const builder = queueBuilder({
        data: [SAMPLE_PRODUCT_REVENUE[0]],
        error: null,
      });

      const result = await getProductRevenue({ search: '  Steel, (PC0001) ' });

      expect(builder.or).toHaveBeenCalledWith(
        'prodcode.ilike.%Steel PC0001%,description.ilike.%Steel PC0001%'
      );
      expect(result.error).toBeNull();
      expect(result.data).toHaveLength(1);
      expect(result.data[0].prodcode).toBe('PC0001');
    });

    it('supports custom sortBy and ascending, avoids duplicate prodcode tie-breaker, and falls back on invalid sortBy', async () => {
      const prodcodeBuilder = queueBuilder({
        data: SAMPLE_PRODUCT_REVENUE,
        error: null,
      });

      await getProductRevenue({ sortBy: 'prodcode', ascending: true });

      expect(prodcodeBuilder.order).toHaveBeenCalledTimes(1);
      expect(prodcodeBuilder.order).toHaveBeenCalledWith('prodcode', {
        ascending: true,
      });

      const fallbackBuilder = queueBuilder({
        data: SAMPLE_PRODUCT_REVENUE,
        error: null,
      });

      await getProductRevenue({
        sortBy: 'unknown_col',
        ascending: true,
      });

      expect(fallbackBuilder.order).toHaveBeenNthCalledWith(1, 'total_revenue', {
        ascending: true,
      });
      expect(fallbackBuilder.order).toHaveBeenNthCalledWith(2, 'prodcode', {
        ascending: true,
      });
    });

    it('falls back to product_current_price + salesdetail_active aggregation when product_revenue view is absent', async () => {
      // 1. product_revenue fails (not migrated on live DB yet)
      queueBuilder({
        data: null,
        error: { message: 'Could not find table public.product_revenue', code: 'PGRST205' },
      });
      // 2. product_current_price succeeds
      queueBuilder({
        data: [
          {
            prodcode: 'PC0001',
            description: 'Desktop Computer',
            unit: 'pc',
            unitprice: '454.54',
          },
          {
            prodcode: 'MD0001',
            description: 'Modem Adapter',
            unit: 'ea',
            unitprice: '131.65',
          },
        ],
        error: null,
      });
      // 3. salesdetail_active succeeds
      queueBuilder({
        data: [
          { transno: 'TR000001', prodcode: 'PC0001', quantity: '2' },
          { transno: 'TR000002', prodcode: 'PC0001', quantity: '3' },
        ],
        error: null,
      });

      const res = await getProductRevenue();

      expect(fromMock).toHaveBeenNthCalledWith(1, VIEWS.PRODUCT_REVENUE);
      expect(fromMock).toHaveBeenNthCalledWith(2, VIEWS.PRODUCT_CURRENT_PRICE);
      expect(fromMock).toHaveBeenNthCalledWith(3, VIEWS.SALES_DETAIL_ACTIVE);
      expect(res.error).toBeNull();
      expect(res.data).toEqual([
        {
          prodcode: 'PC0001',
          description: 'Desktop Computer',
          unit: 'pc',
          current_unit_price: 454.54,
          total_quantity_sold: 5,
          total_revenue: 2272.7,
        },
        {
          prodcode: 'MD0001',
          description: 'Modem Adapter',
          unit: 'ea',
          current_unit_price: 131.65,
          total_quantity_sold: 0,
          total_revenue: 0,
        },
      ]);
    });

    it('normalizes Supabase errors when both product_revenue and fallback fail', async () => {
      queueBuilder({
        data: null,
        error: { message: 'View missing', code: '42P01' },
      });
      queueBuilder({
        data: null,
        error: { message: 'Fallback price fail', code: '42501', status: 403 },
      });
      queueBuilder({
        data: null,
        error: { message: 'Product fallback denied', code: '42501', status: 403 },
      });

      const errRes = await getProductRevenue();
      expect(errRes.data).toBeNull();
      expect(errRes.error).toBeInstanceOf(Error);
      expect(errRes.error.message).toBe('Product fallback denied');
      expect(errRes.error.code).toBe('42501');
      expect(errRes.error.status).toBe(403);
    });
  });
});
