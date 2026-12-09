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
} from '../services/productService';

const SAMPLE_SALE_1 = {
  transNo: 'TR000124',
  salesDate: '2010-08-15',
  custNo: 'C0001',
  empNo: 'E0003',
};

const SAMPLE_SALE_2 = {
  transNo: 'TR000090',
  salesDate: '2010-06-10',
  custNo: 'C0002',
  empNo: 'E0001',
};

function assertZeroWriteMutations() {
  expect(writeSpies.insert).not.toHaveBeenCalled();
  expect(writeSpies.update).not.toHaveBeenCalled();
  expect(writeSpies.upsert).not.toHaveBeenCalled();
  expect(writeSpies.delete).not.toHaveBeenCalled();
}

describe('PR #28 Read-Only Guardrails (salesService & productService)', () => {
  it('contains zero write mutations, DELETE/TRUNCATE SQL, or console.log statements and uses cmsContract constants', () => {
    const serviceFiles = [
      path.resolve(process.cwd(), 'src/services/salesService.js'),
      path.resolve(process.cwd(), 'src/services/productService.js'),
    ];

    for (const filePath of serviceFiles) {
      const source = fs.readFileSync(filePath, 'utf8');
      expect(source).toContain("from '../constants/cmsContract'");
      expect(source).not.toMatch(/\.insert\s*\(/);
      expect(source).not.toMatch(/\.update\s*\(/);
      expect(source).not.toMatch(/\.upsert\s*\(/);
      expect(source).not.toMatch(/\.delete\s*\(/);
      expect(source).not.toMatch(/\bDELETE\s+FROM\b/i);
      expect(source).not.toMatch(/\bTRUNCATE\b/i);
      expect(source).not.toMatch(/\bconsole\.log\b/);
    }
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
    it('queries TABLES.SALES ordered by salesDate descending with default pagination', async () => {
      queueResponse(TABLES.SALES, {
        data: [SAMPLE_SALE_1, SAMPLE_SALE_2],
        count: 124,
        error: null,
      });

      const result = await getAllSales();

      expect(fromMock).toHaveBeenCalledWith(TABLES.SALES);
      const [call] = getCallHistory();
      expect(call.calls).toContainEqual([
        'select',
        'transNo, salesDate, custNo, empNo',
        { count: 'exact' },
      ]);
      expect(call.calls).toContainEqual([
        'order',
        'salesDate',
        { ascending: false },
      ]);
      expect(call.calls).toContainEqual(['range', 0, 19]);
      expect(result).toEqual({
        data: [SAMPLE_SALE_1, SAMPLE_SALE_2],
        count: 124,
        error: null,
      });
    });

    it('applies sanitized search, custNo filter, and custom pagination', async () => {
      queueResponse(TABLES.SALES, {
        data: [SAMPLE_SALE_1],
        count: 1,
        error: null,
      });

      const result = await getAllSales({
        search: ' TR00, (124) ',
        custNo: ' C0001 ',
        page: 2,
        pageSize: 15,
      });

      const [call] = getCallHistory();
      expect(call.calls).toContainEqual(['eq', 'custNo', 'C0001']);
      expect(call.calls).toContainEqual([
        'or',
        'transNo.ilike.%TR00 124%,custNo.ilike.%TR00 124%,empNo.ilike.%TR00 124%',
      ]);
      expect(call.calls).toContainEqual(['range', 15, 29]);
      expect(result).toEqual({
        data: [SAMPLE_SALE_1],
        count: 1,
        error: null,
      });
    });

    it('validates pagination and custNo bounds without querying Supabase', async () => {
      const invalidCases = [
        { page: 0 },
        { page: -1 },
        { pageSize: 0 },
        { pageSize: 101 },
        { custNo: 'C12345' },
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
      queueResponse(TABLES.SALES, {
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

      queueResponse(TABLES.SALES, () => Promise.reject(new Error('Network fail')));
      const thrownRes = await getAllSales();
      expect(thrownRes.data).toBeNull();
      expect(thrownRes.count).toBe(0);
      expect(thrownRes.error.message).toBe('Network fail');
    });
  });

  describe('getSalesByCustomer', () => {
    it('queries TABLES.SALES filtered by trimmed custNo ordered by salesDate descending', async () => {
      queueResponse(TABLES.SALES, {
        data: [SAMPLE_SALE_1],
        count: 1,
        error: null,
      });

      const result = await getSalesByCustomer(' C0001 ');

      expect(fromMock).toHaveBeenCalledWith(TABLES.SALES);
      const [call] = getCallHistory();
      expect(call.calls).toContainEqual(['eq', 'custNo', 'C0001']);
      expect(call.calls).toContainEqual([
        'order',
        'salesDate',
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
      queueResponse(TABLES.SALES, {
        data: null,
        count: null,
        error: { message: 'Query error' },
      });
      const errRes = await getSalesByCustomer('C0001');
      expect(errRes.error.message).toBe('Query error');

      queueResponse(TABLES.SALES, () => {
        throw new Error('Unexpected throw');
      });
      const thrownRes = await getSalesByCustomer('C0001');
      expect(thrownRes.error.message).toBe('Unexpected throw');
    });
  });

  describe('getSalesDetail', () => {
    it('resolves products, effective priceHist (effDate <= salesDate), product_current_price fallback, line subtotals, and invoiceTotal', async () => {
      queueResponse(TABLES.SALES, {
        data: {
          transNo: 'TR000050',
          salesDate: '2010-07-15',
          custNo: 'C0001',
          empNo: 'E0002',
        },
        error: null,
      });
      queueResponse(TABLES.SALES_DETAIL, {
        data: [
          { transNo: 'TR000050', prodCode: 'PC0001', quantity: '2.00' },
          { transNo: 'TR000050', prodCode: 'MD0001', quantity: '3.50' },
        ],
        error: null,
      });
      queueResponse(TABLES.PRODUCT, {
        data: [
          { prodCode: 'PC0001', description: 'Desktop Computer', unit: 'pc' },
          { prodCode: 'MD0001', description: 'Modem Adapter', unit: 'ea' },
        ],
        error: null,
      });
      // PC0001 has two historical prices <= 2010-07-15; MD0001 has none <= 2010-07-15
      queueResponse(TABLES.PRICE_HIST, {
        data: [
          { prodCode: 'PC0001', effDate: '2010-01-01', unitPrice: '400.00' },
          { prodCode: 'PC0001', effDate: '2010-07-12', unitPrice: '454.54' },
        ],
        error: null,
      });
      // Fallback for MD0001 via VIEWS.PRODUCT_CURRENT_PRICE
      queueResponse(VIEWS.PRODUCT_CURRENT_PRICE, {
        data: [
          {
            prodCode: 'MD0001',
            description: 'Modem Adapter',
            unit: 'ea',
            unitPrice: '131.65',
            current_unit_price: '131.65',
            effDate: '2010-08-01',
            current_eff_date: '2010-08-01',
          },
        ],
        error: null,
      });

      const result = await getSalesDetail(' TR000050 ');

      expect(result.error).toBeNull();
      expect(result.count).toBe(2);
      expect(result.data).toEqual({
        transNo: 'TR000050',
        salesDate: '2010-07-15',
        custNo: 'C0001',
        empNo: 'E0002',
        sale: {
          transNo: 'TR000050',
          salesDate: '2010-07-15',
          custNo: 'C0001',
          empNo: 'E0002',
        },
        items: [
          {
            transNo: 'TR000050',
            prodCode: 'PC0001',
            description: 'Desktop Computer',
            unit: 'pc',
            quantity: 2,
            unitPrice: 454.54,
            effDate: '2010-07-12',
            priceSource: 'priceHist',
            subtotal: 909.08,
          },
          {
            transNo: 'TR000050',
            prodCode: 'MD0001',
            description: 'Modem Adapter',
            unit: 'ea',
            quantity: 3.5,
            unitPrice: 131.65,
            effDate: '2010-08-01',
            priceSource: VIEWS.PRODUCT_CURRENT_PRICE,
            subtotal: 460.78,
          },
        ],
        invoiceTotal: 1369.86,
      });

      const history = getCallHistory();
      const priceHistCall = history.find((c) => c.table === TABLES.PRICE_HIST);
      expect(priceHistCall.calls).toContainEqual([
        'lte',
        'effDate',
        '2010-07-15',
      ]);
      const fallbackCall = history.find(
        (c) => c.table === VIEWS.PRODUCT_CURRENT_PRICE
      );
      expect(fallbackCall.calls).toContainEqual(['in', 'prodCode', ['MD0001']]);
    });

    it('returns null data with count 0 when transaction does not exist', async () => {
      queueResponse(TABLES.SALES, { data: null, error: null });

      const res = await getSalesDetail('TR999999');
      expect(res).toEqual({ data: null, count: 0, error: null });
    });

    it('returns empty items and 0 invoiceTotal when transaction has no line items', async () => {
      queueResponse(TABLES.SALES, { data: SAMPLE_SALE_1, error: null });
      queueResponse(TABLES.SALES_DETAIL, { data: [], error: null });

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

    it('rejects invalid transNo and normalizes Supabase query errors', async () => {
      for (const badTransNo of ['', '   ', 'TR0000001']) {
        const invalid = await getSalesDetail(badTransNo);
        expect(invalid.data).toBeNull();
        expect(invalid.count).toBe(0);
        expect(invalid.error).toBeInstanceOf(Error);
      }
      expect(fromMock).not.toHaveBeenCalled();

      queueResponse(TABLES.SALES, { data: SAMPLE_SALE_1, error: null });
      queueResponse(TABLES.SALES_DETAIL, {
        data: null,
        error: { message: 'Failed to read salesDetail' },
      });

      const errRes = await getSalesDetail('TR000124');
      expect(errRes.data).toBeNull();
      expect(errRes.count).toBe(0);
      expect(errRes.error.message).toBe('Failed to read salesDetail');
    });
  });
});

describe('productService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRouter();
  });

  afterEach(() => {
    assertZeroWriteMutations();
  });

  describe('getProducts', () => {
    it('queries VIEWS.PRODUCT_CURRENT_PRICE with optional sanitized search', async () => {
      queueResponse(VIEWS.PRODUCT_CURRENT_PRICE, {
        data: [
          {
            prodCode: 'PC0001',
            description: 'Desktop Computer',
            unit: 'pc',
            unitPrice: '454.54',
            current_unit_price: '454.54',
            effDate: '2010-07-12',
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
        'prodCode.ilike.%Desk PC%,description.ilike.%Desk PC%,unit.ilike.%Desk PC%',
      ]);
      expect(call.calls).toContainEqual([
        'order',
        'prodCode',
        { ascending: true },
      ]);
      expect(result).toEqual({
        data: [
          {
            prodCode: 'PC0001',
            description: 'Desktop Computer',
            unit: 'pc',
            unitPrice: 454.54,
            current_unit_price: 454.54,
            effDate: '2010-07-12',
            current_eff_date: '2010-07-12',
          },
        ],
        count: 1,
        error: null,
      });
    });

    it('falls back safely to TABLES.PRODUCT + TABLES.PRICE_HIST when view fails', async () => {
      queueResponse(VIEWS.PRODUCT_CURRENT_PRICE, {
        data: null,
        count: null,
        error: { message: 'View not found', code: '42P01' },
      });
      queueResponse(TABLES.PRODUCT, {
        data: [
          { prodCode: 'PC0001', description: 'Desktop Computer', unit: 'pc' },
          { prodCode: 'PC0002', description: 'Monitor 24in', unit: 'ea' },
        ],
        count: 2,
        error: null,
      });
      queueResponse(TABLES.PRICE_HIST, {
        data: [
          { prodCode: 'PC0001', effDate: '2010-01-01', unitPrice: '400.00' },
          { prodCode: 'PC0001', effDate: '2010-07-12', unitPrice: '454.54' },
          { prodCode: 'PC0002', effDate: '2010-07-12', unitPrice: '197.99' },
        ],
        error: null,
      });

      const result = await getProducts();

      expect(result.error).toBeNull();
      expect(result.count).toBe(2);
      expect(result.data).toEqual([
        {
          prodCode: 'PC0001',
          description: 'Desktop Computer',
          unit: 'pc',
          unitPrice: 454.54,
          current_unit_price: 454.54,
          effDate: '2010-07-12',
          current_eff_date: '2010-07-12',
        },
        {
          prodCode: 'PC0002',
          description: 'Monitor 24in',
          unit: 'ea',
          unitPrice: 197.99,
          current_unit_price: 197.99,
          effDate: '2010-07-12',
          current_eff_date: '2010-07-12',
        },
      ]);
    });

    it('returns normalized error if both view and fallback fail', async () => {
      queueResponse(VIEWS.PRODUCT_CURRENT_PRICE, () =>
        Promise.reject(new Error('View failure'))
      );
      queueResponse(TABLES.PRODUCT, {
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
    it('queries TABLES.PRICE_HIST filtered by trimmed prodCode ordered by effDate descending', async () => {
      queueResponse(TABLES.PRICE_HIST, {
        data: [
          { effDate: '2010-07-12', prodCode: 'PC0001', unitPrice: '454.54' },
          { effDate: '2010-01-01', prodCode: 'PC0001', unitPrice: '400.00' },
        ],
        count: 2,
        error: null,
      });

      const result = await getPriceHistory(' PC0001 ');

      expect(fromMock).toHaveBeenCalledWith(TABLES.PRICE_HIST);
      const [call] = getCallHistory();
      expect(call.calls).toContainEqual(['eq', 'prodCode', 'PC0001']);
      expect(call.calls).toContainEqual([
        'order',
        'effDate',
        { ascending: false },
      ]);
      expect(result).toEqual({
        data: [
          { effDate: '2010-07-12', prodCode: 'PC0001', unitPrice: 454.54 },
          { effDate: '2010-01-01', prodCode: 'PC0001', unitPrice: 400 },
        ],
        count: 2,
        error: null,
      });
    });

    it('validates prodCode and normalizes errors', async () => {
      for (const badCode of ['', '   ', 'PC00001']) {
        const res = await getPriceHistory(badCode);
        expect(res.data).toBeNull();
        expect(res.count).toBe(0);
        expect(res.error).toBeInstanceOf(Error);
      }
      expect(fromMock).not.toHaveBeenCalled();

      queueResponse(TABLES.PRICE_HIST, {
        data: null,
        count: null,
        error: { message: 'Price history error' },
      });
      const errRes = await getPriceHistory('PC0001');
      expect(errRes.error.message).toBe('Price history error');
    });
  });

  describe('getCurrentPrice', () => {
    it('resolves latest unitPrice from VIEWS.PRODUCT_CURRENT_PRICE and handles missing product', async () => {
      queueResponse(VIEWS.PRODUCT_CURRENT_PRICE, {
        data: {
          prodCode: 'MD0001',
          description: 'Modem Adapter',
          unit: 'ea',
          unitPrice: '131.65',
          current_unit_price: '131.65',
          effDate: '2010-08-01',
          current_eff_date: '2010-08-01',
        },
        error: null,
      });

      const found = await getCurrentPrice(' MD0001 ');
      expect(found).toEqual({
        data: {
          prodCode: 'MD0001',
          description: 'Modem Adapter',
          unit: 'ea',
          unitPrice: 131.65,
          current_unit_price: 131.65,
          effDate: '2010-08-01',
          current_eff_date: '2010-08-01',
        },
        count: 1,
        error: null,
      });

      queueResponse(VIEWS.PRODUCT_CURRENT_PRICE, { data: null, error: null });
      const missing = await getCurrentPrice('NONE01');
      expect(missing).toEqual({ data: null, count: 0, error: null });
    });

    it('falls back to TABLES.PRICE_HIST ordered by effDate descending limit(1) when view fails', async () => {
      queueResponse(VIEWS.PRODUCT_CURRENT_PRICE, {
        data: null,
        error: { message: 'View unavailable' },
      });
      queueResponse(TABLES.PRICE_HIST, {
        data: {
          effDate: '2010-08-01',
          prodCode: 'MD0001',
          unitPrice: '131.65',
        },
        error: null,
      });

      const res = await getCurrentPrice('MD0001');

      expect(res).toEqual({
        data: {
          prodCode: 'MD0001',
          effDate: '2010-08-01',
          current_eff_date: '2010-08-01',
          unitPrice: 131.65,
          current_unit_price: 131.65,
        },
        count: 1,
        error: null,
      });

      const fallbackCall = getCallHistory().find(
        (c) => c.table === TABLES.PRICE_HIST
      );
      expect(fallbackCall.calls).toContainEqual([
        'order',
        'effDate',
        { ascending: false },
      ]);
      expect(fallbackCall.calls).toContainEqual(['limit', 1]);
    });

    it('rejects invalid prodCode and normalizes errors when both view and fallback fail', async () => {
      const invalid = await getCurrentPrice('INVALID7');
      expect(invalid.data).toBeNull();
      expect(invalid.count).toBe(0);
      expect(invalid.error).toBeInstanceOf(Error);
      expect(fromMock).not.toHaveBeenCalled();

      queueResponse(VIEWS.PRODUCT_CURRENT_PRICE, {
        data: null,
        error: { message: 'View error' },
      });
      queueResponse(TABLES.PRICE_HIST, {
        data: null,
        error: { message: 'Fallback error' },
      });

      const errRes = await getCurrentPrice('PC0001');
      expect(errRes.data).toBeNull();
      expect(errRes.count).toBe(0);
      expect(errRes.error.message).toBe('Fallback error');
    });
  });
});
