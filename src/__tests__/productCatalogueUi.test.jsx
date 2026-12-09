import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const {
  getProductsMock,
  getPriceHistoryMock,
  addPriceHistoryMock,
  updatePriceHistoryMock,
} = vi.hoisted(() => ({
  getProductsMock: vi.fn(),
  getPriceHistoryMock: vi.fn(),
  addPriceHistoryMock: vi.fn(),
  updatePriceHistoryMock: vi.fn(),
}));

vi.mock('../services/productService', () => ({
  getProducts: getProductsMock,
  getPriceHistory: getPriceHistoryMock,
  addPriceHistory: addPriceHistoryMock,
  updatePriceHistory: updatePriceHistoryMock,
}));

import { RIGHTS, USER_TYPES } from '../constants/cmsContract';
import { AuthContext } from '../context/AuthContext';
import { UserRightsContext } from '../context/UserRightsContext';
import PriceHistoryModal from '../components/PriceHistoryModal.jsx';
import ProductCataloguePage from '../pages/ProductCataloguePage.jsx';

function renderWithRightsContext(
  ui,
  { userType = USER_TYPES.USER, rights = {} } = {}
) {
  const isSuperAdmin = userType === USER_TYPES.SUPERADMIN;
  const authValue = {
    session: { user: { id: 'test-user-1', email: 'test@hopeinc.com' } },
    user: { id: 'test-user-1', email: 'test@hopeinc.com' },
    profile: {
      userId: 'test-user-1',
      username: 'test_actor',
      email: 'test@hopeinc.com',
      user_type: userType,
      record_status: 'ACTIVE',
    },
    loading: false,
    isAuthenticated: true,
    signOut: vi.fn(),
    refreshProfile: vi.fn(),
  };

  const rightsValue = {
    rights,
    loading: false,
    error: null,
    isSuperAdmin,
    hasRight: (code) => (isSuperAdmin ? true : Number(rights?.[code]) === 1 || rights?.[code] === true),
    refreshRights: vi.fn(),
  };

  return render(
    <AuthContext.Provider value={authValue}>
      <UserRightsContext.Provider value={rightsValue}>
        {ui}
      </UserRightsContext.Provider>
    </AuthContext.Provider>
  );
}

const SAMPLE_PRODUCTS = [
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
    prodcode: 'MD0001',
    description: 'Modem Adapter',
    unit: 'ea',
    stamp: 'ADD system 2026-12-01 09:01 AM',
    unitprice: 131.65,
    current_unit_price: 131.65,
    effdate: '2010-08-01',
    current_eff_date: '2010-08-01',
  },
  {
    prodcode: 'CB0010',
    description: 'Cat6 Network Cable',
    unit: 'mtr',
    stamp: null,
    unitprice: null,
    current_unit_price: null,
    effdate: null,
    current_eff_date: null,
  },
];

const UNSORTED_PRICE_HISTORY = [
  {
    effdate: '2008-03-01',
    prodcode: 'PC0001',
    unitprice: 399.0,
    stamp: 'ADD system 2026-12-01 09:00 AM',
  },
  {
    effdate: '2010-07-12',
    prodcode: 'PC0001',
    unitprice: 454.54,
    stamp: 'ADD system 2026-12-01 09:02 AM',
  },
  {
    effdate: '2009-05-15',
    prodcode: 'PC0001',
    unitprice: 420.25,
    stamp: 'ADD system 2026-12-01 09:01 AM',
  },
];

const CATALOGUE_MUTATION_PATTERN =
  /\b(add|edit|delete|create|remove|update|restore|save)\b/i;

function assertNoCatalogueMutationButtons(container) {
  const buttons = within(container).queryAllByRole('button');
  for (const button of buttons) {
    const label = `${button.textContent || ''} ${button.getAttribute('aria-label') || ''}`;
    expect(label).not.toMatch(CATALOGUE_MUTATION_PATTERN);
  }
}

