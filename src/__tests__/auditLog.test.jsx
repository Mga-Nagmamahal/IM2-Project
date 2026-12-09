import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RECORD_STATUS, RIGHTS, TABLES, USER_TYPES } from '../constants/cmsContract';
import { normalizeDatabaseError, parseTriggerError } from '../utils/dbError';

const { fromMock, createBuilder, useAuthMock, getUsersMock } = vi.hoisted(() => {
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
    };
    state.builder = builder;
    return builder;
  };

  return {
    fromMock: vi.fn(() => state.builder || makeBuilder()),
    createBuilder: makeBuilder,
    useAuthMock: vi.fn(),
    getUsersMock: vi.fn(),
  };
});

vi.mock('../lib/supabaseClient', () => ({
  supabase: {
    from: fromMock,
  },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

vi.mock('../services/adminService', () => ({
  SUPERADMIN_MODIFICATION_ERROR: 'SUPERADMIN accounts cannot be modified',
  getUsers: getUsersMock,
  activateUser: vi.fn(),
  deactivateUser: vi.fn(),
  getUserRights: vi.fn(),
  updateUserRight: vi.fn(),
}));

import {
  listAuditLogs,
  getRecordAuditHistory,
} from '../services/auditLogService';
import AuditLogViewer from '../components/AuditLogViewer.jsx';
import AdminPage from '../pages/AdminPage.jsx';

const SAMPLE_AUDIT_ROWS = [
  {
    audit_id: 101,
    table_name: 'customer',
    action: 'EDIT',
    record_key: 'C0001',
    old_values: { custname: 'Old Name', payterm: 'COD' },
    new_values: { custname: 'New Name', payterm: '30D' },
    action_by: 'jdoe_admin',
    action_at: '2026-12-06T03:00:00.000Z',
  },
  {
    audit_id: 100,
    table_name: 'employee',
    action: 'ADD',
    record_key: '00001',
    old_values: null,
    new_values: { empno: '00001', lastname: 'Smith' },
    action_by: 'system',
    action_at: '2026-12-06T02:00:00.000Z',
  },
];

describe('dbError trigger parser', () => {
  it('parses trg_check_children() PostgreSQL exceptions cleanly', () => {
    const raw = {
      message:
        'Cannot delete customer row: 4 active related record(s) still exist.',
      code: 'P0001',
    };

    const parsed = parseTriggerError(raw);
    expect(parsed.isTriggerError).toBe(true);
    expect(parsed.isActiveChildrenError).toBe(true);
    expect(parsed.blockedTable).toBe('customer');
    expect(parsed.activeChildCount).toBe(4);
    expect(parsed.message).toMatch(/4 active related record\(s\)/i);

    const err = normalizeDatabaseError(raw, 'Fallback');
    expect(err).toBeInstanceOf(Error);
    expect(err.isActiveChildrenError).toBe(true);
    expect(err.code).toBe('P0001');
  });

  it('parses trg_block_hard_delete() and trg_protect_audit_log() exceptions', () => {
    const hardDel = normalizeDatabaseError(
      { message: 'Hard delete/truncate not allowed on customer.' },
      'Fallback'
    );
    expect(hardDel.isHardDeleteBlocked).toBe(true);
    expect(hardDel.blockedTable).toBe('customer');

    const auditProtect = normalizeDatabaseError(
      { message: 'audit_log is append-only.' },
      'Fallback'
    );
    expect(auditProtect.isAuditLogProtected).toBe(true);
  });
});

describe('auditLogService', () => {
  let builder;

  beforeEach(() => {
    vi.clearAllMocks();
    builder = createBuilder();
  });

  it('contains zero write mutations or console.log statements', () => {
    const source = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/auditLogService.js'),
      'utf8'
    );
    expect(source).not.toMatch(/\bconsole\.log\b/);
    expect(source).not.toMatch(/\.insert\s*\(/);
    expect(source).not.toMatch(/\.update\s*\(/);
    expect(source).not.toMatch(/\.delete\s*\(/);
  });

  it('queries audit_log ordered by audit_id descending with filters and pagination', async () => {
    builder.range.mockResolvedValue({
      data: SAMPLE_AUDIT_ROWS,
      count: 2,
      error: null,
    });

    const res = await listAuditLogs({
      tableName: 'customer',
      action: 'EDIT',
      search: ' C0001, (jdoe) ',
      page: 2,
      pageSize: 10,
    });

    expect(fromMock).toHaveBeenCalledWith(TABLES.AUDIT_LOG);
    expect(builder.eq).toHaveBeenCalledWith('table_name', 'customer');
    expect(builder.eq).toHaveBeenCalledWith('action', 'EDIT');
    expect(builder.or).toHaveBeenCalledWith(
      'record_key.ilike.%C0001 jdoe%,action_by.ilike.%C0001 jdoe%,table_name.ilike.%C0001 jdoe%'
    );
    expect(builder.order).toHaveBeenCalledWith('audit_id', {
      ascending: false,
    });
    expect(builder.range).toHaveBeenCalledWith(10, 19);
    expect(res).toEqual({
      data: SAMPLE_AUDIT_ROWS,
      count: 2,
      error: null,
    });
  });

  it('validates action, page, pageSize, and record history arguments', async () => {
    const badAction = await listAuditLogs({ action: 'TRUNCATE' });
    expect(badAction.error).toBeInstanceOf(Error);

    const badPage = await listAuditLogs({ page: 0 });
    expect(badPage.error).toBeInstanceOf(Error);

    const badSize = await listAuditLogs({ pageSize: 200 });
    expect(badSize.error).toBeInstanceOf(Error);

    const badTable = await getRecordAuditHistory('', 'C0001');
    expect(badTable.error).toBeInstanceOf(Error);

    const badKey = await getRecordAuditHistory('customer', '  ');
    expect(badKey.error).toBeInstanceOf(Error);

    expect(fromMock).not.toHaveBeenCalled();
  });
});

describe('AuditLogViewer & AdminPage', () => {
  let builder;

  beforeEach(() => {
    vi.clearAllMocks();
    builder = createBuilder();
    builder.range.mockResolvedValue({
      data: SAMPLE_AUDIT_ROWS,
      count: 2,
      error: null,
    });
    useAuthMock.mockReturnValue({
      loading: false,
      isSuperAdmin: false,
      profile: {
        userId: 'admin-1',
        username: 'ops_admin',
        email: 'admin@hope.com',
        user_type: USER_TYPES.ADMIN,
        record_status: RECORD_STATUS.ACTIVE,
      },
      hasRight: (code) => code === RIGHTS.ADM_USER,
    });
    getUsersMock.mockResolvedValue({
      data: [
        {
          userId: 'user-1',
          firstName: 'Jane',
          lastName: 'Doe',
          username: 'jdoe_staff',
          email: 'jdoe@hope.com',
          user_type: USER_TYPES.USER,
          record_status: RECORD_STATUS.ACTIVE,
          stamp: 'ADD system 2026-12-01 09:00 AM',
        },
      ],
      error: null,
    });
  });

  it('renders audit entries inside AdminPage and supports table/action filters', async () => {
    const user = userEvent.setup();
    render(<AdminPage />);

    expect(
      screen.getByRole('heading', { name: /^Admin$/i })
    ).toBeInTheDocument();
    expect(await screen.findByText('jdoe_staff')).toBeInTheDocument();

    expect(await screen.findByText('jdoe_admin')).toBeInTheDocument();
    expect(screen.getByText('C0001')).toBeInTheDocument();
    expect(screen.getByText(/custname: Old Name/i)).toBeInTheDocument();

    await user.selectOptions(
      screen.getByRole('combobox', { name: /Filter by table/i }),
      'customer'
    );
    await waitFor(() => {
      expect(builder.eq).toHaveBeenCalledWith('table_name', 'customer');
    });

    await user.selectOptions(
      screen.getByRole('combobox', { name: /Filter by action/i }),
      'EDIT'
    );
    await waitFor(() => {
      expect(builder.eq).toHaveBeenCalledWith('action', 'EDIT');
    });
  });

  it('renders error alert with Retry and empty state cleanly', async () => {
    const user = userEvent.setup();
    builder.range.mockResolvedValueOnce({
      data: null,
      count: null,
      error: { message: 'Audit log access denied' },
    });

    render(<AuditLogViewer />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Audit log access denied');

    builder.range.mockResolvedValueOnce({
      data: [],
      count: 0,
      error: null,
    });
    await user.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(
      await screen.findByText('No audit log entries found')
    ).toBeInTheDocument();
  });
});
