# HOPE, Inc. CMS — Sprint 2 Completion Log

**Sprint:** Sprint 2 — Customer CRUD, Views & Rights Enforcement (`SPEC.md` Items #19–#36)  
**Target Integration Branch:** `dev` (`feature/* -> dev -> release PR -> main`)  
**Completion PR:** PR #37 (`test/sprint2-viewonly-softdelete`)  
**Tech Stack:** Vite 6 + React 18 + React Router v6 + Tailwind CSS v4 (`@tailwindcss/vite`) + Supabase JS (`@supabase/supabase-js`) + PostgreSQL + Vitest & React Testing Library (`jsdom`)  
**Contract Compliance:** `GEMINI.md`, `docs/schema_contract.sql`, `src/constants/cmsContract.js`

---

## 1. Executive Summary

Sprint 2 delivers end-to-end **Row Level Security (RLS)** enforcement across domain tables, PostgreSQL analytical/lookup views, dynamic database-backed RBAC permissions (`UserRightsContext`), full **Customer CRUD + Soft-Delete Recovery** workflows, **strictly read-only** Sales & Product Catalogue interfaces, and comprehensive automated verification covering the **27-case RBAC matrix** and **view-only / soft-delete / RLS bypass** guarantees.

All 18 Sprint 2 work items (`SPEC.md` Items #19–#36) are complete and verified against the engineering contract:
- **Zero schema deviation:** Strictly maintains the 10-table schema (`customer`, `sales`, `"salesDetail"`, `product`, `"priceHist"`, `"user"`, `"Module"`, `user_module`, `rights`, `"UserModule_Rights"`).
- **Zero hard-delete / `TRUNCATE` invariant:** Zero `DELETE FROM` or `TRUNCATE` statements across all SQL migrations (`001`–`008`), service modules, and UI components. Customer deactivation sets `record_status = 'INACTIVE'` with a formatted Manila-time `stamp`, and recovery restores `record_status = 'ACTIVE'`.
- **Non-recursive RLS (`42P17`-safe):** `public.get_my_user_type()` and `public.has_right(TEXT)` use `SECURITY DEFINER SET search_path = ''` with fully qualified `public.*` table references.
- **View-only domain lock:** `sales`, `"salesDetail"`, `product`, and `"priceHist"` enforce `SELECT`-only RLS (`006_rls_view_only.sql`), strictly read-only JS services (`salesService.js`, `productService.js`), and zero add/edit/delete button markup in `SalesPage`, `SalesDetailModal`, `ProductCataloguePage`, and `PriceHistoryModal`.
- **Code & secret hygiene:** Zero `console.log` statements in `src/`; all table names, view names, routes, roles, statuses, and rights keys are imported from `src/constants/cmsContract.js`.

---

## 2. Sprint 2 PR Completion Matrix (`SPEC.md` Items #19–#36)

> Note: Customer service and UI work items (`SPEC.md` Items #24 and #28–#30 base customer views) were merged early via GitHub PRs #27–#30, while RLS, SQL views, `UserRightsContext`, read-only Sales/Product modules, route/UI rights gating, and QA verification were delivered in cumulative Sprint 2 PRs (`pr23`–`pr37`).

| SPEC Item | Branch / Snapshot | PR / Commit Ref | Primary Artifacts | Delivered Scope |
| :--- | :--- | :--- | :--- | :--- |
| **#19** | `db/rls-customer` | `pr23` (`a42b522`) | `db/migrations/005_rls_customer.sql` | Added `SECURITY DEFINER` helpers (`get_my_user_type()`, `has_right(TEXT)`) and 5 idempotent RLS policies on `customer` (`SELECT` ACTIVE for `USER` / all for `ADMIN+`, `INSERT` with `CUST_ADD`, `UPDATE` edit with `CUST_EDIT`, `UPDATE` soft-delete/recover). |
| **#20** | `db/rls-view-only-tables` | `pr24` | `db/migrations/006_rls_view_only.sql` | Enabled RLS on `sales`, `"salesDetail"`, `product`, and `"priceHist"` with `SELECT`-only policies for `authenticated` and a catalog verification query confirming 0 write policies. |
| **#21** | `db/view-product-current-price` | `pr25` | `db/migrations/007_view_product_current_price.sql` | Created `public.product_current_price` (`DISTINCT ON ("prodCode") ... ORDER BY "prodCode", "effDate" DESC`, `security_invoker = true`) resolving latest unit price and effective date per product. |
| **#22** | `db/view-customer-sales-summary` | `pr26` | `db/migrations/008_view_customer_sales_summary.sql` | Created `public.customer_sales_summary` (`security_invoker = true`) aggregating `total_transactions`, `total_spend`, and `last_sale_date` across `customer`, `sales`, `"salesDetail"`, `product`, and `"priceHist"`. |
| **#23** | `feat/rights-context` | `pr27` | `src/context/UserRightsContext.jsx`, `src/__tests__/userRightsContext.test.jsx` | Implemented `UserRightsProvider` and `useRights()` loading all 9 `"UserModule_Rights"` rows into `{ [rightCode]: 0 | 1 }`, with `isSuperAdmin` bypass and `refreshRights()`. |
| **#24** | `feat/customers-service` | GitHub PR #27 (`cefc754`) | `src/services/customerService.js`, `src/utils/stamp.js`, `src/__tests__/customerService.test.js` | Built `listCustomers`, `getCustomers`, `getCustomerById`, `createCustomer`/`addCustomer`, `updateCustomer`, `softDeleteCustomer`, `restoreCustomer`/`recoverCustomer`, and `formatStamp` (`Asia/Manila`). |
| **#25** | `feat/sales-product-api` | `pr28` | `src/services/salesService.js`, `src/services/productService.js`, `src/__tests__/salesAndProductService.test.jsx` | Implemented read-only `getAllSales`, `getSalesByCustomer`, `getSalesDetail` (resolving historical `priceHist` + fallback), `getProducts`, `getPriceHistory`, and `getCurrentPrice`. |
| **#26** | `feat/rights-context-integration` | `pr29` | `src/main.jsx`, `src/App.jsx`, `src/components/RightGate.jsx`, `src/components/ErrorBoundary.jsx`, `src/components/LoadingSpinner.jsx`, `src/__tests__/errorBoundaryAndIntegration.test.jsx` | Wrapped app with `UserRightsProvider` and `ErrorBoundary`, wired `RightGate` to `useRights()` with loading spinner state. |
| **#27** | `feat/route-guard-deleted` | `pr30` | `src/components/ProtectedRoute.jsx`, `src/App.jsx`, `src/__tests__/routeGuardDeleted.test.jsx` | Added `allowedRoles` support to `ProtectedRoute` blocking `user_type === 'USER'` from `/deleted-customers` (redirecting to `/customers`). |
| **#28** | `feat/customers-list-ui` | GitHub PR #28 (`32ee2ff`) | `src/pages/CustomerListPage.jsx`, `src/__tests__/customerListPage.test.jsx` | Built `CustomerListPage` with search, payment term filter, pagination, role-filtered status tabs (`ADMIN`/`SUPERADMIN`), and hidden `INACTIVE`/`stamp` for `USER`. |
| **#29** | `feat/customers-crud-modals` | GitHub PR #30 (`08786cd`) | `src/components/customers/CustomerFormModal.jsx`, `src/__tests__/customerCrudModals.test.jsx` | Built `CustomerFormModal` (Add/Edit) and `CustomerActionConfirmModal` (Soft-Delete `'Are you sure?'` & Restore confirmation with customer name). |
| **#30** | `feat/customers-detail-ui` & `feat/ui-sales-and-drilldown` | GitHub PR #29 (`d8abf87`) & `pr31` | `src/pages/CustomerDetailPage.jsx`, `src/components/SalesHistoryPanel.jsx`, `src/components/SalesDetailModal.jsx`, `src/pages/SalesPage.jsx`, `src/__tests__/customerDetailPage.test.jsx`, `src/__tests__/salesAndDrilldownUi.test.jsx` | Built `CustomerDetailPage`, read-only `SalesHistoryPanel`, `SalesDetailModal` (with line items, effective prices, subtotals, grand total), and read-only `SalesPage` with zero mutation buttons. |
| **#31** | `feat/ui-product-catalogue` | `pr32` | `src/pages/ProductCataloguePage.jsx`, `src/components/PriceHistoryModal.jsx`, `src/__tests__/productCatalogueUi.test.jsx` | Built read-only `ProductCataloguePage` and `PriceHistoryModal` ordered newest-first with zero add/edit/delete markup. |
| **#32** | `feat/ui-deleted-customers` | `pr33` | `src/pages/DeletedCustomersPage.jsx`, `src/__tests__/deletedCustomersUi.test.jsx` | Built `DeletedCustomersPage` displaying `INACTIVE` customer rows, audit stamps, search filtering, and one-click `Recover` workflow. |
| **#33** | `feat/rights-customer-gating` | `pr34` | `src/pages/CustomerListPage.jsx`, `src/pages/CustomerDetailPage.jsx`, `src/__tests__/customerRightsGating.test.jsx` | Gated `Add Customer` (`CUST_ADD === 1`), `Edit` (`CUST_EDIT === 1`), `Delete` (`CUST_DEL === 1`), modal URL actions (`?action=add|edit|delete`), and `Audit Stamp`/`Status` visibility (`ADMIN`/`SUPERADMIN`). |
| **#34** | `feat/rights-sidebar-nav` | `pr35` | `src/components/Sidebar.jsx`, `src/__tests__/sidebarRightsNav.test.jsx` | Gated `Sidebar` links across `Core`, `Reports`, and `Administration` sections using `useRights()`, hiding `Deleted Customers` for `USER` and `Admin` when `ADM_USER !== 1`. |
| **#35** | `test/sprint2-rights-27-cases` | `pr36` | `src/__tests__/rights27Cases.test.jsx`, `docs/rights_matrix_27.md` | Verified all 3 roles × 9 rights = **27 RBAC cases** across `UserRightsContext`, `RightGate`, `Sidebar`, and page routes. |
| **#36** | `test/sprint2-viewonly-softdelete` | `pr37` *(Current PR)* | `src/__tests__/viewOnlyAndSoftDelete.test.jsx`, `docs/sprint2_log.md` | Added integration verification for view-only pages/services across all 3 roles, full soft-delete visibility & recovery lifecycle, RLS bypass/hard-`DELETE` rejection, and this Sprint 2 completion log. |

---

## 3. Database RLS Policies & SQL Views

### 3.1 Customer Table RLS & RBAC Helpers (`db/migrations/005_rls_customer.sql`)
- **`public.get_my_user_type()`:** `STABLE SECURITY DEFINER SET search_path = ''` returning `user_type::text` from `public."user"` where `"userId" = auth.uid()` and `record_status = 'ACTIVE'`.
- **`public.has_right(p_right_code TEXT)`:** `STABLE SECURITY DEFINER SET search_path = ''` checking `public."user"` (`ACTIVE`), `public.user_module`, `public.rights`, and `public."UserModule_Rights"` (`"hasRight" = 1`).
- **5 Idempotent Policies on `public.customer` (Zero `DELETE` policies):**
  1. `customer_select_user_active` (`SELECT`): `USER` with `CUST_VIEW` sees `record_status = 'ACTIVE'` rows only.
  2. `customer_select_admin_all` (`SELECT`): `ADMIN` / `SUPERADMIN` with `CUST_VIEW` see both `ACTIVE` and `INACTIVE` rows.
  3. `customer_insert_with_cust_add` (`INSERT`): Requires `has_right('CUST_ADD')` and `record_status = 'ACTIVE'`.
  4. `customer_update_edit_with_cust_edit` (`UPDATE`): Requires `has_right('CUST_EDIT')` and `record_status = 'ACTIVE'` in both `USING` and `WITH CHECK`.
  5. `customer_update_status_del_or_recover` (`UPDATE`): Allows soft-deactivation (`ACTIVE` -> `INACTIVE`) with `has_right('CUST_DEL')`, or recovery (`INACTIVE` -> `ACTIVE`) for `ADMIN` / `SUPERADMIN`.

### 3.2 View-Only Table RLS (`db/migrations/006_rls_view_only.sql`)
- Enables RLS on `public.sales`, `public."salesDetail"`, `public.product`, and `public."priceHist"`.
- Defines exactly **1 `FOR SELECT` policy** per table for `TO authenticated` (`sales_select_authenticated`, `sales_detail_select_authenticated`, `product_select_authenticated`, `price_hist_select_authenticated`) and **zero `INSERT`, `UPDATE`, or `DELETE` policies**.

### 3.3 SQL Views (`007` & `008`)
- **`public.product_current_price` (`db/migrations/007_view_product_current_price.sql`):** Left-joins `public.product` with `DISTINCT ON ("prodCode") ... ORDER BY "prodCode", "effDate" DESC` from `public."priceHist"`, configured with `security_invoker = true` and `GRANT SELECT ... TO authenticated`.
- **`public.customer_sales_summary` (`db/migrations/008_view_customer_sales_summary.sql`):** Aggregates `total_transactions`, `total_spend` (using effective `priceHist` on or before `salesDate` with fallback to `product_current_price`), and `last_sale_date` per customer, configured with `security_invoker = true` and `GRANT SELECT ... TO authenticated`.

---

## 4. Rights Context & Granular Enforcement

- **`UserRightsContext` (`src/context/UserRightsContext.jsx`):** Queries `TABLES.USER_MODULE_RIGHTS` filtered by `"userId"`, maps all 9 `RIGHTS` keys to `0` or `1`, clears permissions for unauthenticated or `INACTIVE` users, and exposes `hasRight(rightCode)`, `isSuperAdmin`, `loading`, `error`, and `refreshRights()`.
- **`RightGate` (`src/components/RightGate.jsx`):** Evaluates `useRights()` (with safe `useAuth()` fallback for isolated tests), shows `LoadingSpinner` (`Checking permissions...`) while rights load, renders children when authorized, or renders `403 Forbidden` / `Access Denied` fallback (or custom fallback/redirect).
- **`ProtectedRoute` (`src/components/ProtectedRoute.jsx` & `src/App.jsx`):** Enforces `allowedRoles={[USER_TYPES.ADMIN, USER_TYPES.SUPERADMIN]}` on `ROUTES.DELETED_CUSTOMERS`, redirecting `USER` accounts to `ROUTES.CUSTOMERS`.
- **`Sidebar` (`src/components/Sidebar.jsx`):** Dynamically filters `Core`, `Reports`, and `Administration` navigation items by `requiredRight`, `requiredAnyRights`, and `allowedRoles` across both desktop and mobile drawer layouts.
- **UI Resilience (`src/components/ErrorBoundary.jsx` & `src/components/LoadingSpinner.jsx`):** Provides application-wide React error boundary recovery and uniform accessible loading states.

---

## 5. Customer CRUD, Audit Stamp & Soft-Delete Recovery

- **`customerService.js` & `stamp.js`:**
  - Enforces field lengths (`custno <= 5`, `custname <= 20`, `address <= 50`) and allowed `PAY_TERMS` (`COD`, `30D`, `45D`).
  - Formats audit stamps in `Asia/Manila` (`ACTION username YYYY-MM-DD HH:MM AM/PM`, clamped to 60 characters) for `ADD`, `EDIT`, `DELETE`, and `RECOVER`.
  - Uses `.update({ record_status: RECORD_STATUS.INACTIVE, stamp })` in `softDeleteCustomer` and `.update({ record_status: RECORD_STATUS.ACTIVE, stamp })` in `restoreCustomer` / `recoverCustomer` — zero `.delete()` calls.
- **Customer Pages & Modals:**
  - `CustomerListPage.jsx`: Search, `payterm` filter, pagination, `ADMIN`/`SUPERADMIN` status tabs (`Active`, `Inactive`, `All`) + `Status`/`Audit Stamp` columns, and right-gated `Add Customer`, `Edit`, and `Delete` actions.
  - `CustomerDetailPage.jsx`: Detailed profile header, right-gated `Edit`/`Delete`/`Restore` controls, and embedded `SalesHistoryPanel`.
  - `CustomerFormModal.jsx`: Shared Add/Edit modal and `CustomerActionConfirmModal` (`Are you sure?` confirmation displaying target customer name).
  - `DeletedCustomersPage.jsx`: Dedicated archive listing `INACTIVE` customers with search, audit stamps, and `Recover` button restoring records to `ACTIVE`.

---

## 6. Read-Only Sales & Product Catalogue Modules

- **Read-Only Services (`salesService.js`, `productService.js`):**
  - `salesService.js`: Exposes `getAllSales`, `getSalesByCustomer`, and `getSalesDetail` (resolving product metadata, effective `priceHist` price where `effDate <= salesDate`, `product_current_price` fallback, line subtotals, and `invoiceTotal`).
  - `productService.js`: Exposes `getProducts`, `getPriceHistory`, and `getCurrentPrice` querying `VIEWS.PRODUCT_CURRENT_PRICE` with safe fallback to `TABLES.PRODUCT` + `TABLES.PRICE_HIST`.
- **Read-Only UI (`SalesPage.jsx`, `SalesHistoryPanel.jsx`, `SalesDetailModal.jsx`, `ProductCataloguePage.jsx`, `PriceHistoryModal.jsx`):**
  - Display `View-Only` / `Read-Only` badges, search/filter/pagination controls, and modal drill-downs (`View Details`, `Price History`, `Close`) with **zero add/create/edit/update/delete markup**.

---

## 7. Sprint 2 QA Verification Suites

1. **27-Case RBAC Matrix (`src/__tests__/rights27Cases.test.jsx` & `docs/rights_matrix_27.md`):**
   - Verifies every combination of `USER`, `ADMIN`, `SUPERADMIN` × all 9 rights (`CUST_VIEW`, `CUST_ADD`, `CUST_EDIT`, `CUST_DEL`, `SALES_VIEW`, `SD_VIEW`, `PROD_VIEW`, `PRICE_VIEW`, `ADM_USER`), checking default provisioning, `hasRight = 0` revocation, `hasRight = 1` grant, `SUPERADMIN` bypass, `RightGate`, `Sidebar` links, and page action gating.
2. **View-Only, Soft-Delete & RLS Bypass Suite (`src/__tests__/viewOnlyAndSoftDelete.test.jsx`):**
   - **View-Only Guarantee:** Renders `SalesPage` (+ `SalesDetailModal`) and `ProductCataloguePage` (+ `PriceHistoryModal`) across `USER`, `ADMIN`, and `SUPERADMIN`, asserting zero mutation buttons in the DOM and read-only service exports.
   - **Soft-Delete Lifecycle & Visibility:** Exercises `softDeleteCustomer` (`INACTIVE` + `DELETE` stamp), verifies `INACTIVE` records are hidden from `USER` in `CustomerListPage` and `listCustomers({ status: 'ALL' })`, verifies `/deleted-customers` redirects `USER` to `/customers`, verifies `ADMIN` and `SUPERADMIN` visibility in `DeletedCustomersPage`, and restores records via `Recover` UI / `recoverCustomer` (`ACTIVE` + `RECOVER` stamp).
   - **RLS Bypass & Hard-Delete Block:** Simulates unauthorized `addCustomer` (`CUST_ADD=0`), `updateCustomer` (`CUST_EDIT=0`), `softDeleteCustomer` (`CUST_DEL=0`), `recoverCustomer` (`USER`), direct `.delete()` on `customer`, and direct `.insert()` / `.update()` / `.delete()` on `sales`, `"salesDetail"`, `product`, and `"priceHist"` — verifying `42501` rejection and validating `005_rls_customer.sql` / `006_rls_view_only.sql` static invariants.

---

## 8. Verification & Quality Gate Results

- **Full Vitest Suite (`npx vitest run`):**
  - **26 test files passed (26/26)**, **267 tests passed (267/267)**, exit code `0`:
    - `src/__tests__/appShell.test.jsx` (12 tests)
    - `src/__tests__/authCallbackPage.test.jsx` (7 tests)
    - `src/__tests__/authContext.test.jsx` (6 tests)
    - `src/__tests__/authService.test.js` (10 tests)
    - `src/__tests__/customerCrudModals.test.jsx` (8 tests)
    - `src/__tests__/customerDetailPage.test.jsx` (5 tests)
    - `src/__tests__/customerListPage.test.jsx` (6 tests)
    - `src/__tests__/customerRightsGating.test.jsx` (6 tests)
    - `src/__tests__/customerService.test.js` (24 tests)
    - `src/__tests__/deletedCustomersUi.test.jsx` (5 tests)
    - `src/__tests__/errorBoundaryAndIntegration.test.jsx` (9 tests)
    - `src/__tests__/landingPage.test.jsx` (7 tests)
    - `src/__tests__/loginPage.test.jsx` (11 tests)
    - `src/__tests__/productCatalogueUi.test.jsx` (7 tests)
    - `src/__tests__/registerPage.test.jsx` (7 tests)
    - `src/__tests__/rightGate.test.jsx` (9 tests)
    - `src/__tests__/rights27Cases.test.jsx` (28 tests)
    - `src/__tests__/routeGuardDeleted.test.jsx` (8 tests)
    - `src/__tests__/routing.test.jsx` (30 tests)
    - `src/__tests__/salesAndDrilldownUi.test.jsx` (8 tests)
    - `src/__tests__/salesAndProductService.test.jsx` (20 tests)
    - `src/__tests__/scaffold.test.jsx` (2 tests)
    - `src/__tests__/sidebarRightsNav.test.jsx` (7 tests)
    - `src/__tests__/supabaseClient.test.js` (3 tests)
    - `src/__tests__/userRightsContext.test.jsx` (7 tests)
    - `src/__tests__/viewOnlyAndSoftDelete.test.jsx` (15 tests)
- **Production Build (`npm run build` -> `vite build`):**
  - Passed with exit code `0` (`107` modules transformed, outputting `dist/index.html`, `dist/assets/index-Cn4rNB-E.css`, and `dist/assets/index-CFka7gG2.js`).
- **Code Hygiene:**
  - Zero `console.log` statements in `src/` production files.
  - Zero `DELETE FROM` or `TRUNCATE` statements in SQL migrations or application services.
