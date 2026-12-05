import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App.jsx';
import ProtectedRoute from '../components/ProtectedRoute.jsx';
import { ROUTES } from '../constants/cmsContract.js';

function renderAt(initialEntry, props = {}) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <App {...props} />
    </MemoryRouter>
  );
}

describe('PR #03 Routing Skeleton and Base Layout Shell', () => {
  it.each([
    [ROUTES.LOGIN, /Login/i],
    [ROUTES.REGISTER, /Register/i],
    [ROUTES.AUTH_CALLBACK, /Auth Callback/i],
  ])('renders public route %s without the protected BaseLayout nav', (path, headingPattern) => {
    renderAt(path);
    expect(screen.getByRole('heading', { name: headingPattern })).toBeInTheDocument();
    expect(
      screen.queryByRole('navigation', { name: /Primary navigation/i })
    ).not.toBeInTheDocument();
  });

  it.each([
    [ROUTES.CUSTOMERS, /^Customers$/i],
    [ROUTES.SALES, /^Sales$/i],
    [ROUTES.PRODUCTS, /^Product Catalogue$/i],
    [ROUTES.DELETED_CUSTOMERS, /^Deleted Customers$/i],
    [ROUTES.ADMIN, /^Admin$/i],
    [ROUTES.REPORTS_CUSTOMER_SALES, /^Customer Sales Report$/i],
    [ROUTES.REPORTS_TOP_CUSTOMERS, /^Top Customers Report$/i],
    [ROUTES.REPORTS_PRODUCT_REVENUE, /^Product Revenue Report$/i],
  ])('renders protected route %s inside BaseLayout', (path, headingPattern) => {
    renderAt(path);
    expect(
      screen.getByRole('heading', { name: /HOPE, Inc\. CMS/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('navigation', { name: /Primary navigation/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: headingPattern })).toBeInTheDocument();
  });

  it('renders CustomerDetailPage with the custno route param', () => {
    renderAt('/customers/C0001');
    expect(
      screen.getByRole('heading', { name: /^Customer Detail$/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/C0001/)).toBeInTheDocument();
  });

  it.each(['/', '/does-not-exist'])(
    'redirects %s to CustomerListPage',
    (path) => {
      renderAt(path);
      expect(
        screen.getByRole('heading', { name: /^Customers$/i })
      ).toBeInTheDocument();
    }
  );

  it.each([ROUTES.CUSTOMERS, ROUTES.ADMIN, ROUTES.SALES])(
    'redirects unauthenticated access on %s to LoginPage',
    (path) => {
      renderAt(path, { isAuthenticated: false });
      expect(screen.getByRole('heading', { name: /Login/i })).toBeInTheDocument();
      expect(
        screen.queryByRole('navigation', { name: /Primary navigation/i })
      ).not.toBeInTheDocument();
    }
  );

  it.each([ROUTES.LOGIN, ROUTES.REGISTER, ROUTES.AUTH_CALLBACK])(
    'keeps public route %s accessible when unauthenticated',
    (path) => {
      renderAt(path, { isAuthenticated: false });
      expect(
        screen.queryByRole('navigation', { name: /Primary navigation/i })
      ).not.toBeInTheDocument();
    }
  );

  it('renders children directly when ProtectedRoute receives children and isAuthenticated=true', () => {
    render(
      <MemoryRouter>
        <ProtectedRoute isAuthenticated={true}>
          <div>Protected Child</div>
        </ProtectedRoute>
      </MemoryRouter>
    );
    expect(screen.getByText('Protected Child')).toBeInTheDocument();
  });

  it.each([
    ROUTES.SALES,
    ROUTES.PRODUCTS,
    ROUTES.REPORTS_CUSTOMER_SALES,
    ROUTES.REPORTS_TOP_CUSTOMERS,
    ROUTES.REPORTS_PRODUCT_REVENUE,
  ])('renders zero button elements on view-only route %s', (path) => {
    renderAt(path);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});
