import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TABLES, VIEWS } from '../constants/cmsContract';

const { fromMock, writeSpies, resetRouter, queueResponse, getCallHistory } =
  vi.hoisted(() => {
    const state = {
      queues: new Map(),
      history: [],
    };

    const spies = {
      insert: vi.fn(),
      update: vi.fn(),
      upsert: vi.fn(),
      delete: vi.fn(),
    };

    function reset() {
      state.queues = new Map();
      state.history = [];
    }

    function enqueue(table, responder) {
      if (!state.queues.has(table)) {
        state.queues.set(table, []);
      }
      state.queues.get(table).push(responder);
    }

    function consume(table, record) {
      const list = state.queues.get(table) || [];
      const responder = list.shift();
      if (typeof responder === 'function') {
        return Promise.resolve().then(() => responder(record));
      }
      if (responder !== undefined) {
        return Promise.resolve(responder);
      }
      return Promise.resolve({ data: [], count: 0, error: null });
    }

    const from = vi.fn((table) => {
      const record = {
        table,
        calls: [],
      };
      state.history.push(record);

      const builder = {
        select: vi.fn((...args) => {
          record.calls.push(['select', ...args]);
          return builder;
        }),
        eq: vi.fn((...args) => {
          record.calls.push(['eq', ...args]);
          return builder;
        }),
        in: vi.fn((...args) => {
          record.calls.push(['in', ...args]);
          return builder;
        }),
        lte: vi.fn((...args) => {
          record.calls.push(['lte', ...args]);
          return builder;
        }),
        or: vi.fn((...args) => {
          record.calls.push(['or', ...args]);
          return builder;
        }),
        order: vi.fn((...args) => {
          record.calls.push(['order', ...args]);
          return builder;
        }),
        range: vi.fn((...args) => {
          record.calls.push(['range', ...args]);
          return builder;
        }),
        limit: vi.fn((...args) => {
          record.calls.push(['limit', ...args]);
          return builder;
        }),
        maybeSingle: vi.fn((...args) => {
          record.calls.push(['maybeSingle', ...args]);
          return consume(table, record);
        }),
        single: vi.fn((...args) => {
          record.calls.push(['single', ...args]);
          return consume(table, record);
        }),
        insert: vi.fn((...args) => {
          spies.insert(table, ...args);
          record.calls.push(['insert', ...args]);
          return builder;
        }),
        update: vi.fn((...args) => {
          spies.update(table, ...args);
          record.calls.push(['update', ...args]);
          return builder;
        }),
        upsert: vi.fn((...args) => {
          spies.upsert(table, ...args);
          record.calls.push(['upsert', ...args]);
          return builder;
        }),
        delete: vi.fn((...args) => {
          spies.delete(table, ...args);
          record.calls.push(['delete', ...args]);
          return builder;
        }),
        then: (onFulfilled, onRejected) =>
          consume(table, record).then(onFulfilled, onRejected),
      };

      return builder;
    });

    return {
      fromMock: from,
      writeSpies: spies,
      resetRouter: reset,
      queueResponse: enqueue,
      getCallHistory: () => state.history,
    };
  });

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    from: fromMock,
  },
}));

import {
  getAllSales,
  getSalesByCustomer,
  getSalesDetail,
} from '../services/salesService';
import {
  getProducts,
  getPriceHistory,
  getCurrentPrice,
  addPriceHistory,
  updatePriceHistory,
} from '../services/productService';

const SAMPLE_SALE_1 = {
  transno: 'TR000124',
  salesdate: '2010-08-15',
  custno: 'C0001',
  empno: '00005',
  stamp: 'ADD system 2026-12-01 09:00 AM',
};

const SAMPLE_SALE_2 = {
  transno: 'TR000090',
  salesdate: '2010-06-10',
  custno: 'C0002',
  empno: '00015',
  stamp: 'ADD system 2026-12-01 09:00 AM',
};

function assertZeroWriteMutations() {
  expect(writeSpies.insert).not.toHaveBeenCalled();
  expect(writeSpies.update).not.toHaveBeenCalled();
  expect(writeSpies.upsert).not.toHaveBeenCalled();
  expect(writeSpies.delete).not.toHaveBeenCalled();
}

