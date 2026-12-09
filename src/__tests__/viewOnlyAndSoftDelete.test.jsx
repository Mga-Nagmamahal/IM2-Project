import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  MODULES,
  RECORD_STATUS,
  RIGHTS,
  ROUTES,
  RPCS,
  TABLES,
  USER_TYPES,
  VIEWS,
} from '../constants/cmsContract';

const {
  useAuthMock,
  rlsState,
  customerDeleteSpy,
  pricehistDeleteSpy,
  fromMock,
  rpcMock,
} = vi.hoisted(() => {
  const deleteSpy = vi.fn();
  const phDeleteSpy = vi.fn();

  const state = {
    actor: {
      userId: 'user-user-01',
      username: 'user_acct',
      user_type: 'USER',
      record_status: 'ACTIVE',
      rights: {},
    },
    customers: [],
    sales: [],
    salesdetail: [],
    products: [],
    pricehist: [],
  };

  function getActorRight(rightCode) {
    if (state.actor.record_status !== 'ACTIVE') {
      return false;
    }
    if (state.actor.user_type === 'SUPERADMIN') {
      return true;
    }
    return Number(state.actor.rights?.[rightCode]) === 1;
  }

  function makeStamp(action, username) {
    return `${action} ${username || state.actor.username || 'system'} 2026-12-09 09:00 AM`;
  }

  function applyFilters(rows, filters) {
    return rows.filter((row) =>
      filters.every((filter) => {
        if (filter.type === 'eq') {
          return row[filter.col] === filter.val;
        }
        if (filter.type === 'neq') {
          return row[filter.col] !== filter.val;
        }
        if (filter.type === 'is') {
          return row[filter.col] === filter.val;
        }
        if (filter.type === 'not') {
          if (filter.op === 'is') {
            return row[filter.col] !== filter.val;
          }
          return true;
        }
        if (filter.type === 'in') {
          return Array.isArray(filter.vals) && filter.vals.includes(row[filter.col]);
        }
        if (filter.type === 'lte') {
          return String(row[filter.col] ?? '') <= String(filter.val ?? '');
        }
        if (filter.type === 'ilike') {
          const needle = String(filter.val ?? '').replace(/%/g, '').toLowerCase();
          return String(row[filter.col] ?? '').toLowerCase().includes(needle);
        }
        if (filter.type === 'or') {
          const clauses = String(filter.expr || '')
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean);
          return clauses.some((clause) => {
            const match = /^([^.]+)\.ilike\.%(.*)%$/.exec(clause);
            if (!match) {
              return true;
            }
            const [, col, needle] = match;
            return String(row[col] ?? '')
              .toLowerCase()
              .includes(needle.toLowerCase());
          });
        }
        return true;
      })
    );
  }

  function applySorts(rows, sorts) {
    if (!sorts.length) {
      return [...rows];
    }
    return [...rows].sort((a, b) => {
      for (const { col, ascending } of sorts) {
        const av = a[col] ?? '';
        const bv = b[col] ?? '';
        const cmp = String(av).localeCompare(String(bv));
        if (cmp !== 0) {
          return ascending ? cmp : -cmp;
        }
      }
      return 0;
    });
  }

  function applyModifiersAndReturn(rows, ctx) {
    const { filters, sorts, rangeArgs, limitVal, mode, wantCount } = ctx;
    let resultRows = applySorts(applyFilters(rows, filters), sorts);
    const totalCount = resultRows.length;
    if (rangeArgs) {
      resultRows = resultRows.slice(rangeArgs.from, rangeArgs.to + 1);
    }
    if (typeof limitVal === 'number') {
      resultRows = resultRows.slice(0, limitVal);
    }
    if (mode === 'single') {
      return resultRows.length === 1
        ? {
            data: { ...resultRows[0] },
            count: wantCount ? totalCount : undefined,
            error: null,
          }
        : { data: null, error: { code: 'PGRST116', message: 'Row not found' } };
    }
    if (mode === 'maybeSingle') {
      return {
        data: resultRows[0] ? { ...resultRows[0] } : null,
        count: wantCount ? totalCount : undefined,
        error: null,
      };
    }
    return {
      data: resultRows.map((r) => ({ ...r })),
      count: wantCount ? totalCount : undefined,
      error: null,
    };
  }

  function buildProductCurrentPriceRows() {
    return state.products
      .filter((prod) => !prod.is_deleted)
      .map((prod) => {
        const history = state.pricehist
          .filter((ph) => ph.prodcode === prod.prodcode && !ph.is_deleted)
          .sort((a, b) => String(b.effdate).localeCompare(String(a.effdate)));
        const latest = history[0] || null;
        return {
          prodcode: prod.prodcode,
          description: prod.description,
          unit: prod.unit,
          is_deleted: prod.is_deleted,
          stamp: latest?.stamp ?? prod.stamp ?? null,
          unitprice: latest ? latest.unitprice : null,
          current_unit_price: latest ? latest.unitprice : null,
          effdate: latest ? latest.effdate : null,
          current_eff_date: latest ? latest.effdate : null,
        };
      });
  }

  function canAddPricehist() {
    if (state.actor.record_status !== 'ACTIVE') {
      return false;
    }
    return (
      state.actor.user_type === 'SUPERADMIN' ||
      getActorRight('PROD_ADD') ||
      getActorRight('PRICE_ADD') ||
      getActorRight('CAN_ADD')
    );
  }

  function canEditPricehist() {
    if (state.actor.record_status !== 'ACTIVE') {
      return false;
    }
    return (
      state.actor.user_type === 'SUPERADMIN' ||
      getActorRight('PROD_EDIT') ||
      getActorRight('PRICE_EDIT') ||
      getActorRight('CAN_EDIT')
    );
  }

  function executeQuery(ctx) {
    const { table, op, payload, filters, mode } = ctx;

    if (table === 'UserModule_Rights') {
      if (op !== 'select') {
        return {
          data: null,
          error: { code: '42501', message: 'RLS violation on UserModule_Rights' },
        };
      }
      const userIdFilter = filters.find((f) => f.type === 'eq' && f.col === 'userId');
      const targetId = userIdFilter?.val ?? state.actor.userId;
      if (targetId !== state.actor.userId) {
        return { data: [], error: null };
      }
      const rows = Object.entries(state.actor.rights).map(([rightCode, hasRight]) => ({
        rightCode,
        hasRight,
      }));
      return { data: rows, error: null };
    }

    const viewOnlyTargets = new Set([
      'sales',
      'sales_active',
      'salesdetail',
      'salesdetail_active',
      'product',
      'product_active',
      'pricehist_active',
      'product_current_price',
    ]);

    if (viewOnlyTargets.has(table)) {
      if (op !== 'select') {
        return {
          data: null,
          count: 0,
          error: {
            code: '42501',
            message: `Write operation blocked: SELECT-only RLS policy on view-only relation "${table}"`,
          },
        };
      }

      const role = state.actor.user_type;
      const isAdminPlus = role === 'ADMIN' || role === 'SUPERADMIN';
      let source = [];

      if (table === 'sales') {
        source = isAdminPlus
          ? state.sales
          : state.sales.filter((s) => !s.is_deleted);
      } else if (table === 'sales_active') {
        source = state.sales.filter((s) => !s.is_deleted);
      } else if (table === 'salesdetail') {
        source = isAdminPlus
          ? state.salesdetail
          : state.salesdetail.filter((sd) => !sd.is_deleted);
      } else if (table === 'salesdetail_active') {
        source = state.salesdetail.filter((sd) => !sd.is_deleted);
      } else if (table === 'product') {
        source = isAdminPlus
          ? state.products
          : state.products.filter((p) => !p.is_deleted);
      } else if (table === 'product_active') {
        source = state.products.filter((p) => !p.is_deleted);
      } else if (table === 'pricehist_active') {
        source = state.pricehist.filter((ph) => !ph.is_deleted);
      } else if (table === 'product_current_price') {
        source = buildProductCurrentPriceRows();
      }

      return applyModifiersAndReturn(source, ctx);
    }

    if (table === 'pricehist') {
      if (op === 'delete') {
        phDeleteSpy({ table, filters });
        return {
          data: null,
          count: 0,
          error: {
            code: '42501',
            message: 'Hard DELETE is prohibited on table "pricehist"',
          },
        };
      }

      if (op === 'select') {
        const role = state.actor.user_type;
        const isAdminPlus = role === 'ADMIN' || role === 'SUPERADMIN';
        const visible = isAdminPlus
          ? state.pricehist
          : state.pricehist.filter((ph) => !ph.is_deleted);
        return applyModifiersAndReturn(visible, ctx);
      }

      if (op === 'insert') {
        const row = Array.isArray(payload) ? payload[0] : payload;
        if (!canAddPricehist() || row?.is_deleted === true) {
          return {
            data: null,
            error: {
              code: '42501',
              message: 'new row violates row-level security policy for table "pricehist"',
            },
          };
        }
        const exists = state.pricehist.some(
          (ph) => ph.prodcode === row.prodcode && ph.effdate === row.effdate
        );
        if (exists) {
          return {
            data: null,
            error: {
              code: '23505',
              message: 'duplicate key value violates unique constraint "pricehist_pkey"',
            },
          };
        }
        const inserted = {
          prodcode: row.prodcode,
          effdate: row.effdate,
          unitprice: row.unitprice,
          is_deleted: false,
          stamp: row.stamp || makeStamp('ADD'),
        };
        state.pricehist.push(inserted);
        return {
          data:
            mode === 'single' || mode === 'maybeSingle'
              ? { ...inserted }
              : [{ ...inserted }],
          error: null,
        };
      }

      if (op === 'update') {
        const patch = payload || {};
        if (!canEditPricehist() || patch.is_deleted === true) {
          return {
            data: null,
            error: {
              code: '42501',
              message: 'new row violates row-level security policy for table "pricehist"',
            },
          };
        }
        const targets = applyFilters(
          state.pricehist.filter((ph) => !ph.is_deleted),
          filters
        );
        if (targets.length === 0) {
          return {
            data: mode === 'single' ? null : [],
            error: mode === 'single' ? { code: 'PGRST116', message: 'Row not found' } : null,
          };
        }
        const updatedRows = targets.map((existing) => {
          Object.assign(existing, patch, {
            stamp: patch.stamp || makeStamp('EDIT'),
          });
          return { ...existing };
        });
        if (mode === 'single' || mode === 'maybeSingle') {
          return { data: updatedRows[0] ?? null, error: null };
        }
        return { data: updatedRows, error: null };
      }
    }

    if (table === 'customer_active') {
      if (op !== 'select') {
        return {
          data: null,
          error: {
            code: '42501',
            message: 'Write operation blocked on view "customer_active"',
          },
        };
      }
      if (!getActorRight('CUST_VIEW')) {
        return { data: [], count: 0, error: null };
      }
      const visible = state.customers.filter((c) => !c.is_deleted);
      return applyModifiersAndReturn(visible, ctx);
    }

    if (table === 'customer') {
      if (op === 'delete') {
        deleteSpy({ table, filters });
        return {
          data: null,
          count: 0,
          error: {
            code: '42501',
            message: 'Hard DELETE is prohibited by RLS policy on table "customer"',
          },
        };
      }

      if (op === 'select') {
        if (!getActorRight('CUST_VIEW')) {
          return { data: [], count: 0, error: null };
        }
        const role = state.actor.user_type;
        const visible = state.customers.filter((c) => {
          if (role === 'USER') {
            return c.is_deleted === false;
          }
          if (role === 'ADMIN' || role === 'SUPERADMIN') {
            return true;
          }
          return false;
        });
        return applyModifiersAndReturn(visible, ctx);
      }

      if (op === 'insert') {
        const row = Array.isArray(payload) ? payload[0] : payload;
        if (!getActorRight('CUST_ADD') || row?.is_deleted !== false) {
          return {
            data: null,
            error: {
              code: '42501',
              message: 'new row violates row-level security policy for table "customer"',
            },
          };
        }
        const inserted = { ...row };
        state.customers.push(inserted);
        return {
          data:
            mode === 'single' || mode === 'maybeSingle'
              ? { ...inserted }
              : [{ ...inserted }],
          error: null,
        };
      }

      if (op === 'update') {
        const patch = payload || {};
        const targets = applyFilters(state.customers, filters);
        if (targets.length === 0) {
          return {
            data: mode === 'single' ? null : [],
            error: mode === 'single' ? { code: 'PGRST116', message: 'Row not found' } : null,
          };
        }

        const role = state.actor.user_type;
        const isSoftDelete = patch.is_deleted === true;
        const isRestore = patch.is_deleted === false;

        for (const existing of targets) {
          if (isSoftDelete) {
            if (!getActorRight('CUST_DEL') || existing.is_deleted !== false) {
              return {
                data: null,
                error: {
                  code: '42501',
                  message:
                    'new row violates row-level security policy for table "customer" (CUST_DEL required)',
                },
              };
            }
          } else if (isRestore) {
            const isAdminPlus =
              state.actor.record_status === 'ACTIVE' &&
              (role === 'ADMIN' || role === 'SUPERADMIN');
            if (!isAdminPlus || existing.is_deleted !== true) {
              return {
                data: null,
                error: {
                  code: '42501',
                  message:
                    'new row violates row-level security policy for table "customer" (ADMIN/SUPERADMIN restore required)',
                },
              };
            }
          } else if (!getActorRight('CUST_EDIT') || existing.is_deleted !== false) {
            return {
              data: null,
              error: {
                code: '42501',
                message:
                  'new row violates row-level security policy for table "customer" (CUST_EDIT required)',
              },
            };
          }
        }

        const updatedRows = targets.map((existing) => {
          Object.assign(existing, patch);
          return { ...existing };
        });

        if (mode === 'single' || mode === 'maybeSingle') {
          return { data: updatedRows[0] ?? null, error: null };
        }
        return { data: updatedRows, error: null };
      }
    }

    return {
      data: null,
      error: { code: '42501', message: `Unhandled table or operation: ${table}.${op}` },
    };
  }

  function executeRpc(fnName, params = {}) {
    const custno = String(params.p_custno ?? params.custno ?? '').trim();
    const role = state.actor.user_type;

    if (fnName === 'rpc_create_customer') {
      if (!getActorRight('CUST_ADD')) {
        return {
          data: null,
          error: {
            code: '42501',
            message: 'new row violates row-level security policy for table "customer" (CUST_ADD required)',
          },
        };
      }
      const created = {
        custno,
        custname: params.p_custname ?? params.custname ?? null,
        address: params.p_address ?? params.address ?? null,
        payterm: params.p_payterm ?? params.payterm ?? null,
        is_deleted: false,
        stamp: makeStamp('ADD'),
      };
      state.customers.push(created);
      return { data: { ...created }, error: null };
    }

    if (fnName === 'rpc_update_customer') {
      const existing = state.customers.find((c) => c.custno === custno);
      if (!getActorRight('CUST_EDIT') || !existing || existing.is_deleted) {
        return {
          data: null,
          error: {
            code: '42501',
            message: 'new row violates row-level security policy for table "customer" (CUST_EDIT required)',
          },
        };
      }
      if ('p_custname' in params) existing.custname = params.p_custname;
      if ('p_address' in params) existing.address = params.p_address;
      if ('p_payterm' in params) existing.payterm = params.p_payterm;
      existing.stamp = makeStamp('EDIT');
      return { data: { ...existing }, error: null };
    }

    if (fnName === 'rpc_soft_delete_customer') {
      const existing = state.customers.find((c) => c.custno === custno);
      if (!getActorRight('CUST_DEL') || !existing || existing.is_deleted) {
        return {
          data: null,
          error: {
            code: '42501',
            message: 'new row violates row-level security policy for table "customer" (CUST_DEL required)',
          },
        };
      }
      const activeChildren = state.sales.filter(
        (s) => s.custno === custno && !s.is_deleted
      );
      if (activeChildren.length > 0) {
        return {
          data: null,
          error: {
            code: 'P0001',
            message: `Cannot delete customer row: ${activeChildren.length} active related record(s) still exist.`,
          },
        };
      }
      existing.is_deleted = true;
      existing.stamp = makeStamp('DELETE');
      return { data: { ...existing }, error: null };
    }

    if (fnName === 'rpc_restore_customer') {
      const existing = state.customers.find((c) => c.custno === custno);
      const isAdminPlus =
        state.actor.record_status === 'ACTIVE' &&
        (role === 'ADMIN' || role === 'SUPERADMIN');
      if (!isAdminPlus || !existing || !existing.is_deleted) {
        return {
          data: null,
          error: {
            code: '42501',
            message: 'new row violates row-level security policy for table "customer" (ADMIN/SUPERADMIN restore required)',
          },
        };
      }
      existing.is_deleted = false;
      existing.stamp = makeStamp('RESTORE');
      return { data: { ...existing }, error: null };
    }

    return {
      data: null,
      error: { code: '42883', message: `Unhandled RPC function: ${fnName}` },
    };
  }

  function createBuilder(table) {
    const ctx = {
      table,
      op: 'select',
      payload: null,
      filters: [],
      sorts: [],
      rangeArgs: null,
      limitVal: null,
      mode: 'many',
      wantCount: false,
    };

    const builder = {
      select(_cols, options) {
        if (options?.count === 'exact') {
          ctx.wantCount = true;
        }
        return builder;
      },
      insert(payload) {
        ctx.op = 'insert';
        ctx.payload = payload;
        return builder;
      },
      update(payload) {
        ctx.op = 'update';
        ctx.payload = payload;
        return builder;
      },
      delete() {
        ctx.op = 'delete';
        return builder;
      },
      eq(col, val) {
        ctx.filters.push({ type: 'eq', col, val });
        return builder;
      },
      neq(col, val) {
        ctx.filters.push({ type: 'neq', col, val });
        return builder;
      },
      is(col, val) {
        ctx.filters.push({ type: 'is', col, val });
        return builder;
      },
      not(col, op, val) {
        ctx.filters.push({ type: 'not', col, op, val });
        return builder;
      },
      in(col, vals) {
        ctx.filters.push({ type: 'in', col, vals });
        return builder;
      },
      lte(col, val) {
        ctx.filters.push({ type: 'lte', col, val });
        return builder;
      },
      ilike(col, val) {
        ctx.filters.push({ type: 'ilike', col, val });
        return builder;
      },
      or(expr) {
        ctx.filters.push({ type: 'or', expr });
        return builder;
      },
      order(col, opts = {}) {
        ctx.sorts.push({ col, ascending: opts.ascending !== false });
        return builder;
      },
      range(from, to) {
        ctx.rangeArgs = { from, to };
        return builder;
      },
      limit(n) {
        ctx.limitVal = n;
        return builder;
      },
      single() {
        ctx.mode = 'single';
        return Promise.resolve(executeQuery(ctx));
      },
      maybeSingle() {
        ctx.mode = 'maybeSingle';
        return Promise.resolve(executeQuery(ctx));
      },
      then(resolve, reject) {
        return Promise.resolve(executeQuery(ctx)).then(resolve, reject);
      },
    };

    return builder;
  }

  return {
    useAuthMock: vi.fn(),
    rlsState: state,
    customerDeleteSpy: deleteSpy,
    pricehistDeleteSpy: phDeleteSpy,
    fromMock: vi.fn((table) => createBuilder(table)),
    rpcMock: vi.fn((fnName, params) => {
      const promise = Promise.resolve(executeRpc(fnName, params));
      return {
        single: () => promise,
        maybeSingle: () => promise,
        then: (resolve, reject) => promise.then(resolve, reject),
        catch: (reject) => promise.catch(reject),
      };
    }),
  };
});

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
  },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

