import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { getProductsMock, getPriceHistoryMock } = vi.hoisted(() => ({
  getProductsMock: vi.fn(),
  getPriceHistoryMock: vi.fn(),
}));

vi.mock('../services/productService', () => ({
  getProducts: getProductsMock,
  getPriceHistory: getPriceHistoryMock,
}));

import PriceHistoryModal from '../components/PriceHistoryModal.jsx';
import ProductCataloguePage from '../pages/ProductCataloguePage.jsx';

const SAMPLE_PRODUCTS = [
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
    prodCode: 'MD0001',
    description: 'Modem Adapter',
    unit: 'ea',
    unitPrice: 131.65,
    current_unit_price: 131.65,
    effDate: '2010-08-01',
    current_eff_date: '2010-08-01',
  },
  {
    prodCode: 'CB0010',
    description: 'Cat6 Network Cable',
    unit: 'mtr',
    unitPrice: null,
    current_unit_price: null,
    effDate: null,
    current_eff_date: null,
  },
];

const UNSORTED_PRICE_HISTORY = [
  { effDate: '2008-03-01', prodCode: 'PC0001', unitPrice: 399.0 },
  { effDate: '2010-07-12', prodCode: 'PC0001', unitPrice: 454.54 },
  { effDate: '2009-05-15', prodCode: 'PC0001', unitPrice: 420.25 },
];

const MUTATION_BUTTON_NAME_PATTERN =
  /\b(add|edit|delete|create|remove|update|restore|save)\b/i;

function assertNoMutationButtons(container) {
  const buttons = within(container).queryAllByRole('button');
  for (const button of buttons) {
    const label = `${button.textContent || ''} ${button.getAttribute('aria-label') || ''}`;
    expect(label).not.toMatch(MUTATION_BUTTON_NAME_PATTERN);
  }
}

