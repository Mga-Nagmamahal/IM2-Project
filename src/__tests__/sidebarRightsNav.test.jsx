import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  RECORD_STATUS,
  RIGHTS,
  ROUTES,
  USER_TYPES,
} from '../constants/cmsContract';

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: useAuthMock,
}));

import { UserRightsContext } from '../context/UserRightsContext.jsx';
import Sidebar from '../components/Sidebar.jsx';

const ALL_RIGHT_CODES = Object.values(RIGHTS);

function buildRightsMap(overrides = {}) {
  const base = ALL_RIGHT_CODES.reduce((acc, code) => {
    acc[code] = 0;
    return acc;
  }, {});
  return { ...base, ...overrides };
}

function createRightsContextValue({ userType, rightsMap }) {
  const isSuperAdmin = userType === USER_TYPES.SUPERADMIN;
  return {
    rights: rightsMap,
    loading: false,
    error: null,
    isSuperAdmin,
    hasRight: (code) => {
      if (isSuperAdmin) {
        return true;
      }
      return Boolean(rightsMap?.[code] === 1);
    },
    refreshRights: vi.fn(),
  };
}

function setAuthState({
  userType = USER_TYPES.USER,
  recordStatus = RECORD_STATUS.ACTIVE,
  isAuthenticated = true,
  email = 'staff@hope.com',
} = {}) {
  useAuthMock.mockReturnValue({
    session: isAuthenticated ? { user: { id: 'user-1', email } } : null,
    user: isAuthenticated ? { id: 'user-1', email } : null,
    profile: {
      userId: 'user-1',
      email,
      user_type: userType,
      record_status: recordStatus,
    },
    loading: false,
    isAuthenticated,
  });
}

function renderSidebarWithRights({
  userType = USER_TYPES.USER,
  recordStatus = RECORD_STATUS.ACTIVE,
  isAuthenticated = true,
  rightsOverrides = {},
  isOpen = true,
} = {}) {
  setAuthState({ userType, recordStatus, isAuthenticated });
  const rightsMap = buildRightsMap(rightsOverrides);
  const rightsValue = createRightsContextValue({ userType, rightsMap });

  return render(
    <UserRightsContext.Provider value={rightsValue}>
      <MemoryRouter initialEntries={[ROUTES.CUSTOMERS]}>
        <Sidebar isOpen={isOpen} onClose={vi.fn()} />
      </MemoryRouter>
    </UserRightsContext.Provider>
  );
}

function getNavContainers() {
  const desktopNav = screen.getByRole('navigation', {
    name: /Primary navigation/i,
  });
  const mobileDialog = screen.getByRole('dialog', {
    name: /Mobile navigation/i,
  });
  const mobileNav = within(mobileDialog).getByRole('navigation', {
    name: /Mobile navigation/i,
  });
  return [desktopNav, mobileNav];
}

function expectLinksState(navContainers, expectedVisible, expectedHidden) {
  for (const nav of navContainers) {
    for (const [label, route] of expectedVisible) {
      const link = within(nav).getByRole('link', { name: label });
      expect(link).toHaveAttribute('href', route);
    }
    for (const label of expectedHidden) {
      expect(
        within(nav).queryByRole('link', { name: label })
      ).not.toBeInTheDocument();
    }
  }
}

const CORE_AND_REPORT_LINKS = [
  ['Customers', ROUTES.CUSTOMERS],
  ['Sales', ROUTES.SALES],
  ['Products', ROUTES.PRODUCTS],
  ['Customer Sales Report', ROUTES.REPORTS_CUSTOMER_SALES],
  ['Top Customers Report', ROUTES.REPORTS_TOP_CUSTOMERS],
  ['Product Revenue', ROUTES.REPORTS_PRODUCT_REVENUE],
];

const ALL_8_LINKS = [
  ...CORE_AND_REPORT_LINKS,
  ['Deleted Customers', ROUTES.DELETED_CUSTOMERS],
  ['Admin', ROUTES.ADMIN],
];