import { supabase } from '../lib/supabaseClient';
import { UserRightsProvider } from '../context/UserRightsContext.jsx';
import App from '../App.jsx';
import SalesPage from '../pages/SalesPage.jsx';
import ProductCataloguePage from '../pages/ProductCataloguePage.jsx';
import CustomerListPage from '../pages/CustomerListPage.jsx';
import DeletedCustomersPage from '../pages/DeletedCustomersPage.jsx';
import {
  addCustomer,
  listCustomers,
  recoverCustomer,
  restoreCustomer,
  softDeleteCustomer,
  updateCustomer,
} from '../services/customerService';
import * as salesService from '../services/salesService';
import * as productService from '../services/productService';

const ALL_RIGHT_CODES = Object.values(RIGHTS);
const MUTATION_BUTTON_PATTERN =
  /\b(add|create|new|edit|update|modify|delete|remove|destroy|trash|save)\b/i;

function buildRightsMap(overrides = {}) {
  return ALL_RIGHT_CODES.reduce((acc, code) => {
    acc[code] = overrides[code] === 1 ? 1 : 0;
    return acc;
  }, {});
}

const DEFAULT_USER_RIGHTS = buildRightsMap({
  [RIGHTS.CUST_VIEW]: 1,
  [RIGHTS.SALES_VIEW]: 1,
  [RIGHTS.SD_VIEW]: 1,
  [RIGHTS.PROD_VIEW]: 1,
  [RIGHTS.PRICE_VIEW]: 1,
});

