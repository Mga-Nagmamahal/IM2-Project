import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import LoadingSpinner from '../components/LoadingSpinner';
import PriceHistoryModal, {
  usePricePermissions,
} from '../components/PriceHistoryModal';
import { getProducts } from '../services/productService';
import { useCanViewAuditStamp } from '../utils/auditStampVisibility';
import { formatCurrency } from '../utils/reportExport';

/**
 * Product Catalogue page displaying product codes, descriptions, units,
 * latest effective unit prices, audit stamps, search filtering, and a
 * PriceHistoryModal drilldown supporting pricehist add/edit mutations
 * for SUPERADMIN or users with explicit Products write rights.
 */
export default function ProductCataloguePage() {
  const { canAddPrices, canEditPrices } = usePricePermissions();
  const canManagePrices = canAddPrices || canEditPrices;
  const canViewAuditStamp = useCanViewAuditStamp();

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [selectedProdcode, setSelectedProdcode] = useState(null);

  const requestIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const requestId = ++requestIdRef.current;

    setLoading(true);
    setError('');

    Promise.resolve(getProducts())
      .then((result) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        if (result?.error) {
          setProducts([]);
          setError(result.error.message || 'Unable to load products.');
          setLoading(false);
          return;
        }

        const rows = Array.isArray(result?.data) ? result.data : [];
        setProducts(rows);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled || requestId !== requestIdRef.current) {
          return;
        }
        setProducts([]);
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load products.'
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const trimmedSearch = searchInput.trim().toLowerCase();

  const filteredProducts = useMemo(() => {
    if (!trimmedSearch) {
      return products;
    }
    return products.filter((product) => {
      const code = String(product?.prodcode || '').toLowerCase();
      const description = String(product?.description || '').toLowerCase();
      return (
        code.includes(trimmedSearch) || description.includes(trimmedSearch)
      );
    });
  }, [products, trimmedSearch]);

  const selectedProduct = useMemo(() => {
    if (!selectedProdcode) {
      return null;
    }
    return (
      products.find((item) => item.prodcode === selectedProdcode) ?? {
        prodcode: selectedProdcode,
      }
    );
  }, [products, selectedProdcode]);

  const handleClearSearch = useCallback(() => {
    setSearchInput('');
  }, []);

  const handleRetry = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  const handlePriceUpdated = useCallback(() => {
    setReloadToken((prev) => prev + 1);
  }, []);

  const handleCloseModal = useCallback(() => {
    setSelectedProdcode(null);
  }, []);

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">
            Product Catalogue
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {canManagePrices
              ? 'Browse HOPE, Inc. products, inspect latest unit prices, and manage historical pricing entries.'
              : 'Browse HOPE, Inc. products, inspect latest unit prices, and view historical pricing entries.'}
          </p>
        </div>

        <span
          className={`inline-flex w-fit items-center rounded-full border px-3 py-1 text-xs font-semibold ${
            canManagePrices
              ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
              : 'border-slate-200 bg-slate-100 text-slate-600'
          }`}
        >
          {canManagePrices ? 'Price Management' : 'View-Only'}
        </span>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <form
          onSubmit={(event) => event.preventDefault()}
          className="flex flex-col gap-2 sm:flex-row sm:items-center"
        >
          <div className="flex-1">
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              aria-label="Search products"
              placeholder="Search by product code or description..."
              className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 shadow-xs transition focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            />
          </div>

          {searchInput && (
            <button
              type="button"
              onClick={handleClearSearch}
              className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Clear
            </button>
          )}
        </form>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex items-center rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="flex min-h-[14rem] items-center justify-center p-8">
            <LoadingSpinner label="Loading products..." />
          </div>
        ) : !error && filteredProducts.length === 0 ? (
          <div className="flex min-h-[14rem] flex-col items-center justify-center p-8 text-center">
            <p className="text-base font-semibold text-slate-900">
              No products found
            </p>
            <p className="mt-1 max-w-md text-sm text-slate-600">
              {trimmedSearch
                ? 'No products match your current search criteria.'
                : 'There are currently no products available to display.'}
            </p>
            {trimmedSearch && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="mt-4 inline-flex items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Clear search
              </button>
            )}
          </div>
        ) : filteredProducts.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">
                      Product Code
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Description
                    </th>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">
                      Unit
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-3 text-right whitespace-nowrap"
                    >
                      Current Unit Price
                    </th>
                    <th scope="col" className="px-4 py-3 whitespace-nowrap">
                      Effective Date
                    </th>
                    {canViewAuditStamp && (
                      <th scope="col" className="px-4 py-3 whitespace-nowrap">
                        Audit Stamp
                      </th>
                    )}
                    <th
                      scope="col"
                      className="px-4 py-3 text-right whitespace-nowrap"
                    >
                      Price History
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {filteredProducts.map((product) => {
                    const currentPrice =
                      product.unitprice ?? product.current_unit_price ?? null;
                    const effDate =
                      product.effdate ?? product.current_eff_date ?? null;

                    return (
                      <tr
                        key={product.prodcode}
                        onClick={() => setSelectedProdcode(product.prodcode)}
                        className="cursor-pointer transition hover:bg-slate-50/80"
                      >
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                          {product.prodcode}
                        </td>
                        <td className="px-4 py-3 text-slate-800">
                          {product.description || '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          {product.unit || '—'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {formatCurrency(currentPrice)}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {effDate || '—'}
                        </td>
                        {canViewAuditStamp && (
                          <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                            {product.stamp || '—'}
                          </td>
                        )}
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelectedProdcode(product.prodcode);
                            }}
                            aria-label={`Price History for ${product.prodcode}`}
                            className="inline-flex items-center rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
                          >
                            Price History
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
              <p>
                Showing{' '}
                <span className="font-medium text-slate-900">
                  {filteredProducts.length}
                </span>{' '}
                of{' '}
                <span className="font-medium text-slate-900">
                  {products.length}
                </span>{' '}
                products
              </p>
            </div>
          </>
        ) : null}
      </div>

      <PriceHistoryModal
        isOpen={Boolean(selectedProdcode)}
        prodcode={selectedProdcode}
        product={selectedProduct}
        onClose={handleCloseModal}
        onPriceUpdated={handlePriceUpdated}
      />
    </section>
  );
}