describe('PR #35 Sidebar Rights & Role Navigation Gating', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('USER with standard view rights sees Core & Reports links and hides Deleted Customers and Admin in desktop and mobile nav', () => {
    renderSidebarWithRights({
      userType: USER_TYPES.USER,
      rightsOverrides: {
        [RIGHTS.CUST_VIEW]: 1,
        [RIGHTS.SALES_VIEW]: 1,
        [RIGHTS.PROD_VIEW]: 1,
        [RIGHTS.ADM_USER]: 0,
      },
    });

    const navContainers = getNavContainers();
    expectLinksState(navContainers, CORE_AND_REPORT_LINKS, [
      'Deleted Customers',
      'Admin',
    ]);
    for (const nav of navContainers) {
      expect(within(nav).queryByText('Administration')).not.toBeInTheDocument();
    }
  });

  it('USER with granular or missing view rights hides gated Core and Report links accordingly', () => {
    const partialView = renderSidebarWithRights({
      userType: USER_TYPES.USER,
      rightsOverrides: {
        [RIGHTS.CUST_VIEW]: 1,
        [RIGHTS.SALES_VIEW]: 0,
        [RIGHTS.PROD_VIEW]: 0,
        [RIGHTS.ADM_USER]: 0,
      },
    });

    expectLinksState(
      getNavContainers(),
      [
        ['Customers', ROUTES.CUSTOMERS],
        ['Customer Sales Report', ROUTES.REPORTS_CUSTOMER_SALES],
        ['Top Customers Report', ROUTES.REPORTS_TOP_CUSTOMERS],
        ['Product Revenue', ROUTES.REPORTS_PRODUCT_REVENUE],
      ],
      ['Sales', 'Products', 'Deleted Customers', 'Admin']
    );
    partialView.unmount();

    renderSidebarWithRights({
      userType: USER_TYPES.USER,
      rightsOverrides: {
        [RIGHTS.CUST_VIEW]: 0,
        [RIGHTS.SALES_VIEW]: 0,
        [RIGHTS.PROD_VIEW]: 0,
        [RIGHTS.ADM_USER]: 0,
      },
    });

    expectLinksState(
      getNavContainers(),
      [],
      ALL_8_LINKS.map(([label]) => label)
    );
  });

  it('ADMIN with ADM_USER=1 and view rights shows all 8 links including Deleted Customers and Admin', () => {
    renderSidebarWithRights({
      userType: USER_TYPES.ADMIN,
      rightsOverrides: {
        [RIGHTS.CUST_VIEW]: 1,
        [RIGHTS.SALES_VIEW]: 1,
        [RIGHTS.PROD_VIEW]: 1,
        [RIGHTS.ADM_USER]: 1,
      },
    });

    expectLinksState(getNavContainers(), ALL_8_LINKS, []);
  });

  it('ADMIN with ADM_USER=0 shows Deleted Customers and hides Admin in desktop and mobile nav', () => {
    renderSidebarWithRights({
      userType: USER_TYPES.ADMIN,
      rightsOverrides: {
        [RIGHTS.CUST_VIEW]: 1,
        [RIGHTS.SALES_VIEW]: 1,
        [RIGHTS.PROD_VIEW]: 1,
        [RIGHTS.ADM_USER]: 0,
      },
    });

    expectLinksState(
      getNavContainers(),
      [
        ...CORE_AND_REPORT_LINKS,
        ['Deleted Customers', ROUTES.DELETED_CUSTOMERS],
      ],
      ['Admin']
    );
  });

  it('SUPERADMIN sees all 8 navigation links even when explicit rights map is all 0', () => {
    renderSidebarWithRights({
      userType: USER_TYPES.SUPERADMIN,
      rightsOverrides: {},
    });

    expectLinksState(getNavContainers(), ALL_8_LINKS, []);
  });

  it('hides all gated navigation links for INACTIVE or unauthenticated users', () => {
    const inactiveView = renderSidebarWithRights({
      userType: USER_TYPES.ADMIN,
      recordStatus: RECORD_STATUS.INACTIVE,
      isAuthenticated: true,
      rightsOverrides: {
        [RIGHTS.CUST_VIEW]: 1,
        [RIGHTS.SALES_VIEW]: 1,
        [RIGHTS.PROD_VIEW]: 1,
        [RIGHTS.ADM_USER]: 1,
      },
    });

    expectLinksState(
      getNavContainers(),
      [],
      ALL_8_LINKS.map(([label]) => label)
    );
    inactiveView.unmount();

    renderSidebarWithRights({
      userType: USER_TYPES.SUPERADMIN,
      recordStatus: RECORD_STATUS.ACTIVE,
      isAuthenticated: false,
      rightsOverrides: {},
    });

    expectLinksState(
      getNavContainers(),
      [],
      ALL_8_LINKS.map(([label]) => label)
    );
  });

  it('Sidebar.jsx contains zero console.log statements and imports contract constants', () => {
    const sidebarPath = path.resolve(
      process.cwd(),
      'src/components/Sidebar.jsx'
    );
    const source = fs.readFileSync(sidebarPath, 'utf8');

    expect(source).not.toMatch(/\bconsole\.log\b/);
    expect(source).toMatch(/from\s+['"]\.\.\/constants\/cmsContract['"]/);
    expect(source).toContain('ROUTES.');
    expect(source).toContain('RIGHTS.');
    expect(source).toContain('USER_TYPES.');
  });
});