describe('PR #28 & Price Editing Guardrails (salesService & productService)', () => {
  it('keeps salesService strictly read-only and forbids hard-delete/console.log across both services', () => {
    const salesSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/salesService.js'),
      'utf8'
    );
    expect(salesSource).toContain("from '../constants/cmsContract'");
    expect(salesSource).not.toMatch(/\.insert\s*\(/);
    expect(salesSource).not.toMatch(/\.update\s*\(/);
    expect(salesSource).not.toMatch(/\.upsert\s*\(/);
    expect(salesSource).not.toMatch(/\.delete\s*\(/);
    expect(salesSource).not.toMatch(/\bDELETE\s+FROM\b/i);
    expect(salesSource).not.toMatch(/\bTRUNCATE\b/i);
    expect(salesSource).not.toMatch(/\bconsole\.log\b/);

    const productSource = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/productService.js'),
      'utf8'
    );
    expect(productSource).toContain("from '../constants/cmsContract'");
    expect(productSource).not.toMatch(/\.delete\s*\(/);
    expect(productSource).not.toMatch(/\bDELETE\s+FROM\b/i);
    expect(productSource).not.toMatch(/\bTRUNCATE\b/i);
    expect(productSource).not.toMatch(/\bconsole\.log\b/);
  });
});

describe('salesService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRouter();
  });

  afterEach(() => {
    assertZeroWriteMutations();
  });

  describe('getAllSales', () => {
    it('queries VIEWS.SALES_ACTIVE ordered by salesdate descending with default pagination', async () => {
      queueResponse(VIEWS.SALES_ACTIVE, {
        data: [SAMPLE_SALE_1, SAMPLE_SALE_2],
        count: 124,
        error: null,
      });

      const result = await getAllSales();

      expect(fromMock).toHaveBeenCalledWith(VIEWS.SALES_ACTIVE);
      const [call] = getCallHistory();
      expect(call.calls).toContainEqual([
        'select',
        'transno, salesdate, custno, empno, stamp',
        { count: 'exact' },
      ]);
      expect(call.calls).toContainEqual([
        'order',
        'salesdate',
        { ascending: false },
      ]);
      expect(call.calls).toContainEqual(['range', 0, 19]);
      expect(result).toEqual({
        data: [SAMPLE_SALE_1, SAMPLE_SALE_2],
        count: 124,
        error: null,
      });
    });

    it('applies sanitized search, custno filter, and custom pagination', async () => {
      queueResponse(VIEWS.SALES_ACTIVE, {
        data: [SAMPLE_SALE_1],
        count: 1,
        error: null,
      });

      const result = await getAllSales({
        search: ' TR00, (124) ',
        custno: ' C0001 ',
        page: 2,
        pageSize: 15,
      });

      const [call] = getCallHistory();
      expect(call.calls).toContainEqual(['eq', 'custno', 'C0001']);
      expect(call.calls).toContainEqual([
        'or',
        'transno.ilike.%TR00 124%,custno.ilike.%TR00 124%,empno.ilike.%TR00 124%',
      ]);
      expect(call.calls).toContainEqual(['range', 15, 29]);
      expect(result).toEqual({
        data: [SAMPLE_SALE_1],
        count: 1,
        error: null,
      });
    });

    it('validates pagination and custno bounds without querying Supabase', async () => {
      const invalidCases = [
        { page: 0 },
        { page: -1 },
        { pageSize: 0 },
        { pageSize: 101 },
        { custno: 'C12345' },
      ];

      for (const opts of invalidCases) {
        const res = await getAllSales(opts);
        expect(res.data).toBeNull();
        expect(res.count).toBe(0);
        expect(res.error).toBeInstanceOf(Error);
      }

      expect(fromMock).not.toHaveBeenCalled();
    });

    it('normalizes Supabase errors and thrown exceptions', async () => {
      queueResponse(VIEWS.SALES_ACTIVE, {
        data: null,
        count: null,
        error: { message: 'Permission denied', code: '42501', status: 403 },
      });

      const errRes = await getAllSales();
      expect(errRes.data).toBeNull();
      expect(errRes.count).toBe(0);
      expect(errRes.error).toBeInstanceOf(Error);
      expect(errRes.error.message).toBe('Permission denied');
      expect(errRes.error.code).toBe('42501');

      queueResponse(VIEWS.SALES_ACTIVE, () =>
        Promise.reject(new Error('Network fail'))
      );
      const thrownRes = await getAllSales();
      expect(thrownRes.data).toBeNull();
      expect(thrownRes.count).toBe(0);
      expect(thrownRes.error.message).toBe('Network fail');
    });
  });

  describe('getSalesByCustomer', () => {
    it('queries VIEWS.SALES_ACTIVE filtered by trimmed custno ordered by salesdate descending', async () => {
      queueResponse(VIEWS.SALES_ACTIVE, {
        data: [SAMPLE_SALE_1],
        count: 1,
        error: null,
      });

      const result = await getSalesByCustomer(' C0001 ');

      expect(fromMock).toHaveBeenCalledWith(VIEWS.SALES_ACTIVE);
      const [call] = getCallHistory();
      expect(call.calls).toContainEqual(['eq', 'custno', 'C0001']);
      expect(call.calls).toContainEqual([
        'order',
        'salesdate',
        { ascending: false },
      ]);
      expect(result).toEqual({
        data: [SAMPLE_SALE_1],
        count: 1,
        error: null,
      });
    });

    it('rejects blank or oversized custno without calling Supabase', async () => {
      for (const badCustNo of ['', '   ', 'C00001', null]) {
        const res = await getSalesByCustomer(badCustNo);
        expect(res.data).toBeNull();
        expect(res.count).toBe(0);
        expect(res.error).toBeInstanceOf(Error);
      }
      expect(fromMock).not.toHaveBeenCalled();
    });

    it('normalizes Supabase errors and exceptions', async () => {
      queueResponse(VIEWS.SALES_ACTIVE, {
        data: null,
        count: null,
        error: { message: 'Query error' },
      });
      const errRes = await getSalesByCustomer('C0001');
      expect(errRes.error.message).toBe('Query error');

      queueResponse(VIEWS.SALES_ACTIVE, () => {
        throw new Error('Unexpected throw');
      });
      const thrownRes = await getSalesByCustomer('C0001');
      expect(thrownRes.error.message).toBe('Unexpected throw');
    });
  });

  describe('getSalesDetail', () => {
    it('resolves products, effective pricehist_active (effdate <= salesdate), product_current_price fallback, line subtotals, and invoiceTotal', async () => {
      queueResponse(VIEWS.SALES_ACTIVE, {
        data: {
          transno: 'TR000050',
          salesdate: '2010-07-15',
          custno: 'C0001',
          empno: '00005',
          stamp: 'ADD system 2026-12-01 09:00 AM',
        },
        error: null,
      });
      queueResponse(VIEWS.SALES_DETAIL_ACTIVE, {
        data: [
          { transno: 'TR000050', prodcode: 'PC0001', quantity: '2.00' },
          { transno: 'TR000050', prodcode: 'MD0001', quantity: '3.50' },
        ],
        error: null,
      });
      queueResponse(VIEWS.PRODUCT_ACTIVE, {
        data: [
          { prodcode: 'PC0001', description: 'Desktop Computer', unit: 'pc' },
          { prodcode: 'MD0001', description: 'Modem Adapter', unit: 'ea' },
        ],
        error: null,
      });
      queueResponse(VIEWS.PRICE_HIST_ACTIVE, {
        data: [
          { prodcode: 'PC0001', effdate: '2010-01-01', unitprice: '400.00' },
          { prodcode: 'PC0001', effdate: '2010-07-12', unitprice: '454.54' },
        ],
        error: null,
      });
      queueResponse(VIEWS.PRODUCT_CURRENT_PRICE, {
        data: [
          {
            prodcode: 'MD0001',
            description: 'Modem Adapter',
            unit: 'ea',
            unitprice: '131.65',
            current_unit_price: '131.65',
            effdate: '2010-08-01',
            current_eff_date: '2010-08-01',
          },
        ],
        error: null,
      });

      const result = await getSalesDetail(' TR000050 ');

      expect(result.error).toBeNull();
      expect(result.count).toBe(2);
      expect(result.data).toEqual({
        transno: 'TR000050',
        salesdate: '2010-07-15',
        custno: 'C0001',
        empno: '00005',
        stamp: 'ADD system 2026-12-01 09:00 AM',
        sale: {
          transno: 'TR000050',
          salesdate: '2010-07-15',
          custno: 'C0001',
          empno: '00005',
          stamp: 'ADD system 2026-12-01 09:00 AM',
        },
        items: [
          {
            transno: 'TR000050',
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
            transno: 'TR000050',
            prodcode: 'MD0001',
            description: 'Modem Adapter',
            unit: 'ea',
            quantity: 3.5,
            unitprice: 131.65,
            effdate: '2010-08-01',
            priceSource: VIEWS.PRODUCT_CURRENT_PRICE,
            subtotal: 460.78,
          },
        ],
        invoiceTotal: 1369.86,
      });

      const history = getCallHistory();
      const priceHistCall = history.find(
        (c) => c.table === VIEWS.PRICE_HIST_ACTIVE
      );
      expect(priceHistCall.calls).toContainEqual([
        'lte',
        'effdate',
        '2010-07-15',
      ]);
      const fallbackCall = history.find(
        (c) => c.table === VIEWS.PRODUCT_CURRENT_PRICE
      );
      expect(fallbackCall.calls).toContainEqual(['in', 'prodcode', ['MD0001']]);
    });

    it('returns null data with count 0 when transaction does not exist', async () => {
      queueResponse(VIEWS.SALES_ACTIVE, { data: null, error: null });

      const res = await getSalesDetail('TR999999');
      expect(res).toEqual({ data: null, count: 0, error: null });
    });

    it('returns empty items and 0 invoiceTotal when transaction has no line items', async () => {
      queueResponse(VIEWS.SALES_ACTIVE, { data: SAMPLE_SALE_1, error: null });
      queueResponse(VIEWS.SALES_DETAIL_ACTIVE, { data: [], error: null });

      const res = await getSalesDetail('TR000124');
      expect(res).toEqual({
        data: {
          ...SAMPLE_SALE_1,
          sale: SAMPLE_SALE_1,
          items: [],
          invoiceTotal: 0,
        },
        count: 0,
        error: null,
      });
    });

    it('rejects invalid transno and normalizes Supabase query errors', async () => {
      for (const badTransNo of ['', '   ', 'TR0000001']) {
        const invalid = await getSalesDetail(badTransNo);
        expect(invalid.data).toBeNull();
        expect(invalid.count).toBe(0);
        expect(invalid.error).toBeInstanceOf(Error);
      }
      expect(fromMock).not.toHaveBeenCalled();

      queueResponse(VIEWS.SALES_ACTIVE, { data: SAMPLE_SALE_1, error: null });
      queueResponse(VIEWS.SALES_DETAIL_ACTIVE, {
        data: null,
        error: { message: 'Failed to read salesdetail' },
      });

      const errRes = await getSalesDetail('TR000124');
      expect(errRes.data).toBeNull();
      expect(errRes.count).toBe(0);
      expect(errRes.error.message).toBe('Failed to read salesdetail');
    });
  });
});