const DEFAULT_ADMIN_RIGHTS = buildRightsMap({
  [RIGHTS.CUST_VIEW]: 1,
  [RIGHTS.CUST_ADD]: 1,
  [RIGHTS.CUST_EDIT]: 1,
  [RIGHTS.CUST_DEL]: 1,
  [RIGHTS.SALES_VIEW]: 1,
  [RIGHTS.SD_VIEW]: 1,
  [RIGHTS.PROD_VIEW]: 1,
  [RIGHTS.PRICE_VIEW]: 1,
  [RIGHTS.ADM_USER]: 1,
});

function setActorRole(role, customRights = null) {
  const lower = role.toLowerCase();
  const userId = `user-${lower}-01`;
  const username = `${lower}_acct`;
  const email = `${lower}@hopeinc.com`;
  const rights =
    customRights ||
    (role === USER_TYPES.USER ? { ...DEFAULT_USER_RIGHTS } : { ...DEFAULT_ADMIN_RIGHTS });

  rlsState.actor = {
    userId,
    username,
    user_type: role,
    record_status: RECORD_STATUS.ACTIVE,
    rights,
  };

  useAuthMock.mockReturnValue({
    session: { user: { id: userId, email } },
    user: { id: userId, email },
    profile: {
      userId,
      username,
      email,
      user_type: role,
      record_status: RECORD_STATUS.ACTIVE,
    },
    loading: false,
    isAuthenticated: true,
    isActive: true,
    signOut: vi.fn().mockResolvedValue({ error: null }),
  });
}

