import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  TABLES,
  USER_TYPES,
  RECORD_STATUS,
  MODULES,
  RIGHTS,
} from '../constants/cmsContract';

const { fromMock, queueBuilder, resetMockState, getBuilders } = vi.hoisted(
  () => {
    const state = {
      queue: [],
      builders: [],
    };

    const createChainableBuilder = (resolution = { data: null, error: null }) => {
      const builder = {
        select: vi.fn(() => builder),
        eq: vi.fn(() => builder),
        or: vi.fn(() => builder),
        update: vi.fn(() => builder),
        insert: vi.fn(() => builder),
        delete: vi.fn(() => builder),
        order: vi.fn(() => builder),
        single: vi.fn(() => Promise.resolve(resolution)),
        maybeSingle: vi.fn(() => Promise.resolve(resolution)),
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
        state.builders.push(next);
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
        state.builders = [];
      },
      getBuilders: () => state.builders,
    };
  }
);

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    from: fromMock,
  },
}));

import {
  SUPERADMIN_MODIFICATION_ERROR,
  getUsers,
  getUserRights,
  getModules,
  getRights,
  activateUser,
  deactivateUser,
  updateUserRight,
} from '../services/adminService';

const SAMPLE_USER = {
  userId: '11111111-1111-4111-8111-111111111111',
  firstName: 'Jane',
  lastName: 'Doe',
  username: 'jdoe',
  email: 'jdoe@hopeinc.com',
  user_type: USER_TYPES.USER,
  record_status: RECORD_STATUS.INACTIVE,
  stamp: 'ADD system 2026-12-05 09:00 AM',
};

const SAMPLE_ADMIN = {
  userId: '22222222-2222-4222-8222-222222222222',
  firstName: 'Alex',
  lastName: 'Admin',
  username: 'admin1',
  email: 'admin1@hopeinc.com',
  user_type: USER_TYPES.ADMIN,
  record_status: RECORD_STATUS.ACTIVE,
  stamp: 'ADD system 2026-12-05 09:00 AM',
};

const SAMPLE_SUPERADMIN = {
  userId: '33333333-3333-4333-8333-333333333333',
  firstName: 'Jeremias',
  lastName: 'Esperanza',
  username: 'jcesperanza',
  email: 'jcesperanza@neu.edu.ph',
  user_type: USER_TYPES.SUPERADMIN,
  record_status: RECORD_STATUS.ACTIVE,
  stamp: 'ADD system 2026-12-05 09:00 AM',
};

