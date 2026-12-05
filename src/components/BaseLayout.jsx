import { NavLink, Outlet } from 'react-router-dom';
import { ROUTES } from '../constants/cmsContract';

const NAV_ITEMS = [
  { to: ROUTES.CUSTOMERS, label: 'Customers' },
  { to: ROUTES.SALES, label: 'Sales' },
  { to: ROUTES.PRODUCTS, label: 'Products' },
  { to: ROUTES.DELETED_CUSTOMERS, label: 'Deleted Customers' },
  { to: ROUTES.ADMIN, label: 'Admin' },
  { to: ROUTES.REPORTS_CUSTOMER_SALES, label: 'Customer Sales Report' },
  { to: ROUTES.REPORTS_TOP_CUSTOMERS, label: 'Top Customers Report' },
  { to: ROUTES.REPORTS_PRODUCT_REVENUE, label: 'Product Revenue' },
];

export default function BaseLayout() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="border-b border-slate-200 bg-white px-6 py-4">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          HOPE, Inc. CMS
        </h1>
      </header>

      <div className="flex flex-1 flex-col md:flex-row">
        <aside className="w-full md:w-64 border-b md:border-b-0 md:border-r border-slate-200 bg-white p-4">
          <nav aria-label="Primary navigation" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === ROUTES.CUSTOMERS}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </aside>

        <main className="flex-1 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