function seedFixtures() {
  rlsState.customers = [
    {
      custno: 'C0001',
      custname: 'Acme Trading',
      address: '123 Rizal Ave, Manila',
      payterm: '30D',
      is_deleted: false,
      stamp: 'ADD admin_acct 2026-12-01 09:00 AM',
    },
    {
      custno: 'C0002',
      custname: 'Beacon Supply',
      address: '456 Ayala Ave, Makati',
      payterm: 'COD',
      is_deleted: false,
      stamp: 'ADD admin_acct 2026-12-01 09:05 AM',
    },
    {
      custno: 'C0003',
      custname: 'Legacy Archive Co',
      address: '789 Ortigas Ave, Pasig',
      payterm: '45D',
      is_deleted: true,
      stamp: 'DELETE admin_acct 2026-12-02 10:15 AM',
    },
  ];

  rlsState.sales = [
    {
      transno: 'TR000001',
      salesdate: '2026-11-20',
      custno: 'C0001',
      empno: 'E0001',
      is_deleted: false,
      stamp: 'ADD admin_acct 2026-11-20 08:30 AM',
    },
  ];

  rlsState.products = [
    {
      prodcode: 'PC0001',
      description: 'Thermal Paper Roll',
      unit: 'pc',
      is_deleted: false,
      stamp: 'ADD admin_acct 2026-11-01 08:00 AM',
    },
  ];

  rlsState.pricehist = [
    {
      effdate: '2026-01-10',
      prodcode: 'PC0001',
      unitprice: 120.0,
      is_deleted: false,
      stamp: 'ADD admin_acct 2026-01-10 08:00 AM',
    },
    {
      effdate: '2026-11-01',
      prodcode: 'PC0001',
      unitprice: 150.0,
      is_deleted: false,
      stamp: 'ADD admin_acct 2026-11-01 08:00 AM',
    },
  ];

  rlsState.salesdetail = [
    {
      transno: 'TR000001',
      prodcode: 'PC0001',
      quantity: 3,
      is_deleted: false,
      stamp: 'ADD admin_acct 2026-11-20 08:30 AM',
    },
  ];
}

function assertNoMutationControlsInContainer(container) {
  const interactiveControls = container.querySelectorAll(
    'button, input[type="submit"], input[type="button"], [role="button"]'
  );
  for (const el of interactiveControls) {
    const label = [
      el.textContent || '',
      el.getAttribute('aria-label') || '',
      el.getAttribute('title') || '',
      el.getAttribute('value') || '',
    ]
      .join(' ')
      .trim();
    expect(label).not.toMatch(MUTATION_BUTTON_PATTERN);
  }
}