describe('adminService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockState();
  });

  describe('getUsers', () => {
    it('queries TABLES.USER ordered by username and firstName and returns data', async () => {
      const builder = queueBuilder({
        data: [SAMPLE_ADMIN, SAMPLE_USER],
        error: null,
      });

      const result = await getUsers();

      expect(fromMock).toHaveBeenCalledWith(TABLES.USER);
      expect(builder.select).toHaveBeenCalledWith(
        'userId, firstName, lastName, username, email, user_type, record_status, stamp'
      );
      expect(builder.or).not.toHaveBeenCalled();
      expect(builder.order).toHaveBeenNthCalledWith(1, 'username', {
        ascending: true,
      });
      expect(builder.order).toHaveBeenNthCalledWith(2, 'firstName', {
        ascending: true,
      });
      expect(result).toEqual({
        data: [SAMPLE_ADMIN, SAMPLE_USER],
        error: null,
      });
    });

    it('sanitizes search punctuation and filters across username, firstName, lastName, and email', async () => {
      const builder = queueBuilder({
        data: [SAMPLE_USER],
        error: null,
      });

      const result = await getUsers({ search: '  jdoe, (hope) ' });

      expect(builder.or).toHaveBeenCalledWith(
        'username.ilike.%jdoe hope%,firstName.ilike.%jdoe hope%,lastName.ilike.%jdoe hope%,email.ilike.%jdoe hope%'
      );
      expect(result).toEqual({
        data: [SAMPLE_USER],
        error: null,
      });
    });

    it('normalizes Supabase query errors and thrown exceptions without throwing', async () => {
      queueBuilder({
        data: null,
        error: { message: 'Permission denied', code: '42501', status: 403 },
      });

      const errRes = await getUsers();
      expect(errRes.data).toBeNull();
      expect(errRes.error).toBeInstanceOf(Error);
      expect(errRes.error.message).toBe('Permission denied');
      expect(errRes.error.code).toBe('42501');
      expect(errRes.error.status).toBe(403);

      queueBuilder(null, (builder) => {
        builder.order.mockImplementationOnce(() => builder);
        builder.order.mockRejectedValueOnce(new Error('Network timeout'));
      });

      const thrownRes = await getUsers();
      expect(thrownRes.data).toBeNull();
      expect(thrownRes.error).toBeInstanceOf(Error);
      expect(thrownRes.error.message).toBe('Network timeout');
    });
  });

  describe('getUserRights, getModules, and getRights', () => {
    it('queries TABLES.USER_MODULE_RIGHTS for a userId ordered by moduleCode and rightCode', async () => {
      const rows = [
        {
          userId: SAMPLE_USER.userId,
          moduleCode: MODULES.CUST,
          rightCode: RIGHTS.CUST_VIEW,
          hasRight: 1,
        },
      ];
      const builder = queueBuilder({ data: rows, error: null });

      const result = await getUserRights(` ${SAMPLE_USER.userId} `);

      expect(fromMock).toHaveBeenCalledWith(TABLES.USER_MODULE_RIGHTS);
      expect(builder.select).toHaveBeenCalledWith(
        'userId, moduleCode, rightCode, hasRight'
      );
      expect(builder.eq).toHaveBeenCalledWith('userId', SAMPLE_USER.userId);
      expect(builder.order).toHaveBeenNthCalledWith(1, 'moduleCode', {
        ascending: true,
      });
      expect(builder.order).toHaveBeenNthCalledWith(2, 'rightCode', {
        ascending: true,
      });
      expect(result).toEqual({ data: rows, error: null });
    });

    it('rejects empty userId in getUserRights without querying Supabase', async () => {
      const res = await getUserRights('   ');
      expect(res.data).toBeNull();
      expect(res.error).toBeInstanceOf(Error);
      expect(fromMock).not.toHaveBeenCalled();
    });

    it('loads modules from TABLES.MODULE and rights from TABLES.RIGHTS', async () => {
      const moduleRows = [{ moduleCode: MODULES.CUST, moduleName: 'Customer' }];
      const rightRows = [
        {
          rightCode: RIGHTS.CUST_VIEW,
          rightName: 'View Customers',
          moduleCode: MODULES.CUST,
        },
      ];

      const modBuilder = queueBuilder({ data: moduleRows, error: null });
      const rightsBuilder = queueBuilder({ data: rightRows, error: null });

      const modRes = await getModules();
      expect(fromMock).toHaveBeenNthCalledWith(1, TABLES.MODULE);
      expect(modBuilder.order).toHaveBeenCalledWith('moduleCode', {
        ascending: true,
      });
      expect(modRes).toEqual({ data: moduleRows, error: null });

      const rightsRes = await getRights();
      expect(fromMock).toHaveBeenNthCalledWith(2, TABLES.RIGHTS);
      expect(rightsBuilder.order).toHaveBeenNthCalledWith(1, 'moduleCode', {
        ascending: true,
      });
      expect(rightsBuilder.order).toHaveBeenNthCalledWith(2, 'rightCode', {
        ascending: true,
      });
      expect(rightsRes).toEqual({ data: rightRows, error: null });
    });
  });

  describe('activateUser', () => {
    it('checks user_type first and activates a non-SUPERADMIN user with ACTIVATE stamp', async () => {
      const activated = {
        ...SAMPLE_USER,
        record_status: RECORD_STATUS.ACTIVE,
        stamp: 'ACTIVATE admin1 2026-12-07 03:54 AM',
      };

      const lookupBuilder = queueBuilder({
        data: { userId: SAMPLE_USER.userId, user_type: USER_TYPES.USER },
        error: null,
      });
      const updateBuilder = queueBuilder({
        data: activated,
        error: null,
      });

      const res = await activateUser(` ${SAMPLE_USER.userId} `, 'admin1');

      expect(fromMock).toHaveBeenNthCalledWith(1, TABLES.USER);
      expect(lookupBuilder.select).toHaveBeenCalledWith('userId, user_type');
      expect(lookupBuilder.eq).toHaveBeenCalledWith(
        'userId',
        SAMPLE_USER.userId
      );
      expect(lookupBuilder.maybeSingle).toHaveBeenCalledTimes(1);

      expect(fromMock).toHaveBeenNthCalledWith(2, TABLES.USER);
      expect(updateBuilder.update).toHaveBeenCalledTimes(1);
      const patch = updateBuilder.update.mock.calls[0][0];
      expect(patch.record_status).toBe(RECORD_STATUS.ACTIVE);
      expect(patch.stamp).toMatch(
        /^ACTIVATE admin1 \d{4}-\d{2}-\d{2} \d{2}:\d{2} (AM|PM)$/
      );
      expect(patch.stamp.length).toBeLessThanOrEqual(60);
      expect(updateBuilder.eq).toHaveBeenCalledWith(
        'userId',
        SAMPLE_USER.userId
      );
      expect(updateBuilder.delete).not.toHaveBeenCalled();
      expect(res).toEqual({ data: activated, error: null });
    });

    it('strictly rejects activating a SUPERADMIN user and never calls update', async () => {
      const lookupBuilder = queueBuilder({
        data: {
          userId: SAMPLE_SUPERADMIN.userId,
          user_type: USER_TYPES.SUPERADMIN,
        },
        error: null,
      });

      const res = await activateUser(SAMPLE_SUPERADMIN.userId, 'admin1');

      expect(fromMock).toHaveBeenCalledTimes(1);
      expect(fromMock).toHaveBeenCalledWith(TABLES.USER);
      expect(lookupBuilder.update).not.toHaveBeenCalled();
      expect(lookupBuilder.delete).not.toHaveBeenCalled();
      expect(res.data).toBeNull();
      expect(res.error).toBeInstanceOf(Error);
      expect(res.error.message).toBe(SUPERADMIN_MODIFICATION_ERROR);
      expect(res.error.message).toBe('SUPERADMIN accounts cannot be modified');
    });

    it('validates userId and handles missing user, lookup error, and update error', async () => {
      const invalid = await activateUser('', 'admin1');
      expect(invalid.data).toBeNull();
      expect(invalid.error).toBeInstanceOf(Error);
      expect(fromMock).not.toHaveBeenCalled();

      queueBuilder({ data: null, error: null });
      const missing = await activateUser(SAMPLE_USER.userId, 'admin1');
      expect(missing.data).toBeNull();
      expect(missing.error.message).toBe('User not found.');
      expect(getBuilders()).toHaveLength(1);

      queueBuilder({
        data: null,
        error: { message: 'Lookup failed', status: 500 },
      });
      const lookupErr = await activateUser(SAMPLE_USER.userId, 'admin1');
      expect(lookupErr.data).toBeNull();
      expect(lookupErr.error.message).toBe('Lookup failed');

      queueBuilder({
        data: { userId: SAMPLE_USER.userId, user_type: USER_TYPES.USER },
        error: null,
      });
      queueBuilder({
        data: null,
        error: { message: 'Update denied by RLS', code: '42501' },
      });
      const updateErr = await activateUser(SAMPLE_USER.userId, 'admin1');
      expect(updateErr.data).toBeNull();
      expect(updateErr.error.message).toBe('Update denied by RLS');
    });
  });

  describe('deactivateUser', () => {
    it('checks user_type first and soft-deactivates a non-SUPERADMIN user with DEACTIVATE stamp', async () => {
      const deactivated = {
        ...SAMPLE_ADMIN,
        record_status: RECORD_STATUS.INACTIVE,
        stamp: 'DEACTIVATE superadmin_test 2026-12-07 03:54 AM',
      };

      const lookupBuilder = queueBuilder({
        data: { userId: SAMPLE_ADMIN.userId, user_type: USER_TYPES.ADMIN },
        error: null,
      });
      const updateBuilder = queueBuilder({
        data: deactivated,
        error: null,
      });

      const res = await deactivateUser(
        ` ${SAMPLE_ADMIN.userId} `,
        'superadmin_test'
      );

      expect(fromMock).toHaveBeenNthCalledWith(1, TABLES.USER);
      expect(lookupBuilder.maybeSingle).toHaveBeenCalledTimes(1);

      expect(fromMock).toHaveBeenNthCalledWith(2, TABLES.USER);
      expect(updateBuilder.delete).not.toHaveBeenCalled();
      expect(updateBuilder.update).toHaveBeenCalledTimes(1);
      const patch = updateBuilder.update.mock.calls[0][0];
      expect(patch.record_status).toBe(RECORD_STATUS.INACTIVE);
      expect(patch.stamp).toMatch(
        /^DEACTIVATE superadmin_test \d{4}-\d{2}-\d{2} \d{2}:\d{2} (AM|PM)$/
      );
      expect(patch.stamp.length).toBeLessThanOrEqual(60);
      expect(updateBuilder.eq).toHaveBeenCalledWith(
        'userId',
        SAMPLE_ADMIN.userId
      );
      expect(res).toEqual({ data: deactivated, error: null });
    });

    it('strictly rejects deactivating a SUPERADMIN user and never calls update or delete', async () => {
      const lookupBuilder = queueBuilder({
        data: {
          userId: SAMPLE_SUPERADMIN.userId,
          user_type: USER_TYPES.SUPERADMIN,
        },
        error: null,
      });

      const res = await deactivateUser(SAMPLE_SUPERADMIN.userId, 'admin1');

      expect(fromMock).toHaveBeenCalledTimes(1);
      expect(lookupBuilder.update).not.toHaveBeenCalled();
      expect(lookupBuilder.delete).not.toHaveBeenCalled();
      expect(res.data).toBeNull();
      expect(res.error).toBeInstanceOf(Error);
      expect(res.error.message).toBe('SUPERADMIN accounts cannot be modified');
    });

    it('normalizes exceptions during deactivateUser without throwing', async () => {
      queueBuilder({
        data: { userId: SAMPLE_USER.userId, user_type: USER_TYPES.USER },
        error: null,
      });
      queueBuilder(null, (builder) => {
        builder.single.mockRejectedValue(new Error('Socket disconnected'));
      });

      const res = await deactivateUser(SAMPLE_USER.userId, 'admin1');
      expect(res.data).toBeNull();
      expect(res.error).toBeInstanceOf(Error);
      expect(res.error.message).toBe('Socket disconnected');
    });
  });

  describe('updateUserRight', () => {
    it('checks user_type first and updates hasRight (0 or 1) in TABLES.USER_MODULE_RIGHTS', async () => {
      const updatedRow = {
        userId: SAMPLE_USER.userId,
        moduleCode: MODULES.CUST,
        rightCode: RIGHTS.CUST_ADD,
        hasRight: 1,
      };

      const lookupBuilder = queueBuilder({
        data: { userId: SAMPLE_USER.userId, user_type: USER_TYPES.USER },
        error: null,
      });
      const updateBuilder = queueBuilder({
        data: updatedRow,
        error: null,
      });

      const res = await updateUserRight(
        ` ${SAMPLE_USER.userId} `,
        ` ${MODULES.CUST} `,
        ` ${RIGHTS.CUST_ADD} `,
        1
      );

      expect(fromMock).toHaveBeenNthCalledWith(1, TABLES.USER);
      expect(lookupBuilder.eq).toHaveBeenCalledWith(
        'userId',
        SAMPLE_USER.userId
      );

      expect(fromMock).toHaveBeenNthCalledWith(2, TABLES.USER_MODULE_RIGHTS);
      expect(updateBuilder.update).toHaveBeenCalledWith({ hasRight: 1 });
      expect(updateBuilder.eq).toHaveBeenNthCalledWith(
        1,
        'userId',
        SAMPLE_USER.userId
      );
      expect(updateBuilder.eq).toHaveBeenNthCalledWith(
        2,
        'moduleCode',
        MODULES.CUST
      );
      expect(updateBuilder.eq).toHaveBeenNthCalledWith(
        3,
        'rightCode',
        RIGHTS.CUST_ADD
      );
      expect(updateBuilder.select).toHaveBeenCalledWith(
        'userId, moduleCode, rightCode, hasRight'
      );
      expect(updateBuilder.delete).not.toHaveBeenCalled();
      expect(res).toEqual({ data: updatedRow, error: null });
    });

    it('accepts boolean true/false and normalizes them to 1/0', async () => {
      queueBuilder({
        data: { userId: SAMPLE_USER.userId, user_type: USER_TYPES.USER },
        error: null,
      });
      const disableBuilder = queueBuilder({
        data: {
          userId: SAMPLE_USER.userId,
          moduleCode: MODULES.CUST,
          rightCode: RIGHTS.CUST_ADD,
          hasRight: 0,
        },
        error: null,
      });

      const offRes = await updateUserRight(
        SAMPLE_USER.userId,
        MODULES.CUST,
        RIGHTS.CUST_ADD,
        false
      );
      expect(disableBuilder.update).toHaveBeenCalledWith({ hasRight: 0 });
      expect(offRes.error).toBeNull();

      resetMockState();
      queueBuilder({
        data: { userId: SAMPLE_USER.userId, user_type: USER_TYPES.USER },
        error: null,
      });
      const enableBuilder = queueBuilder({
        data: {
          userId: SAMPLE_USER.userId,
          moduleCode: MODULES.CUST,
          rightCode: RIGHTS.CUST_ADD,
          hasRight: 1,
        },
        error: null,
      });

      const onRes = await updateUserRight(
        SAMPLE_USER.userId,
        MODULES.CUST,
        RIGHTS.CUST_ADD,
        true
      );
      expect(enableBuilder.update).toHaveBeenCalledWith({ hasRight: 1 });
      expect(onRes.error).toBeNull();
    });

    it('strictly rejects modifying rights of a SUPERADMIN user without touching UserModule_Rights', async () => {
      const lookupBuilder = queueBuilder({
        data: {
          userId: SAMPLE_SUPERADMIN.userId,
          user_type: USER_TYPES.SUPERADMIN,
        },
        error: null,
      });

      const res = await updateUserRight(
        SAMPLE_SUPERADMIN.userId,
        MODULES.ADM,
        RIGHTS.ADM_USER,
        0
      );

      expect(fromMock).toHaveBeenCalledTimes(1);
      expect(fromMock).toHaveBeenCalledWith(TABLES.USER);
      expect(fromMock).not.toHaveBeenCalledWith(TABLES.USER_MODULE_RIGHTS);
      expect(lookupBuilder.update).not.toHaveBeenCalled();
      expect(lookupBuilder.delete).not.toHaveBeenCalled();
      expect(res.data).toBeNull();
      expect(res.error).toBeInstanceOf(Error);
      expect(res.error.message).toBe('SUPERADMIN accounts cannot be modified');
    });

    it('rejects missing identifiers or invalid hasRight values before calling Supabase', async () => {
      const invalidCases = [
        ['', MODULES.CUST, RIGHTS.CUST_ADD, 1],
        [SAMPLE_USER.userId, '', RIGHTS.CUST_ADD, 1],
        [SAMPLE_USER.userId, MODULES.CUST, '', 1],
        [SAMPLE_USER.userId, MODULES.CUST, RIGHTS.CUST_ADD, 2],
        [SAMPLE_USER.userId, MODULES.CUST, RIGHTS.CUST_ADD, -1],
        [SAMPLE_USER.userId, MODULES.CUST, RIGHTS.CUST_ADD, '1'],
        [SAMPLE_USER.userId, MODULES.CUST, RIGHTS.CUST_ADD, null],
      ];

      for (const args of invalidCases) {
        const res = await updateUserRight(...args);
        expect(res.data).toBeNull();
        expect(res.error).toBeInstanceOf(Error);
      }

      expect(fromMock).not.toHaveBeenCalled();
    });

    it('normalizes Supabase update errors on UserModule_Rights', async () => {
      queueBuilder({
        data: { userId: SAMPLE_USER.userId, user_type: USER_TYPES.USER },
        error: null,
      });
      queueBuilder({
        data: null,
        error: { message: 'RLS policy rejected update', code: '42501' },
      });

      const res = await updateUserRight(
        SAMPLE_USER.userId,
        MODULES.CUST,
        RIGHTS.CUST_ADD,
        1
      );

      expect(res.data).toBeNull();
      expect(res.error).toBeInstanceOf(Error);
      expect(res.error.message).toBe('RLS policy rejected update');
      expect(res.error.code).toBe('42501');
    });
  });
});
