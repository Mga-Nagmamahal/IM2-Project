import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { RECORD_STATUS, ROUTES } from '../constants/cmsContract';
import { useAuth } from '../context/AuthContext';

function useSafeAuth() {
  try {
    return useAuth();
  } catch (err) {
    if (err instanceof Error && /AuthProvider/i.test(err.message)) {
      return {
        isAuthenticated: false,
        isActive: false,
        loading: false,
        profile: null,
      };
    }
    throw err;
  }
}

const MODULE_PREVIEWS = [
  {
    id: 'customers',
    label: 'Customers',
    badge: 'Cust_Mod',
    title: 'Customer Directory & Account Lifecycle',
    summary:
      'Maintain verified client profiles, payment terms (COD, 30D, 45D), audit stamps, and administrator-gated soft-delete recovery.',
    metrics: [
      { label: 'Active Accounts', value: '82' },
      { label: 'Payment Terms', value: 'COD · 30D · 45D' },
      { label: 'Audit Trail', value: 'Stamped' },
    ],
    columns: ['Customer No.', 'Account Name', 'Pay Term', 'Status'],
    rows: [
      ['C0001', 'Apex Builders Corp.', '30D', 'ACTIVE'],
      ['C0014', 'Metro Supply House', 'COD', 'ACTIVE'],
      ['C0029', 'Summit Retail Group', '45D', 'ACTIVE'],
    ],
  },
  {
    id: 'products',
    label: 'Products',
    badge: 'Prod_Mod',
    title: 'Product Catalogue & Effective Price History',
    summary:
      'Inspect standardized SKUs, measurement units (pc, ea, mtr, pkg, ltr), and chronological price history without accidental edits.',
    metrics: [
      { label: 'Catalogued SKUs', value: '52' },
      { label: 'Price Records', value: '79' },
      { label: 'Access Mode', value: 'View-Only' },
    ],
    columns: ['Product Code', 'Description', 'Unit', 'Current Price'],
    rows: [
      ['P00001', 'Industrial Steel Pipe', 'mtr', 'PHP 1,240.00'],
      ['P00012', 'Heavy Duty Adhesive', 'ltr', 'PHP 485.00'],
      ['P00027', 'Modular Fastener Kit', 'pkg', 'PHP 320.00'],
    ],
  },
  {
    id: 'sales',
    label: 'Sales',
    badge: 'Sales_Mod',
    title: 'Sales Transactions & Revenue Analytics',
    summary:
      'Trace every order header and line item with historical unit pricing, top customer rankings, and product revenue breakdowns.',
    metrics: [
      { label: 'Sales Orders', value: '124' },
      { label: 'Line Items', value: '250+' },
      { label: 'Reporting Views', value: '3 Live' },
    ],
    columns: ['Trans No.', 'Sales Date', 'Customer', 'Representative'],
    rows: [
      ['TR000101', '2026-11-18', 'C0001', 'E0012'],
      ['TR000102', '2026-11-19', 'C0014', 'E0004'],
      ['TR000103', '2026-11-20', 'C0029', 'E0009'],
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    badge: 'Adm_Mod',
    title: 'Role-Based Access & User Governance',
    summary:
      'Enforce nine granular module rights across USER, ADMIN, and protected SUPERADMIN tiers with explicit account activation.',
    metrics: [
      { label: 'Module Rights', value: '9 Granular' },
      { label: 'Role Tiers', value: '3 Levels' },
      { label: 'Default Signup', value: 'INACTIVE' },
    ],
    columns: ['Username', 'Role Tier', 'Status', 'Module Access'],
    rows: [
      ['jcesperanza', 'SUPERADMIN', 'ACTIVE', 'Full Protected'],
      ['ops_admin', 'ADMIN', 'ACTIVE', 'Cust + Adm'],
      ['sales_staff', 'USER', 'ACTIVE', 'Read + Assigned'],
    ],
  },
];

const CORE_FEATURES = [
  {
    id: 'customer-lifecycle',
    title: 'Customer Lifecycle Control',
    description:
      'Manage customer master records with validated payment terms, activity timestamps, and reversible soft deletes.',
    icon: (
      <svg
        className="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
  {
    id: 'catalogue-pricing',
    title: 'Catalogue & Price History',
    description:
      'Track product descriptions, standard units, and effective-dated pricing history with immutable view-only safeguards.',
    icon: (
      <svg
        className="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
        <path d="m3.3 7 8.7 5 8.7-5" />
        <path d="M12 22V12" />
      </svg>
    ),
  },
  {
    id: 'sales-reporting',
    title: 'Sales & Revenue Insights',
    description:
      'Connect order headers, line items, and historical pricing into clear customer sales, top-account, and revenue reports.',
    icon: (
      <svg
        className="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 3v18h18" />
        <path d="m19 9-5 5-4-4-3 3" />
      </svg>
    ),
  },
  {
    id: 'rights-governance',
    title: 'Granular Rights & Security',
    description:
      'Protect every route and database query with PostgreSQL RLS, approval-gated onboarding, and module-level permissions.',
    icon: (
      <svg
        className="h-5 w-5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
  },
];

/**
 * Public landing page for Hope, Inc. ERP.
 * Redirects authenticated active users immediately to ROUTES.CUSTOMERS.
 */
export function LandingPage() {
  const { isAuthenticated, isActive, loading, profile } = useSafeAuth();
  const [activeModuleId, setActiveModuleId] = useState(MODULE_PREVIEWS[0].id);

  const resolvedIsActive =
    typeof isActive === 'boolean'
      ? isActive
      : typeof profile?.record_status === 'string'
        ? profile.record_status === RECORD_STATUS.ACTIVE
        : Boolean(isAuthenticated);

  if (!loading && isAuthenticated && resolvedIsActive) {
    return <Navigate to={ROUTES.CUSTOMERS} replace />;
  }

  const activeModule =
    MODULE_PREVIEWS.find((mod) => mod.id === activeModuleId) ??
    MODULE_PREVIEWS[0];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="flex items-center gap-2.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold tracking-wider text-white">
              H
            </span>
            <span className="text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
              Hope, Inc. ERP
            </span>
          </Link>

          <nav
            aria-label="Landing navigation"
            className="flex items-center gap-2.5 sm:gap-3"
          >
            <Link
              to={ROUTES.LOGIN}
              className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs transition hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15"
            >
              Sign In
            </Link>
            <Link
              to={ROUTES.REGISTER}
              className="inline-flex items-center rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2"
            >
              Register
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
            <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Enterprise Operations Suite
                </span>

                <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-5xl">
                  Run your entire business with confidence
                </h1>

                <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
                  Unify customer management, product pricing history, sales
                  reporting, and role-based access control inside one auditable
                  workspace built for Hope, Inc.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3.5">
                  <Link
                    to={ROUTES.LOGIN}
                    className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2"
                  >
                    Sign In
                  </Link>
                  <Link
                    to={ROUTES.REGISTER}
                    className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:ring-offset-2"
                  >
                    Register
                  </Link>
                </div>

                <dl className="mt-10 grid grid-cols-3 gap-4 border-t border-slate-200 pt-6">
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                      Modules
                    </dt>
                    <dd className="mt-1 text-lg font-semibold text-slate-900">
                      4 Core
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                      Rights
                    </dt>
                    <dd className="mt-1 text-lg font-semibold text-slate-900">
                      9 Enforced
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wider text-slate-500">
                      Audit Safety
                    </dt>
                    <dd className="mt-1 text-lg font-semibold text-slate-900">
                      Soft-Delete
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="lg:col-span-6">
                <section
                  aria-label="ERP module preview"
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 text-white shadow-lg"
                >
                  <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/60 px-4 py-3 sm:px-5">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full bg-slate-600"
                        aria-hidden="true"
                      />
                      <span
                        className="h-2.5 w-2.5 rounded-full bg-slate-600"
                        aria-hidden="true"
                      />
                      <span
                        className="h-2.5 w-2.5 rounded-full bg-slate-600"
                        aria-hidden="true"
                      />
                      <span className="ml-2 text-xs font-medium text-slate-300">
                        Hope, Inc. ERP Workspace
                      </span>
                    </div>
                    <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-200">
                      {activeModule.badge}
                    </span>
                  </div>

                  <div
                    role="tablist"
                    aria-label="ERP modules"
                    className="grid grid-cols-2 gap-1.5 border-b border-slate-800 bg-slate-900 p-2 sm:grid-cols-4"
                  >
                    {MODULE_PREVIEWS.map((mod) => {
                      const isSelected = mod.id === activeModule.id;
                      return (
                        <button
                          key={mod.id}
                          type="button"
                          role="tab"
                          id={`preview-tab-${mod.id}`}
                          aria-selected={isSelected}
                          aria-controls={`preview-panel-${mod.id}`}
                          onClick={() => setActiveModuleId(mod.id)}
                          className={`rounded-lg px-3 py-2 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-white/30 ${
                            isSelected
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`}
                        >
                          {mod.label}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    role="tabpanel"
                    id={`preview-panel-${activeModule.id}`}
                    aria-labelledby={`preview-tab-${activeModule.id}`}
                    className="p-5 sm:p-6"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h2 className="text-base font-semibold text-white">
                          {activeModule.title}
                        </h2>
                        <p className="mt-1 text-xs leading-relaxed text-slate-300">
                          {activeModule.summary}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-3 gap-2.5">
                      {activeModule.metrics.map((metric) => (
                        <div
                          key={metric.label}
                          className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5"
                        >
                          <p className="text-[11px] font-medium text-slate-400">
                            {metric.label}
                          </p>
                          <p className="mt-0.5 text-sm font-semibold text-white">
                            {metric.value}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950/50">
                      <div className="overflow-x-auto">
                        <table className="min-w-full text-left text-xs">
                          <thead className="border-b border-slate-800 bg-slate-900/80 text-slate-400">
                            <tr>
                              {activeModule.columns.map((col) => (
                                <th
                                  key={col}
                                  scope="col"
                                  className="px-3 py-2 font-medium whitespace-nowrap"
                                >
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/80 text-slate-200">
                            {activeModule.rows.map((row) => (
                              <tr key={row[0]}>
                                {row.map((cell, cellIdx) => (
                                  <td
                                    key={`${row[0]}-${cellIdx}`}
                                    className={`px-3 py-2 whitespace-nowrap ${
                                      cellIdx === 0
                                        ? 'font-mono text-[11px] text-slate-300'
                                        : ''
                                    }`}
                                  >
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="core-features-heading"
          className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-16 lg:px-8"
        >
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Platform Capabilities
            </p>
            <h2
              id="core-features-heading"
              className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl"
            >
              Built for accountable daily operations
            </h2>
            <p className="mt-2 text-sm text-slate-600 sm:text-base">
              Every module aligns database integrity with clear, role-aware
              workflows for your finance, sales, and administration teams.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {CORE_FEATURES.map((feature) => (
              <article
                key={feature.id}
                className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
              >
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
                  {feature.icon}
                </div>
                <h3 className="mt-4 text-base font-semibold text-slate-900">
                  {feature.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {feature.description}
                </p>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-8 text-sm text-slate-600 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-xs font-bold text-white">
              H
            </span>
            <span className="font-semibold text-slate-900">Hope, Inc. ERP</span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <Link
              to={ROUTES.LOGIN}
              className="font-medium text-slate-700 transition hover:text-slate-900"
            >
              Sign In
            </Link>
            <Link
              to={ROUTES.REGISTER}
              className="font-medium text-slate-700 transition hover:text-slate-900"
            >
              Register
            </Link>
            <span className="text-slate-500">
              &copy; {new Date().getFullYear()} Hope, Inc. All rights reserved.
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