describe('HopeDB Audit & RLS — View-Only Sales, Pricehist Management, Soft-Delete Lifecycle & Bypass Block', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seedFixtures();
    setActorRole(USER_TYPES.USER);
  });

  afterEach(() => {
    cleanup();
  });

  describe('1. View-Only Sales & Product Price Management Guarantee across USER, ADMIN, and SUPERADMIN', () => {
    it.each([USER_TYPES.USER, USER_TYPES.ADMIN, USER_TYPES.SUPERADMIN])(
      'SalesPage and SalesDetailModal render ZERO add/edit/delete buttons for %s',
      async (role) => {
        setActorRole(role);

        const view = render(
          <UserRightsProvider>
            <MemoryRouter>
              <SalesPage />
            </MemoryRouter>
          </UserRightsProvider>
        );

        expect(await screen.findByText('TR000001')).toBeInTheDocument();
        expect(screen.getByText('View-Only')).toBeInTheDocument();
        if (role === USER_TYPES.USER) {
          expect(screen.queryByText('Audit Stamp')).not.toBeInTheDocument();
        } else {
          expect(screen.getByText('Audit Stamp')).toBeInTheDocument();
        }
        assertNoMutationControlsInContainer(view.container);

        fireEvent.click(
          screen.getByRole('button', { name: 'View Details for TR000001' })
        );

        const dialog = await screen.findByRole('dialog');
        expect(
          await within(dialog).findByText('Thermal Paper Roll')
        ).toBeInTheDocument();
        if (role === USER_TYPES.USER) {
          expect(
            within(dialog).queryByText('Audit Stamp')
          ).not.toBeInTheDocument();
        } else {
          expect(within(dialog).getByText('Audit Stamp')).toBeInTheDocument();
        }
        assertNoMutationControlsInContainer(view.container);
        assertNoMutationControlsInContainer(dialog);

        view.unmount();
      }
    );

    it.each([USER_TYPES.USER, USER_TYPES.ADMIN])(
      'ProductCataloguePage keeps catalogue table read-only and renders PriceHistoryModal in Read-Only mode for %s without explicit Products write rights',
      async (role) => {
        setActorRole(role);

        const view = render(
          <UserRightsProvider>
            <MemoryRouter>
              <ProductCataloguePage />
            </MemoryRouter>
          </UserRightsProvider>
        );

        expect(await screen.findByText('PC0001')).toBeInTheDocument();
        expect(screen.getByText('View-Only')).toBeInTheDocument();
        if (role === USER_TYPES.USER) {
          expect(screen.queryByText('Audit Stamp')).not.toBeInTheDocument();
        } else {
          expect(screen.getByText('Audit Stamp')).toBeInTheDocument();
        }
        assertNoMutationControlsInContainer(view.container);

        fireEvent.click(
          screen.getByRole('button', { name: 'Price History for PC0001' })
        );

        const dialog = await screen.findByRole('dialog');
        expect(
          await within(dialog).findByText('2026-11-01')
        ).toBeInTheDocument();
        expect(within(dialog).getByText('Read-Only')).toBeInTheDocument();
        if (role === USER_TYPES.USER) {
          expect(
            within(dialog).queryByText('Audit Stamp')
          ).not.toBeInTheDocument();
        } else {
          expect(within(dialog).getByText('Audit Stamp')).toBeInTheDocument();
        }
        assertNoMutationControlsInContainer(dialog);

        view.unmount();
      }
    );

    it('ProductCataloguePage and PriceHistoryModal grant Price Management Add/Edit controls to SUPERADMIN', async () => {
      setActorRole(USER_TYPES.SUPERADMIN);

      const view = render(
        <UserRightsProvider>
          <MemoryRouter>
            <ProductCataloguePage />
          </MemoryRouter>
        </UserRightsProvider>
      );

      expect(await screen.findByText('PC0001')).toBeInTheDocument();
      expect(screen.getByText('Price Management')).toBeInTheDocument();
      assertNoMutationControlsInContainer(view.container);

      fireEvent.click(
        screen.getByRole('button', { name: 'Price History for PC0001' })
      );

      const dialog = await screen.findByRole('dialog');
      expect(await within(dialog).findByText('2026-11-01')).toBeInTheDocument();
      expect(within(dialog).getByText('Price Management')).toBeInTheDocument();
      expect(
        within(dialog).getByRole('button', { name: /Add Price/i })
      ).toBeInTheDocument();
      expect(
        within(dialog).getAllByRole('button', { name: /Edit price for/i }).length
      ).toBeGreaterThan(0);

      view.unmount();
    });

    it('PriceHistoryModal grants Add/Edit controls when non-SuperAdmin holds explicit Products write rights', async () => {
      setActorRole(USER_TYPES.USER, {
        ...DEFAULT_USER_RIGHTS,
        PROD_ADD: 1,
        PROD_EDIT: 1,
      });

      const view = render(
        <UserRightsProvider>
          <MemoryRouter>
            <ProductCataloguePage />
          </MemoryRouter>
        </UserRightsProvider>
      );

      expect(await screen.findByText('PC0001')).toBeInTheDocument();
      expect(screen.getByText('Price Management')).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole('button', { name: 'Price History for PC0001' })
      );

      const dialog = await screen.findByRole('dialog');
      expect(await within(dialog).findByText('2026-11-01')).toBeInTheDocument();
      expect(within(dialog).getByText('Price Management')).toBeInTheDocument();
      expect(
        within(dialog).getByRole('button', { name: /Add Price/i })
      ).toBeInTheDocument();
      expect(
        within(dialog).getAllByRole('button', { name: /Edit price for/i }).length
      ).toBeGreaterThan(0);

      view.unmount();
    });

    it('salesService is strictly read-only while productService exposes pricehist add/update without delete', () => {
      const forbiddenSalesPattern =
        /^(add|create|insert|update|edit|delete|remove|softDelete|recover|restore)/i;

      for (const exportName of Object.keys(salesService)) {
        expect(exportName).not.toMatch(forbiddenSalesPattern);
      }

      const productExports = Object.keys(productService);
      expect(productExports).toEqual(
        expect.arrayContaining([
          'getProducts',
          'getPriceHistory',
          'getCurrentPrice',
          'addPriceHistory',
          'addProductPrice',
          'updatePriceHistory',
          'updateProductPrice',
        ])
      );
      for (const exportName of productExports) {
        expect(exportName).not.toMatch(/^(delete|remove|softDelete|truncate)/i);
      }
    });
  });

  describe('2. Soft-Delete Visibility, trg_check_children & Recovery Lifecycle', () => {
    it('blocks soft-deleting a customer with active sales children via trg_check_children()', async () => {
      setActorRole(USER_TYPES.ADMIN);

      const blockedResult = await softDeleteCustomer('C0001', 'admin_acct');

      expect(blockedResult.error).not.toBeNull();
      expect(blockedResult.error.message).toMatch(/active related record/i);
      expect(
        rlsState.customers.find((c) => c.custno === 'C0001').is_deleted
      ).toBe(false);
    });

    it('softDeleteCustomer sets is_deleted = true with formatted stamp, hides row from USER, shows in DeletedCustomersPage for ADMIN/SUPERADMIN, and restores via UI and restoreCustomer', async () => {
      // Step A: ADMIN soft-deletes active childless customer C0002
      setActorRole(USER_TYPES.ADMIN);
      const deleteResult = await softDeleteCustomer('C0002', 'admin_acct');

      expect(deleteResult.error).toBeNull();
      expect(deleteResult.data.is_deleted).toBe(true);
      expect(deleteResult.data.stamp).toMatch(
        /^DELETE admin_acct \d{4}-\d{2}-\d{2} \d{2}:\d{2} (AM|PM)$/
      );
      expect(deleteResult.data.stamp.length).toBeLessThanOrEqual(60);
      expect(customerDeleteSpy).not.toHaveBeenCalled();

      // Step B: USER in CustomerListPage cannot see is_deleted C0002 or C0003 (and sees no Audit Stamp)
      setActorRole(USER_TYPES.USER);
      const userListView = render(
        <UserRightsProvider>
          <MemoryRouter>
            <CustomerListPage />
          </MemoryRouter>
        </UserRightsProvider>
      );

      expect(await screen.findByText('Acme Trading')).toBeInTheDocument();
      expect(screen.queryByText('Beacon Supply')).not.toBeInTheDocument();
      expect(screen.queryByText('Legacy Archive Co')).not.toBeInTheDocument();
      expect(screen.queryByText('Audit Stamp')).not.toBeInTheDocument();
      userListView.unmount();

      // Even if USER requests status='ALL', RLS restricts SELECT to is_deleted = false only
      const userAllResult = await listCustomers({ status: 'ALL' });
      expect(userAllResult.error).toBeNull();
      expect(
        userAllResult.data.every((row) => row.is_deleted === false)
      ).toBe(true);
      expect(userAllResult.data.map((row) => row.custno)).toEqual(['C0001']);

      // USER navigating directly to /deleted-customers is redirected back to /customers
      const guardedRouteView = render(
        <UserRightsProvider>
          <MemoryRouter initialEntries={[ROUTES.DELETED_CUSTOMERS]}>
            <App />
          </MemoryRouter>
        </UserRightsProvider>
      );
      expect(await screen.findByText('Acme Trading')).toBeInTheDocument();
      expect(
        screen.queryByRole('heading', { name: 'Deleted Customers' })
      ).not.toBeInTheDocument();
      guardedRouteView.unmount();

      // Step C: ADMIN opens DeletedCustomersPage, sees is_deleted rows + stamp, and restores C0002
      setActorRole(USER_TYPES.ADMIN);
      const adminDeletedView = render(
        <UserRightsProvider>
          <MemoryRouter>
            <DeletedCustomersPage />
          </MemoryRouter>
        </UserRightsProvider>
      );

      expect(await screen.findByText('Beacon Supply')).toBeInTheDocument();
      expect(screen.getByText('Legacy Archive Co')).toBeInTheDocument();
      expect(screen.getByText(deleteResult.data.stamp)).toBeInTheDocument();

      fireEvent.click(screen.getByTitle('Restore Beacon Supply (C0002)'));

      await waitFor(() => {
        expect(screen.queryByText('Beacon Supply')).not.toBeInTheDocument();
      });
      expect(screen.getByRole('status')).toHaveTextContent(
        /Customer Beacon Supply \(C0002\) has been restored to active status\./i
      );

      const restoredInDb = rlsState.customers.find(
        (row) => row.custno === 'C0002'
      );
      expect(restoredInDb.is_deleted).toBe(false);
      expect(restoredInDb.stamp).toMatch(
        /^RESTORE admin_acct \d{4}-\d{2}-\d{2} \d{2}:\d{2} (AM|PM)$/
      );
      adminDeletedView.unmount();

      // Step D: USER now sees restored C0002 back in CustomerListPage
      setActorRole(USER_TYPES.USER);
      const userAfterRestoreView = render(
        <UserRightsProvider>
          <MemoryRouter>
            <CustomerListPage />
          </MemoryRouter>
        </UserRightsProvider>
      );
      expect(await screen.findByText('Acme Trading')).toBeInTheDocument();
      expect(screen.getByText('Beacon Supply')).toBeInTheDocument();
      userAfterRestoreView.unmount();

      // Step E: SUPERADMIN sees remaining deleted C0003 in DeletedCustomersPage and restores via service
      setActorRole(USER_TYPES.SUPERADMIN);
      const superDeletedView = render(
        <UserRightsProvider>
          <MemoryRouter>
            <DeletedCustomersPage />
          </MemoryRouter>
        </UserRightsProvider>
      );
      expect(await screen.findByText('Legacy Archive Co')).toBeInTheDocument();
      superDeletedView.unmount();

      const superRestoreResult = await restoreCustomer(
        'C0003',
        'superadmin_acct'
      );
      expect(superRestoreResult.error).toBeNull();
      expect(superRestoreResult.data.is_deleted).toBe(false);
      expect(superRestoreResult.data.stamp).toMatch(
        /^RESTORE superadmin_acct \d{4}-\d{2}-\d{2} \d{2}:\d{2} (AM|PM)$/
      );
    });
  });

  describe('3. RLS Bypass Block, Pricehist Write RLS & Zero Hard DELETE Enforcement', () => {
    it.each([
      {
        label: 'USER with default view-only rights',
        role: USER_TYPES.USER,
        rights: DEFAULT_USER_RIGHTS,
      },
      {
        label: 'ADMIN with CUST_ADD/CUST_EDIT/CUST_DEL revoked (0)',
        role: USER_TYPES.ADMIN,
        rights: buildRightsMap({
          [RIGHTS.CUST_VIEW]: 1,
          [RIGHTS.CUST_ADD]: 0,
          [RIGHTS.CUST_EDIT]: 0,
          [RIGHTS.CUST_DEL]: 0,
          [RIGHTS.ADM_USER]: 1,
        }),
      },
    ])(
      'rejects unauthorized INSERT, EDIT, and soft DELETE when rights are 0 ($label)',
      async ({ role, rights }) => {
        setActorRole(role, rights);

        const addAttempt = await addCustomer(
          {
            custno: 'C9999',
            custname: 'Bypass Corp',
            address: '999 Bypass St',
            payterm: 'COD',
          },
          `${role.toLowerCase()}_acct`
        );
        expect(addAttempt.error).not.toBeNull();
        expect(addAttempt.error.code).toBe('42501');
        expect(
          rlsState.customers.find((c) => c.custno === 'C9999')
        ).toBeUndefined();

        const editAttempt = await updateCustomer(
          'C0002',
          { custname: 'Tampered Name' },
          `${role.toLowerCase()}_acct`
        );
        expect(editAttempt.error).not.toBeNull();
        expect(editAttempt.error.code).toBe('42501');
        expect(
          rlsState.customers.find((c) => c.custno === 'C0002').custname
        ).toBe('Beacon Supply');

        const delAttempt = await softDeleteCustomer(
          'C0002',
          `${role.toLowerCase()}_acct`
        );
        expect(delAttempt.error).not.toBeNull();
        expect(delAttempt.error.code).toBe('42501');
        expect(
          rlsState.customers.find((c) => c.custno === 'C0002').is_deleted
        ).toBe(false);
      }
    );

    it('rejects recoverCustomer/restoreCustomer attempt by USER on a soft-deleted customer', async () => {
      setActorRole(USER_TYPES.USER);

      const recoverAttempt = await recoverCustomer('C0003', 'user_acct');
      expect(recoverAttempt.error).not.toBeNull();
      expect(recoverAttempt.error.code).toBe('42501');
      expect(
        rlsState.customers.find((c) => c.custno === 'C0003').is_deleted
      ).toBe(true);
    });

    it('enforces restricted pricehist INSERT/UPDATE RLS (blocked with 42501 for normal USER/ADMIN without explicit Products write rights, allowed for explicit PROD_ADD/PROD_EDIT & SUPERADMIN, DELETE blocked for all)', async () => {
      // Normal USER with only PROD_VIEW=1 and PRICE_VIEW=1 can read, but INSERT & UPDATE fail with 42501
      setActorRole(USER_TYPES.USER, DEFAULT_USER_RIGHTS);

      const readOk = await productService.getPriceHistory('PC0001');
      expect(readOk.error).toBeNull();
      expect(readOk.data.length).toBeGreaterThan(0);

      const userAddDenied = await productService.addPriceHistory({
        prodcode: 'PC0001',
        effdate: '2026-12-12',
        unitprice: 200,
      });
      expect(userAddDenied.error).not.toBeNull();
      expect(userAddDenied.error.code).toBe('42501');

      const userUpdDenied = await productService.updatePriceHistory({
        prodcode: 'PC0001',
        effdate: '2026-11-01',
        unitprice: 999,
      });
      expect(userUpdDenied.error).not.toBeNull();
      expect(userUpdDenied.error.code).toBe('42501');

      // ADMIN without explicit Products write rights also receives 42501
      setActorRole(USER_TYPES.ADMIN, DEFAULT_ADMIN_RIGHTS);
      const adminAddDenied = await productService.addPriceHistory({
        prodcode: 'PC0001',
        effdate: '2026-12-12',
        unitprice: 200,
      });
      expect(adminAddDenied.error).not.toBeNull();
      expect(adminAddDenied.error.code).toBe('42501');

      const adminUpdDenied = await productService.updatePriceHistory({
        prodcode: 'PC0001',
        effdate: '2026-11-01',
        unitprice: 999,
      });
      expect(adminUpdDenied.error).not.toBeNull();
      expect(adminUpdDenied.error.code).toBe('42501');

      // User with explicit PROD_ADD=1 can INSERT (but UPDATE still blocked with 42501)
      setActorRole(USER_TYPES.USER, {
        ...DEFAULT_USER_RIGHTS,
        PROD_ADD: 1,
      });

      const explicitAddOk = await productService.addPriceHistory({
        prodcode: 'PC0001',
        effdate: '2026-12-10',
        unitprice: 175.5,
      });
      expect(explicitAddOk.error).toBeNull();
      expect(explicitAddOk.data.unitprice).toBe(175.5);

      const explicitUpdDenied = await productService.updatePriceHistory({
        prodcode: 'PC0001',
        effdate: '2026-12-10',
        unitprice: 185.0,
      });
      expect(explicitUpdDenied.error).not.toBeNull();
      expect(explicitUpdDenied.error.code).toBe('42501');

      // User with explicit PROD_EDIT=1 can UPDATE
      setActorRole(USER_TYPES.USER, {
        ...DEFAULT_USER_RIGHTS,
        PROD_EDIT: 1,
      });
      const explicitUpdOk = await productService.updatePriceHistory({
        prodcode: 'PC0001',
        effdate: '2026-12-10',
        unitprice: 185.0,
      });
      expect(explicitUpdOk.error).toBeNull();
      expect(explicitUpdOk.data.unitprice).toBe(185);

      // SUPERADMIN can INSERT & UPDATE pricehist, but direct DELETE on pricehist is still 42501
      setActorRole(USER_TYPES.SUPERADMIN);
      const superAddOk = await productService.addPriceHistory({
        prodcode: 'PC0001',
        effdate: '2026-12-15',
        unitprice: 210.0,
      });
      expect(superAddOk.error).toBeNull();
      expect(superAddOk.data.unitprice).toBe(210);

      const superUpdOk = await productService.updatePriceHistory({
        prodcode: 'PC0001',
        effdate: '2026-12-15',
        unitprice: 215.0,
      });
      expect(superUpdOk.error).toBeNull();
      expect(superUpdOk.data.unitprice).toBe(215);

      const superDelPrice = await supabase
        .from(TABLES.PRICE_HIST)
        .delete()
        .eq('prodcode', 'PC0001');
      expect(superDelPrice.error).not.toBeNull();
      expect(superDelPrice.error.code).toBe('42501');
      expect(pricehistDeleteSpy).toHaveBeenCalled();
    });

    it.each([USER_TYPES.USER, USER_TYPES.ADMIN, USER_TYPES.SUPERADMIN])(
      'blocks direct hard DELETE bypass on customer & pricehist and writes on view-only tables for %s',
      async (role) => {
        setActorRole(role);

        const hardDeleteRes = await supabase
          .from(TABLES.CUSTOMER)
          .delete()
          .eq('custno', 'C0001');
        expect(hardDeleteRes.error).not.toBeNull();
        expect(hardDeleteRes.error.code).toBe('42501');
        expect(
          rlsState.customers.find((c) => c.custno === 'C0001')
        ).toBeDefined();

        const priceHistDeleteRes = await supabase
          .from(TABLES.PRICE_HIST)
          .delete()
          .eq('prodcode', 'PC0001');
        expect(priceHistDeleteRes.error).not.toBeNull();
        expect(priceHistDeleteRes.error.code).toBe('42501');

        const viewOnlyTargets = [
          {
            table: TABLES.SALES,
            row: {
              transno: 'TR999999',
              salesdate: '2026-12-01',
              custno: 'C0001',
              empno: 'E9',
            },
            keyCol: 'transno',
            keyVal: 'TR000001',
          },
          {
            table: TABLES.SALES_DETAIL,
            row: { transno: 'TR000001', prodcode: 'PC9999', quantity: 1 },
            keyCol: 'transno',
            keyVal: 'TR000001',
          },
          {
            table: TABLES.PRODUCT,
            row: { prodcode: 'PC9999', description: 'Unauthorized', unit: 'pc' },
            keyCol: 'prodcode',
            keyVal: 'PC0001',
          },
        ];

        for (const target of viewOnlyTargets) {
          const ins = await supabase.from(target.table).insert(target.row);
          expect(ins.error).not.toBeNull();
          expect(ins.error.code).toBe('42501');

          const upd = await supabase
            .from(target.table)
            .update({ tampered: true })
            .eq(target.keyCol, target.keyVal);
          expect(upd.error).not.toBeNull();
          expect(upd.error.code).toBe('42501');

          const del = await supabase
            .from(target.table)
            .delete()
            .eq(target.keyCol, target.keyVal);
          expect(del.error).not.toBeNull();
          expect(del.error.code).toBe('42501');
        }
      }
    );

    it('SQL RLS migrations 005, 006, 010, 011_restrict, and 011_reconcile contain zero DELETE FROM / TRUNCATE statements and enforce RLS invariants', () => {
      const migrationsDir = path.resolve(process.cwd(), 'db/migrations');
      const rlsCustomerSql = fs.readFileSync(
        path.join(migrationsDir, '005_rls_customer.sql'),
        'utf8'
      );
      const rlsViewOnlySql = fs.readFileSync(
        path.join(migrationsDir, '006_rls_view_only.sql'),
        'utf8'
      );
      const rlsPricehistSql = fs.readFileSync(
        path.join(migrationsDir, '010_pricehist_write_rls.sql'),
        'utf8'
      );
      const restrictPricehistSql = fs.readFileSync(
        path.join(migrationsDir, '011_restrict_pricehist_rls.sql'),
        'utf8'
      );
      const reconcileRbacSql = fs.readFileSync(
        path.join(migrationsDir, '011_reconcile_rbac_rls.sql'),
        'utf8'
      );

      for (const sql of [
        rlsCustomerSql,
        rlsViewOnlySql,
        rlsPricehistSql,
        restrictPricehistSql,
        reconcileRbacSql,
      ]) {
        const uncommented = sql.replace(/--.*$/gm, '');
        expect(uncommented).not.toMatch(/\bDELETE\s+FROM\b/i);
        expect(uncommented).not.toMatch(/\bTRUNCATE\s+(?!ON\b)/i);
      }

      // 005_rls_customer.sql checks
      expect(rlsCustomerSql).toMatch(/FUNCTION\s+public\.get_my_user_type\s*\(/i);
      expect(rlsCustomerSql).toMatch(/FUNCTION\s+public\.has_right\s*\(/i);
      expect(rlsCustomerSql).toMatch(/SECURITY\s+DEFINER/i);
      expect(rlsCustomerSql).toMatch(/SET\s+search_path\s*=\s*''/i);
      expect(rlsCustomerSql).not.toMatch(/\bFOR\s+DELETE\b/i);

      // 006_rls_view_only.sql checks
      expect(rlsViewOnlySql).toMatch(/\bFOR\s+SELECT\b/i);
      expect(rlsViewOnlySql).not.toMatch(/\bFOR\s+INSERT\b/i);
      expect(rlsViewOnlySql).not.toMatch(/\bFOR\s+UPDATE\b/i);
      expect(rlsViewOnlySql).not.toMatch(/\bFOR\s+DELETE\b/i);
      expect(rlsViewOnlySql).toMatch(/REVOKE\s+DELETE,\s*TRUNCATE\s+ON/i);

      // 010_pricehist_write_rls.sql checks
      expect(rlsPricehistSql).toMatch(/NULLIF\(auth\.jwt\(\)\s*->>\s*'email',\s*''\)/i);
      expect(rlsPricehistSql).toMatch(/\bFOR\s+INSERT\b/i);
      expect(rlsPricehistSql).toMatch(/\bFOR\s+UPDATE\b/i);
      expect(rlsPricehistSql).not.toMatch(/\bFOR\s+DELETE\b/i);
      expect(rlsPricehistSql).toMatch(
        /REVOKE\s+DELETE,\s*TRUNCATE\s+ON\s+public\.pricehist\b/i
      );

      // 011_restrict_pricehist_rls.sql checks
      expect(restrictPricehistSql).toMatch(/DROP\s+POLICY\s+IF\s+EXISTS/i);
      expect(restrictPricehistSql).toMatch(/SECURITY\s+DEFINER/i);
      expect(restrictPricehistSql).toMatch(/SET\s+search_path\s*=\s*''/i);
      expect(restrictPricehistSql).toMatch(/SUPERADMIN/);
      expect(restrictPricehistSql).toMatch(/"UserModule_Rights"/);
      expect(restrictPricehistSql).toMatch(/Prod_Mod/);
      expect(restrictPricehistSql).toMatch(/\bFOR\s+SELECT\b/i);
      expect(restrictPricehistSql).toMatch(/\bFOR\s+INSERT\b/i);
      expect(restrictPricehistSql).toMatch(/\bFOR\s+UPDATE\b/i);
      expect(restrictPricehistSql).not.toMatch(/\bFOR\s+DELETE\b/i);
      expect(restrictPricehistSql).toMatch(
        /REVOKE\s+DELETE,\s*TRUNCATE\s+ON\s+public\.pricehist\b/i
      );

      // 011_reconcile_rbac_rls.sql checks
      expect(reconcileRbacSql).toMatch(/FUNCTION\s+public\.audit_user\s*\(/i);
      expect(reconcileRbacSql).toMatch(/NULLIF\(auth\.jwt\(\)\s*->>\s*'email',\s*''\)/i);
      expect(reconcileRbacSql).toMatch(/REVOKE\s+INSERT,\s*UPDATE,\s*DELETE,\s*TRUNCATE\s+ON\s+public\.sales,\s*public\.salesdetail,\s*public\.product/i);
      expect(reconcileRbacSql).toMatch(/FUNCTION\s+public\.is_superadmin_user\s*\(/i);
      expect(reconcileRbacSql).toMatch(/user_type\s*<>\s*'SUPERADMIN'/i);
      expect(reconcileRbacSql).toMatch(/NOT\s+public\.is_superadmin_user\s*\(/i);
      expect(reconcileRbacSql).toMatch(/CREATE\s+OR\s+REPLACE\s+VIEW\s+public\.product_current_price\b/i);
      expect(reconcileRbacSql).toMatch(/CREATE\s+OR\s+REPLACE\s+VIEW\s+public\.customer_sales_summary\b/i);
      expect(reconcileRbacSql).toMatch(/FROM\s+public\.customer_active\b/i);
      expect(reconcileRbacSql).toMatch(/CREATE\s+OR\s+REPLACE\s+VIEW\s+public\.product_revenue\b/i);
      expect(reconcileRbacSql).not.toMatch(/\bFOR\s+DELETE\b/i);

      // Verify cmsContract module & RPC/view constants align with HopeDB schema
      expect(Object.values(MODULES)).toEqual([
        'Cust_Mod',
        'Sales_Mod',
        'Prod_Mod',
        'Adm_Mod',
      ]);
      expect(Object.values(VIEWS)).toContain('product_current_price');
      expect(Object.values(VIEWS)).toContain('customer_active');
      expect(Object.values(RPCS)).toContain('rpc_soft_delete_customer');
      expect(Object.values(RPCS)).toContain('rpc_restore_customer');
    });
  });
});