describe('PR #32 ProductCataloguePage & PriceHistoryModal View-Only UI', () => {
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
  });

  describe('Static source guardrails', () => {
    it('contains zero console.log, zero DB writes, and zero add/edit/delete button markup', () => {
      const viewOnlyFiles = [
        path.resolve(process.cwd(), 'src/pages/ProductCataloguePage.jsx'),
        path.resolve(process.cwd(), 'src/components/PriceHistoryModal.jsx'),
      ];

      for (const filePath of viewOnlyFiles) {
        const source = fs.readFileSync(filePath, 'utf8');
        expect(source).not.toMatch(/\bconsole\.log\b/);
        expect(source).not.toMatch(/\.insert\s*\(/);
        expect(source).not.toMatch(/\.update\s*\(/);
        expect(source).not.toMatch(/\.upsert\s*\(/);
        expect(source).not.toMatch(/\.delete\s*\(/);
        expect(source).not.toMatch(
          /<button[\s\S]*?\b(add|edit|delete|create|remove|update|restore|save)\b[\s\S]*?<\/button>/i
        );
      }
    });
  });

  describe('ProductCataloguePage', () => {
    it('renders loading state with zero buttons, then lists products with current price and effective date', async () => {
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
      assertNoMutationButtons(container);
    });

    it('filters products by prodCode or description and supports Clear and empty state', async () => {
      const user = userEvent.setup();
      const { container } = render(<ProductCataloguePage />);

      expect(await screen.findByText('Desktop Computer')).toBeInTheDocument();

      const searchInput = screen.getByLabelText('Search products');

      // Filter by prodCode (case-insensitive)
      await user.type(searchInput, 'md0001');
      expect(screen.getByText('Modem Adapter')).toBeInTheDocument();
      expect(screen.queryByText('Desktop Computer')).not.toBeInTheDocument();
      expect(screen.queryByText('Cat6 Network Cable')).not.toBeInTheDocument();

      // Clear restores all rows
      await user.click(screen.getByRole('button', { name: 'Clear' }));
      expect(screen.getByText('Desktop Computer')).toBeInTheDocument();
      expect(screen.getByText('Modem Adapter')).toBeInTheDocument();
      expect(screen.getByText('Cat6 Network Cable')).toBeInTheDocument();

      // Filter by description (case-insensitive)
      await user.type(searchInput, 'network');
      expect(screen.getByText('Cat6 Network Cable')).toBeInTheDocument();
      expect(screen.queryByText('Desktop Computer')).not.toBeInTheDocument();

      // Empty state when no product matches
      await user.clear(searchInput);
      await user.type(searchInput, 'NO_SUCH_ITEM');
      expect(screen.getByText('No products found')).toBeInTheDocument();
      expect(
        screen.getByText('No products match your current search criteria.')
      ).toBeInTheDocument();
      assertNoMutationButtons(container);

      await user.click(screen.getByRole('button', { name: 'Clear search' }));
      expect(screen.getByText('Desktop Computer')).toBeInTheDocument();
    });

    it('opens PriceHistoryModal on Price History button click, sorts entries newest first, and closes via Close or Escape', async () => {
      const user = userEvent.setup();
      const { container } = render(<ProductCataloguePage />);

      await user.click(
        await screen.findByRole('button', { name: 'Price History for PC0001' })
      );

      const dialog = await screen.findByRole('dialog');
      expect(getPriceHistoryMock).toHaveBeenCalledWith('PC0001');
      expect(
        await within(dialog).findByText('PHP 454.54')
      ).toBeInTheDocument();

      const modalRows = within(dialog).getAllByRole('row');
      // Header row + 3 price history rows
      expect(modalRows).toHaveLength(4);
      expect(modalRows[1]).toHaveTextContent('2010-07-12');
      expect(modalRows[1]).toHaveTextContent('PHP 454.54');
      expect(modalRows[2]).toHaveTextContent('2009-05-15');
      expect(modalRows[2]).toHaveTextContent('PHP 420.25');
      expect(modalRows[3]).toHaveTextContent('2008-03-01');
      expect(modalRows[3]).toHaveTextContent('PHP 399.00');

      const modalButtons = within(dialog).getAllByRole('button');
      expect(modalButtons).toHaveLength(1);
      expect(modalButtons[0]).toHaveTextContent('Close');
      assertNoMutationButtons(dialog);

      await user.click(modalButtons[0]);
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });

      // Clicking row also opens modal; Escape closes it
      await user.click(screen.getByText('Modem Adapter'));
      const secondDialog = await screen.findByRole('dialog');
      expect(getPriceHistoryMock).toHaveBeenCalledWith('MD0001');
      expect(within(secondDialog).getAllByRole('button')).toHaveLength(1);

      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      assertNoMutationButtons(container);
    });

    it('displays error alert with Retry recovery when getProducts fails', async () => {
      const user = userEvent.setup();
      getProductsMock.mockResolvedValueOnce({
        data: null,
        count: 0,
        error: new Error('Unable to load product catalogue'),
      });

      const { container } = render(<ProductCataloguePage />);

      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Unable to load product catalogue');
      assertNoMutationButtons(container);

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
          prodCode="PC0001"
          onClose={vi.fn()}
        />
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(getPriceHistoryMock).not.toHaveBeenCalled();
    });

    it('renders loading, error, and empty states with ONLY a Close button', async () => {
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
          prodCode="PC0001"
          product={SAMPLE_PRODUCTS[0]}
          onClose={vi.fn()}
        />
      );

      let dialog = screen.getByRole('dialog');
      expect(within(dialog).getByRole('status')).toHaveTextContent(
        /Loading price history\.\.\./i
      );
      expect(within(dialog).getAllByRole('button')).toHaveLength(1);
      assertNoMutationButtons(dialog);

      resolveHistory({
        data: null,
        count: 0,
        error: new Error('Unable to query priceHist'),
      });

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'Unable to query priceHist'
      );
      expect(within(dialog).getAllByRole('button')).toHaveLength(1);
      assertNoMutationButtons(dialog);

      getPriceHistoryMock.mockResolvedValueOnce({
        data: [],
        count: 0,
        error: null,
      });

      rerender(
        <PriceHistoryModal
          isOpen
          prodCode="CB0010"
          product={SAMPLE_PRODUCTS[2]}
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
      assertNoMutationButtons(dialog);
    });
  });
});