describe('productService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRouter();
  });

  describe('getProducts, getPriceHistory, and getCurrentPrice', () => {
    afterEach(() => {
      assertZeroWriteMutations();
    });

    it('queries VIEWS.PRODUCT_CURRENT_PRICE with optional sanitized search', async () => {
      queueResponse(VIEWS.PRODUCT_CURRENT_PRICE, {
        data: [
          {
            prodcode: 'PC0001',
            description: 'Desktop Computer',
            unit: 'pc',
            stamp: 'ADD system 2026-12-01 09:00 AM',
            unitprice: '454.54',
            current_unit_price: '454.54',
            effdate: '2010-07-12',
            current_eff_date: '2010-07-12',
          },
        ],
        count: 1,
        error: null,
      });

      const result = await getProducts({ search: ' Desk, (PC) ' });

      expect(fromMock).toHaveBeenCalledWith(VIEWS.PRODUCT_CURRENT_PRICE);
      const [call] = getCallHistory();
      expect(call.calls).toContainEqual([
        'or',
        'prodcode.ilike.%Desk PC%,description.ilike.%Desk PC%,unit.ilike.%Desk PC%',
      ]);
      expect(call.calls).toContainEqual([
        'order',
        'prodcode',
        { ascending: true },
      ]);
      expect(result).toEqual({
        data: [
          {
            prodcode: 'PC0001',
            description: 'Desktop Computer',
            unit: 'pc',
            stamp: 'ADD system 2026-12-01 09:00 AM',
            unitprice: 454.54,
            current_unit_price: 454.54,
            effdate: '2010-07-12',
            current_eff_date: '2010-07-12',
          },
        ],
        count: 1,
        error: null,
      });
    });

    it('falls back safely to VIEWS.PRODUCT_ACTIVE + VIEWS.PRICE_HIST_ACTIVE when view fails', async () => {
      queueResponse(VIEWS.PRODUCT_CURRENT_PRICE, {
        data: null,
        count: null,
        error: { message: 'View not found', code: '42P01' },
      });
      queueResponse(VIEWS.PRODUCT_ACTIVE, {
        data: [
          {
            prodcode: 'PC0001',
            description: 'Desktop Computer',
            unit: 'pc',
            stamp: 'ADD system 2026-12-01 09:00 AM',
          },
          {
            prodcode: 'PC0002',
            description: 'Monitor 24in',
            unit: 'ea',
            stamp: 'ADD system 2026-12-01 09:00 AM',
          },
        ],
        count: 2,
        error: null,
      });
      queueResponse(VIEWS.PRICE_HIST_ACTIVE, {
        data: [
          { prodcode: 'PC0001', effdate: '2010-01-01', unitprice: '400.00' },
          { prodcode: 'PC0001', effdate: '2010-07-12', unitprice: '454.54' },
          { prodcode: 'PC0002', effdate: '2010-07-12', unitprice: '197.99' },
        ],
        error: null,
      });

      const result = await getProducts();

      expect(result.error).toBeNull();
      expect(result.count).toBe(2);
      expect(result.data).toEqual([
        {
          prodcode: 'PC0001',
          description: 'Desktop Computer',
          unit: 'pc',
          stamp: 'ADD system 2026-12-01 09:00 AM',
          unitprice: 454.54,
          current_unit_price: 454.54,
          effdate: '2010-07-12',
          current_eff_date: '2010-07-12',
        },
        {
          prodcode: 'PC0002',
          description: 'Monitor 24in',
          unit: 'ea',
          stamp: 'ADD system 2026-12-01 09:00 AM',
          unitprice: 197.99,
          current_unit_price: 197.99,
          effdate: '2010-07-12',
          current_eff_date: '2010-07-12',
        },
      ]);
    });

    it('returns normalized error if both view and fallback fail', async () => {
      queueResponse(VIEWS.PRODUCT_CURRENT_PRICE, () =>
        Promise.reject(new Error('View failure'))
      );
      queueResponse(VIEWS.PRODUCT_ACTIVE, {
        data: null,
        count: null,
        error: { message: 'Product table blocked', status: 403 },
      });

      const res = await getProducts();
      expect(res.data).toBeNull();
      expect(res.count).toBe(0);
      expect(res.error).toBeInstanceOf(Error);
      expect(res.error.message).toBe('Product table blocked');
    });
  });

  describe('getPriceHistory', () => {
    it('queries VIEWS.PRICE_HIST_ACTIVE filtered by trimmed prodcode ordered by effdate descending', async () => {
      queueResponse(VIEWS.PRICE_HIST_ACTIVE, {
        data: [
          {
            effdate: '2010-07-12',
            prodcode: 'PC0001',
            unitprice: '454.54',
            stamp: 'ADD system 2026-12-01 09:00 AM',
          },
          {
            effdate: '2010-01-01',
            prodcode: 'PC0001',
            unitprice: '400.00',
            stamp: 'ADD system 2026-12-01 09:00 AM',
          },
        ],
        count: 2,
        error: null,
      });

      const result = await getPriceHistory(' PC0001 ');

      expect(fromMock).toHaveBeenCalledWith(VIEWS.PRICE_HIST_ACTIVE);
      const [call] = getCallHistory();
      expect(call.calls).toContainEqual(['eq', 'prodcode', 'PC0001']);
      expect(call.calls).toContainEqual([
        'order',
        'effdate',
        { ascending: false },
      ]);
      expect(result).toEqual({
        data: [
          {
            effdate: '2010-07-12',
            prodcode: 'PC0001',
            unitprice: 454.54,
            stamp: 'ADD system 2026-12-01 09:00 AM',
          },
          {
            effdate: '2010-01-01',
            prodcode: 'PC0001',
            unitprice: 400,
            stamp: 'ADD system 2026-12-01 09:00 AM',
          },
        ],
        count: 2,
        error: null,
      });
    });

    it('validates prodcode and normalizes errors', async () => {
      for (const badCode of ['', '   ', 'PC00001']) {
        const res = await getPriceHistory(badCode);
        expect(res.data).toBeNull();
        expect(res.count).toBe(0);
        expect(res.error).toBeInstanceOf(Error);
      }
      expect(fromMock).not.toHaveBeenCalled();

      queueResponse(VIEWS.PRICE_HIST_ACTIVE, {
        data: null,
        count: null,
        error: { message: 'Price history error' },
      });
      const errRes = await getPriceHistory('PC0001');
      expect(errRes.error.message).toBe('Price history error');
    });
  });

  describe('getCurrentPrice', () => {
    it('resolves latest unitprice from VIEWS.PRODUCT_CURRENT_PRICE and handles missing product', async () => {
      queueResponse(VIEWS.PRODUCT_CURRENT_PRICE, {
        data: {
          prodcode: 'MD0001',
          description: 'Modem Adapter',
          unit: 'ea',
          stamp: 'ADD system 2026-12-01 09:00 AM',
          unitprice: '131.65',
          current_unit_price: '131.65',
          effdate: '2010-08-01',
          current_eff_date: '2010-08-01',
        },
        error: null,
      });

      const found = await getCurrentPrice(' MD0001 ');
      expect(found).toEqual({
        data: {
          prodcode: 'MD0001',
          description: 'Modem Adapter',
          unit: 'ea',
          stamp: 'ADD system 2026-12-01 09:00 AM',
          unitprice: 131.65,
          current_unit_price: 131.65,
          effdate: '2010-08-01',
          current_eff_date: '2010-08-01',
        },
        count: 1,
        error: null,
      });

      queueResponse(VIEWS.PRODUCT_CURRENT_PRICE, { data: null, error: null });
      const missing = await getCurrentPrice('NONE01');
      expect(missing).toEqual({ data: null, count: 0, error: null });
    });

    it('falls back to VIEWS.PRICE_HIST_ACTIVE ordered by effdate descending limit(1) when view fails', async () => {
      queueResponse(VIEWS.PRODUCT_CURRENT_PRICE, {
        data: null,
        error: { message: 'View unavailable' },
      });
      queueResponse(VIEWS.PRICE_HIST_ACTIVE, {
        data: {
          effdate: '2010-08-01',
          prodcode: 'MD0001',
          unitprice: '131.65',
          stamp: 'ADD system 2026-12-01 09:00 AM',
        },
        error: null,
      });

      const res = await getCurrentPrice('MD0001');

      expect(res).toEqual({
        data: {
          prodcode: 'MD0001',
          effdate: '2010-08-01',
          current_eff_date: '2010-08-01',
          unitprice: 131.65,
          current_unit_price: 131.65,
          stamp: 'ADD system 2026-12-01 09:00 AM',
        },
        count: 1,
        error: null,
      });

      const fallbackCall = getCallHistory().find(
        (c) => c.table === VIEWS.PRICE_HIST_ACTIVE
      );
      expect(fallbackCall.calls).toContainEqual([
        'order',
        'effdate',
        { ascending: false },
      ]);
      expect(fallbackCall.calls).toContainEqual(['limit', 1]);
    });

    it('rejects invalid prodcode and normalizes errors when both view and fallback fail', async () => {
      const invalid = await getCurrentPrice('INVALID7');
      expect(invalid.data).toBeNull();
      expect(invalid.count).toBe(0);
      expect(invalid.error).toBeInstanceOf(Error);
      expect(fromMock).not.toHaveBeenCalled();

      queueResponse(VIEWS.PRODUCT_CURRENT_PRICE, {
        data: null,
        error: { message: 'View error' },
      });
      queueResponse(VIEWS.PRICE_HIST_ACTIVE, {
        data: null,
        error: { message: 'Fallback error' },
      });

      const errRes = await getCurrentPrice('PC0001');
      expect(errRes.data).toBeNull();
      expect(errRes.count).toBe(0);
      expect(errRes.error.message).toBe('Fallback error');
    });
  });

  describe('addPriceHistory & updatePriceHistory', () => {
    it('inserts a new pricehist row with is_deleted = false and normalizes numeric unitprice', async () => {
      queueResponse(TABLES.PRICE_HIST, {
        data: {
          effdate: '2026-12-10',
          prodcode: 'PC0001',
          unitprice: '499.95',
          stamp: 'ADD staff 2026-12-10 05:00 PM',
        },
        error: null,
      });

      const res = await addPriceHistory({
        prodcode: ' PC0001 ',
        effdate: ' 2026-12-10 ',
        unitprice: 499.954,
      });

      expect(fromMock).toHaveBeenCalledWith(TABLES.PRICE_HIST);
      const [call] = getCallHistory();
      expect(call.calls).toContainEqual([
        'insert',
        {
          prodcode: 'PC0001',
          effdate: '2026-12-10',
          unitprice: 499.95,
          is_deleted: false,
        },
      ]);
      expect(writeSpies.delete).not.toHaveBeenCalled();
      expect(res).toEqual({
        data: {
          effdate: '2026-12-10',
          prodcode: 'PC0001',
          unitprice: 499.95,
          stamp: 'ADD staff 2026-12-10 05:00 PM',
        },
        count: 1,
        error: null,
      });
    });

    it('returns a friendly error for duplicate (prodcode, effdate) 23505 conflicts', async () => {
      queueResponse(TABLES.PRICE_HIST, {
        data: null,
        error: { code: '23505', message: 'duplicate key value violates unique constraint' },
      });

      const res = await addPriceHistory({
        prodcode: 'PC0001',
        effdate: '2010-07-12',
        unitprice: 510,
      });

      expect(res.data).toBeNull();
      expect(res.count).toBe(0);
      expect(res.error).toBeInstanceOf(Error);
      expect(res.error.message).toMatch(/already exists.*Edit the existing price/i);
    });

    it('validates prodcode, calendar effdate, and positive unitprice before querying Supabase', async () => {
      const invalidCases = [
        { prodcode: '', effdate: '2026-12-10', unitprice: 10 },
        { prodcode: 'TOOLONG7', effdate: '2026-12-10', unitprice: 10 },
        { prodcode: 'PC0001', effdate: '', unitprice: 10 },
        { prodcode: 'PC0001', effdate: '2026-02-31', unitprice: 10 },
        { prodcode: 'PC0001', effdate: '2026-12-10', unitprice: 0 },
        { prodcode: 'PC0001', effdate: '2026-12-10', unitprice: -5 },
        { prodcode: 'PC0001', effdate: '2026-12-10', unitprice: '' },
      ];

      for (const payload of invalidCases) {
        const addRes = await addPriceHistory(payload);
        expect(addRes.data).toBeNull();
        expect(addRes.error).toBeInstanceOf(Error);

        const updRes = await updatePriceHistory(payload);
        expect(updRes.data).toBeNull();
        expect(updRes.error).toBeInstanceOf(Error);
      }

      expect(fromMock).not.toHaveBeenCalled();
    });

    it('updates unitprice for an active pricehist row keyed by prodcode, effdate, and is_deleted = false', async () => {
      queueResponse(TABLES.PRICE_HIST, {
        data: {
          effdate: '2010-07-12',
          prodcode: 'PC0001',
          unitprice: '525.00',
          stamp: 'EDIT staff 2026-12-10 05:05 PM',
        },
        error: null,
      });

      const res = await updatePriceHistory({
        prodcode: 'PC0001',
        effdate: '2010-07-12',
        unitprice: '525.00',
      });

      expect(fromMock).toHaveBeenCalledWith(TABLES.PRICE_HIST);
      const [call] = getCallHistory();
      expect(call.calls).toContainEqual(['update', { unitprice: 525 }]);
      expect(call.calls).toContainEqual(['eq', 'prodcode', 'PC0001']);
      expect(call.calls).toContainEqual(['eq', 'effdate', '2010-07-12']);
      expect(call.calls).toContainEqual(['eq', 'is_deleted', false]);
      expect(writeSpies.delete).not.toHaveBeenCalled();
      expect(res).toEqual({
        data: {
          effdate: '2010-07-12',
          prodcode: 'PC0001',
          unitprice: 525,
          stamp: 'EDIT staff 2026-12-10 05:05 PM',
        },
        count: 1,
        error: null,
      });
    });

    it('normalizes Supabase errors on updatePriceHistory', async () => {
      queueResponse(TABLES.PRICE_HIST, {
        data: null,
        error: { message: 'RLS policy blocked update', code: '42501', status: 403 },
      });

      const res = await updatePriceHistory({
        prodcode: 'PC0001',
        effdate: '2010-07-12',
        unitprice: 550,
      });

      expect(res.data).toBeNull();
      expect(res.count).toBe(0);
      expect(res.error.message).toBe('RLS policy blocked update');
      expect(res.error.code).toBe('42501');
    });
  });
});