describe('PR #32 & Price Editing ProductCataloguePage & PriceHistoryModal UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getProductsMock.mockResolvedValue({
      data: SAMPLE_PRODUCTS,
      count: SAMPLE_PRODUCTS.length,
      error: null,
    });
    getPriceHistoryMock.mockResolvedValue({
      data: UNSORTED_PRICE_HISTORY,
      count: UNSORTED_PRICE_HISTORY.length,
      error: null,
    });
    addPriceHistoryMock.mockResolvedValue({
      data: {
        effdate: '2026-12-10',
        prodcode: 'PC0001',
        unitprice: 515.0,
        stamp: 'ADD staff 2026-12-10 05:00 PM',
      },
      count: 1,
      error: null,
    });
    updatePriceHistoryMock.mockResolvedValue({
      data: {
        effdate: '2010-07-12',
        prodcode: 'PC0001',
        unitprice: 499.99,
        stamp: 'EDIT staff 2026-12-10 05:05 PM',
      },
      count: 1,
      error: null,
    });
  });

  describe('Static source guardrails', () => {
    it('contains zero console.log and zero hard-delete calls', () => {
      const files = [
        path.resolve(process.cwd(), 'src/pages/ProductCataloguePage.jsx'),
        path.resolve(process.cwd(), 'src/components/PriceHistoryModal.jsx'),
      ];

      for (const filePath of files) {
        const source = fs.readFileSync(filePath, 'utf8');
        expect(source).not.toMatch(/\bconsole\.log\b/);
        expect(source).not.toMatch(/\.delete\s*\(/);
      }
    });
  });

  describe('ProductCataloguePage', () => {
    it('renders loading state with zero buttons, then lists products with current price, effective date, and stamp', async () => {
      let resolveProducts;
      getProductsMock.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveProducts = resolve;
          })
      );

      const { container } = render(<ProductCataloguePage />);

      expect(
        screen.getByRole('heading', { name: /^Product Catalogue$/i })
      ).toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent(
        /Loading products\.\.\./i
      );
      expect(within(container).queryAllByRole('button')).toHaveLength(0);

      resolveProducts({
        data: SAMPLE_PRODUCTS,
        count: SAMPLE_PRODUCTS.length,
        error: null,
      });

      expect(
        await screen.findByRole('button', {
          name: 'Price History for PC0001',
        })
      ).toBeInTheDocument();
      expect(getProductsMock).toHaveBeenCalledTimes(1);

      expect(screen.getByText('PC0001')).toBeInTheDocument();
      expect(screen.getByText('Desktop Computer')).toBeInTheDocument();
      expect(screen.getByText('pc')).toBeInTheDocument();
      expect(screen.getByText('PHP 454.54')).toBeInTheDocument();
      expect(screen.getByText('2010-07-12')).toBeInTheDocument();
      expect(
        screen.getByText('ADD system 2026-12-01 09:00 AM')
      ).toBeInTheDocument();

      expect(screen.getByText('MD0001')).toBeInTheDocument();
      expect(screen.getByText('Modem Adapter')).toBeInTheDocument();
      expect(screen.getByText('ea')).toBeInTheDocument();
      expect(screen.getByText('PHP 131.65')).toBeInTheDocument();
      expect(screen.getByText('2010-08-01')).toBeInTheDocument();

      expect(screen.getByText('CB0010')).toBeInTheDocument();
      expect(screen.getByText('Cat6 Network Cable')).toBeInTheDocument();
      expect(screen.getByText('mtr')).toBeInTheDocument();
      expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2);

      const historyButtons = screen.getAllByRole('button', {
        name: /^Price History for /i,
      });
      expect(historyButtons).toHaveLength(3);
      assertNoCatalogueMutationButtons(container);
    });

    it('filters products by prodcode or description and supports Clear and empty state', async () => {
      const user = userEvent.setup();
      render(<ProductCataloguePage />);

      expect(await screen.findByText('Desktop Computer')).toBeInTheDocument();

      const searchInput = screen.getByLabelText('Search products');

      await user.type(searchInput, 'md0001');
      expect(screen.getByText('Modem Adapter')).toBeInTheDocument();
      expect(screen.queryByText('Desktop Computer')).not.toBeInTheDocument();
      expect(screen.queryByText('Cat6 Network Cable')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Clear' }));
      expect(screen.getByText('Desktop Computer')).toBeInTheDocument();
      expect(screen.getByText('Modem Adapter')).toBeInTheDocument();
      expect(screen.getByText('Cat6 Network Cable')).toBeInTheDocument();

      await user.type(searchInput, 'network');
      expect(screen.getByText('Cat6 Network Cable')).toBeInTheDocument();
      expect(screen.queryByText('Desktop Computer')).not.toBeInTheDocument();

      await user.clear(searchInput);
      await user.type(searchInput, 'NO_SUCH_ITEM');
      expect(screen.getByText('No products found')).toBeInTheDocument();
      expect(
        screen.getByText('No products match your current search criteria.')
      ).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Clear search' }));
      expect(screen.getByText('Desktop Computer')).toBeInTheDocument();
    });

    it('opens PriceHistoryModal, adds a new price entry, and refreshes the active price in ProductCataloguePage for SUPERADMIN', async () => {
      const user = userEvent.setup();
      renderWithRightsContext(<ProductCataloguePage />, {
        userType: USER_TYPES.SUPERADMIN,
        rights: { [RIGHTS.PROD_VIEW]: 1, [RIGHTS.PRICE_VIEW]: 1 },
      });

      expect(screen.getByText('Price Management')).toBeInTheDocument();

      await user.click(
        await screen.findByRole('button', { name: 'Price History for PC0001' })
      );

      const dialog = await screen.findByRole('dialog');
      expect(getPriceHistoryMock).toHaveBeenCalledWith('PC0001');
      expect(
        await within(dialog).findByText('PHP 454.54')
      ).toBeInTheDocument();

      const modalRows = within(dialog).getAllByRole('row');
      expect(modalRows).toHaveLength(4);
      expect(modalRows[1]).toHaveTextContent('2010-07-12');
      expect(modalRows[1]).toHaveTextContent('PHP 454.54');

      getProductsMock.mockResolvedValueOnce({
        data: [
          {
            ...SAMPLE_PRODUCTS[0],
            unitprice: 515.0,
            current_unit_price: 515.0,
            effdate: '2026-12-10',
            current_eff_date: '2026-12-10',
            stamp: 'ADD staff 2026-12-10 05:00 PM',
          },
          ...SAMPLE_PRODUCTS.slice(1),
        ],
        count: SAMPLE_PRODUCTS.length,
        error: null,
      });

      await user.type(within(dialog).getByLabelText('Effective Date'), '2026-12-10');
      await user.type(within(dialog).getByLabelText('Unit Price'), '515.00');
      await user.click(within(dialog).getByRole('button', { name: 'Add Price' }));

      await waitFor(() => {
        expect(addPriceHistoryMock).toHaveBeenCalledWith({
          prodcode: 'PC0001',
          effdate: '2026-12-10',
          unitprice: 515,
        });
      });

      expect(await within(dialog).findByRole('status')).toHaveTextContent(
        /Added price PHP 515\.00 effective 2026-12-10/i
      );
      expect(getProductsMock).toHaveBeenCalledTimes(2);
      expect(await screen.findAllByText('PHP 515.00')).not.toHaveLength(0);

      await user.click(within(dialog).getByRole('button', { name: 'Close' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
    });

    it('supports inline editing of unitprice in PriceHistoryModal and refreshes active price on ProductCataloguePage for SUPERADMIN', async () => {
      const user = userEvent.setup();
      renderWithRightsContext(<ProductCataloguePage />, {
        userType: USER_TYPES.SUPERADMIN,
        rights: { [RIGHTS.PROD_VIEW]: 1, [RIGHTS.PRICE_VIEW]: 1 },
      });

      await user.click(
        await screen.findByRole('button', { name: 'Price History for PC0001' })
      );

      const dialog = await screen.findByRole('dialog');
      await within(dialog).findByText('PHP 454.54');

      getProductsMock.mockResolvedValueOnce({
        data: [
          {
            ...SAMPLE_PRODUCTS[0],
            unitprice: 499.99,
            current_unit_price: 499.99,
            effdate: '2010-07-12',
            current_eff_date: '2010-07-12',
            stamp: 'EDIT staff 2026-12-10 05:05 PM',
          },
          ...SAMPLE_PRODUCTS.slice(1),
        ],
        count: SAMPLE_PRODUCTS.length,
        error: null,
      });

      await user.click(
        within(dialog).getByRole('button', { name: 'Edit price for 2010-07-12' })
      );
      const editInput = within(dialog).getByLabelText(
        'Edit unit price for 2010-07-12'
      );
      await user.clear(editInput);
      await user.type(editInput, '499.99');
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));

      await waitFor(() => {
        expect(updatePriceHistoryMock).toHaveBeenCalledWith({
          prodcode: 'PC0001',
          effdate: '2010-07-12',
          unitprice: 499.99,
        });
      });

      expect(await within(dialog).findByRole('status')).toHaveTextContent(
        /Updated price for 2010-07-12 to PHP 499\.99/i
      );
      expect(getProductsMock).toHaveBeenCalledTimes(2);
      expect(await screen.findAllByText('PHP 499.99')).not.toHaveLength(0);
    });

    it('renders PriceHistoryModal in strict Read-Only mode for normal USER with PROD_VIEW and PRICE_VIEW (and when unauthenticated)', async () => {
      const user = userEvent.setup();

      const unauthView = render(<ProductCataloguePage />);
      expect(screen.getByText('View-Only')).toBeInTheDocument();
      await user.click(
        await screen.findByRole('button', { name: 'Price History for PC0001' })
      );
      let dialog = await screen.findByRole('dialog');
      expect(await within(dialog).findByText('PHP 454.54')).toBeInTheDocument();
      expect(within(dialog).getByText('Read-Only')).toBeInTheDocument();
      expect(within(dialog).queryByLabelText('Effective Date')).not.toBeInTheDocument();
      expect(within(dialog).queryByLabelText('Unit Price')).not.toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: /Add Price/i })).not.toBeInTheDocument();
      expect(within(dialog).queryByRole('columnheader', { name: 'Actions' })).not.toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: /Edit/i })).not.toBeInTheDocument();
      unauthView.unmount();

      renderWithRightsContext(<ProductCataloguePage />, {
        userType: USER_TYPES.USER,
        rights: { [RIGHTS.PROD_VIEW]: 1, [RIGHTS.PRICE_VIEW]: 1 },
      });

      expect(screen.getByText('View-Only')).toBeInTheDocument();
      await user.click(
        await screen.findByRole('button', { name: 'Price History for PC0001' })
      );

      dialog = await screen.findByRole('dialog');
      expect(await within(dialog).findByText('PHP 454.54')).toBeInTheDocument();
      expect(within(dialog).getByText('Read-Only')).toBeInTheDocument();
      expect(within(dialog).queryByLabelText('Effective Date')).not.toBeInTheDocument();
      expect(within(dialog).queryByLabelText('Unit Price')).not.toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: /Add Price/i })).not.toBeInTheDocument();
      expect(within(dialog).queryByRole('columnheader', { name: 'Actions' })).not.toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: /Edit/i })).not.toBeInTheDocument();
      expect(within(dialog).getAllByRole('button')).toHaveLength(1);
      expect(within(dialog).getByRole('button', { name: 'Close' })).toBeInTheDocument();
    });

    it('supports granular explicit can_add vs can_edit rights on Products for non-SuperAdmin users', async () => {
      const addOnlyView = renderWithRightsContext(
        <PriceHistoryModal
          isOpen
          prodcode="PC0001"
          product={SAMPLE_PRODUCTS[0]}
          onClose={vi.fn()}
        />,
        {
          userType: USER_TYPES.USER,
          rights: {
            [RIGHTS.PROD_VIEW]: 1,
            [RIGHTS.PRICE_VIEW]: 1,
            PROD_ADD: 1,
          },
        }
      );

      let dialog = await screen.findByRole('dialog');
      expect(await within(dialog).findByText('PHP 454.54')).toBeInTheDocument();
      expect(within(dialog).getByText('Price Management')).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: 'Add Price' })).toBeInTheDocument();
      expect(within(dialog).queryByRole('columnheader', { name: 'Actions' })).not.toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: /Edit/i })).not.toBeInTheDocument();
      addOnlyView.unmount();

      renderWithRightsContext(
        <PriceHistoryModal
          isOpen
          prodcode="PC0001"
          product={SAMPLE_PRODUCTS[0]}
          onClose={vi.fn()}
        />,
        {
          userType: USER_TYPES.ADMIN,
          rights: {
            [RIGHTS.PROD_VIEW]: 1,
            [RIGHTS.PRICE_VIEW]: 1,
            PROD_EDIT: 1,
          },
        }
      );

      dialog = await screen.findByRole('dialog');
      expect(await within(dialog).findByText('PHP 454.54')).toBeInTheDocument();
      expect(within(dialog).getByText('Price Management')).toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: 'Add Price' })).not.toBeInTheDocument();
      expect(within(dialog).getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();
      expect(within(dialog).getAllByRole('button', { name: /Edit price for/i }).length).toBeGreaterThan(0);
    });

    it('displays error alert with Retry recovery when getProducts fails', async () => {
      const user = userEvent.setup();
      getProductsMock.mockResolvedValueOnce({
        data: null,
        count: 0,
        error: new Error('Unable to load product catalogue'),
      });

      render(<ProductCataloguePage />);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Unable to load product catalogue');

      getProductsMock.mockResolvedValueOnce({
        data: SAMPLE_PRODUCTS,
        count: SAMPLE_PRODUCTS.length,
        error: null,
      });
      await user.click(within(alert).getByRole('button', { name: 'Retry' }));
      expect(await screen.findByText('Desktop Computer')).toBeInTheDocument();
    });
  });

  describe('PriceHistoryModal standalone states', () => {
    it('does not render or call getPriceHistory when isOpen is false', () => {
      render(
        <PriceHistoryModal
          isOpen={false}
          prodcode="PC0001"
          onClose={vi.fn()}
        />
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(getPriceHistoryMock).not.toHaveBeenCalled();
    });

    it('renders read-only loading, error, and empty states with ONLY a Close button when canEdit is false', async () => {
      let resolveHistory;
      getPriceHistoryMock.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveHistory = resolve;
          })
      );

      const { rerender } = render(
        <PriceHistoryModal
          isOpen
          prodcode="PC0001"
          product={SAMPLE_PRODUCTS[0]}
          canEdit={false}
          onClose={vi.fn()}
        />
      );

      let dialog = screen.getByRole('dialog');
      expect(within(dialog).getByRole('status')).toHaveTextContent(
        /Loading price history\.\.\./i
      );
      expect(within(dialog).getAllByRole('button')).toHaveLength(1);
      assertNoCatalogueMutationButtons(dialog);

      resolveHistory({
        data: null,
        count: 0,
        error: new Error('Unable to query pricehist'),
      });

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'Unable to query pricehist'
      );
      expect(within(dialog).getAllByRole('button')).toHaveLength(1);
      assertNoCatalogueMutationButtons(dialog);

      getPriceHistoryMock.mockResolvedValueOnce({
        data: [],
        count: 0,
        error: null,
      });

      rerender(
        <PriceHistoryModal
          isOpen
          prodcode="CB0010"
          product={SAMPLE_PRODUCTS[2]}
          canEdit={false}
          onClose={vi.fn()}
        />
      );

      dialog = screen.getByRole('dialog');
      expect(
        await within(dialog).findByText(
          'No price history recorded for this product.'
        )
      ).toBeInTheDocument();
      expect(within(dialog).getAllByRole('button')).toHaveLength(1);
      expect(
        within(dialog).getByRole('button', { name: 'Close' })
      ).toBeInTheDocument();
      assertNoCatalogueMutationButtons(dialog);
    });

    it('validates add form inputs client-side and surfaces mutation errors without closing', async () => {
      const user = userEvent.setup();
      addPriceHistoryMock.mockResolvedValueOnce({
        data: null,
        count: 0,
        error: new Error('A price entry for PC0001 on 2010-07-12 already exists.'),
      });

      render(
        <PriceHistoryModal
          isOpen
          prodcode="PC0001"
          product={SAMPLE_PRODUCTS[0]}
          canEdit
          onClose={vi.fn()}
        />
      );

      const dialog = await screen.findByRole('dialog');
      await within(dialog).findByText('PHP 454.54');

      await user.click(within(dialog).getByRole('button', { name: 'Add Price' }));
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        /Effective date is required/i
      );
      expect(addPriceHistoryMock).not.toHaveBeenCalled();

      await user.type(within(dialog).getByLabelText('Effective Date'), '2010-07-12');
      await user.type(within(dialog).getByLabelText('Unit Price'), '0');
      await user.click(within(dialog).getByRole('button', { name: 'Add Price' }));
      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        /greater than 0/i
      );
      expect(addPriceHistoryMock).not.toHaveBeenCalled();

      await user.clear(within(dialog).getByLabelText('Unit Price'));
      await user.type(within(dialog).getByLabelText('Unit Price'), '500');
      await user.click(within(dialog).getByRole('button', { name: 'Add Price' }));

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        /already exists/i
      );
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
  });
});
