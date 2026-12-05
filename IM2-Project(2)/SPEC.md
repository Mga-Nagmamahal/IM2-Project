# HOPE, INC. CMS — 51-PR EXECUTION SPECIFICATION

## Team Assignment Key
- **P1 (Project Lead + DB Engineer — M1 + M3):** `feat/*`, `chore/*`, `db/*`, `fix/db-*` (22 PRs)
- **P2 (Frontend Developer — M2):** `feat/ui-*`, `fix/ui-*` (12 PRs)
- **P3 (Rights & Auth Specialist — M4):** `feat/auth-*`, `feat/rights-*` (10 PRs)
- **P4 (QA / Documentation Specialist — M5):** `test/*`, `docs/*` (7 PRs)

---

## SPRINT 1: Setup, Schema & Auth (18 PRs)

1. **[P1 | M1 PR-01] `feat/project-scaffold`**
   - Initialize Vite + React 18 + Tailwind CSS v4 (`@tailwindcss/vite` + `@import "tailwindcss";` in `src/index.css`), React Router v6, Vitest + React Testing Library (`jsdom`).
   - Keep `GEMINI.md`, `SPEC.md`, `docs/schema_contract.sql`, and `src/constants/cmsContract.js` intact.
   - Add `.gitignore` ignoring `.env` and `node_modules`.

2. **[P1 | M1 PR-02] `feat/supabase-client`**
   - Create `src/lib/supabaseClient.js` initializing Supabase client from `import.meta.env.VITE_SUPABASE_URL` and `import.meta.env.VITE_SUPABASE_ANON_KEY`.
   - Commit `.env.example` with placeholder keys (`VITE_SUPABASE_URL=`, `VITE_SUPABASE_ANON_KEY=`).

3. **[P1 | M1 PR-03] `feat/routing-skeleton`**
   - Wire React Router v6 in `src/App.jsx`, `src/components/ProtectedRoute.jsx`, and placeholder pages for `/login`, `/register`, `/auth/callback`, `/customers`, `/customers/:custno`, `/sales`, `/products`, `/deleted-customers`, `/admin`, `/reports/customer-sales`, `/reports/top-customers`, `/reports/product-revenue`.

4. **[P1 | M1 PR-04] `chore/github-protection`**
   - Create `.github/pull_request_template.md` (What changed / Why / How to test / Checklist).
   - Document `feature/* -> dev -> release PR -> main` branch protection workflow in `README.md`.

5. **[P1 | M3 PR-01] `db/initial-schema`**
   - Create `/db/migrations/001_initial_schema.sql` creating the 5 HopeDB tables (`customer` with `record_status` DEFAULT `'ACTIVE'` and `stamp` ONLY; `sales`, `product`, `salesDetail`, `priceHist` unchanged) and seeding exact data rows (82 customers, 124 sales, 52 products, ~250 salesDetail, 79 priceHist).

6. **[P1 | M3 PR-02] `db/rights-seed`**
   - Create `/db/migrations/002_rights_seed.sql` creating `"user"`, `"Module"`, `user_module`, `rights`, `"UserModule_Rights"`.
   - Seed 4 modules (`Cust_Mod`, `Sales_Mod`, `Prod_Mod`, `Adm_Mod`), 9 rights (`CUST_VIEW`, `CUST_ADD`, `CUST_EDIT`, `CUST_DEL`, `SALES_VIEW`, `SD_VIEW`, `PROD_VIEW`, `PRICE_VIEW`, `ADM_USER`), `SUPERADMIN` (`jcesperanza@neu.edu.ph`, `record_status = 'ACTIVE'`, all 9 rights = 1), plus 1 test `SUPERADMIN` account.

7. **[P1 | M3 PR-03] `docs/db-erd`**
   - Create `/docs/erd.md` with Mermaid ERD and PK/FK mapping for all 10 tables.

8. **[P1 | M3 PR-04] `db/verify-seed`**
   - Create `/db/migrations/003_verify_seed.sql` with `SELECT count(*)` and foreign-key integrity checks confirming exact seeded row counts.

9. **[P3 | M4 PR-01] `feat/auth-context`**
   - Create `src/context/AuthContext.jsx` listening to `supabase.auth.onAuthStateChange`, fetching `"user"` profile, and enforcing login guard (`record_status === 'ACTIVE'` required on `SIGNED_IN`; otherwise `supabase.auth.signOut()` and redirect to `/login?error=inactive`). Wrap app root.

10. **[P3 | M4 PR-02] `feat/auth-email`**
    - Create `src/services/authService.js` implementing `signUpWithEmail({ firstName, lastName, username, email, password })` and `signInWithEmail(email, password)`.

11. **[P3 | M4 PR-03] `feat/auth-google`**
    - Add `signInWithGoogle()` (`redirectTo: ${window.location.origin}/auth/callback`) and OAuth session exchange logic in `src/services/authService.js`.

12. **[P3 | M4 PR-04] `db/trigger-provision-user`**
    - Create `/db/migrations/004_provision_new_user.sql` (`SECURITY DEFINER`) firing `AFTER INSERT ON auth.users`: inserts `"user"` (`USER`, `INACTIVE`), 4 `user_module` rows, and 9 `"UserModule_Rights"` rows (`CUST_VIEW=1, SALES_VIEW=1, SD_VIEW=1, PROD_VIEW=1, PRICE_VIEW=1`; write/admin rights `=0`).

13. **[P2 | M2 PR-01] `feat/ui-login-page`**
    - Build `src/pages/LoginPage.jsx` with email/password form, client validation, `?error=inactive` banner, and `'Sign in with Google'` button.

14. **[P2 | M2 PR-02] `feat/ui-register-page`**
    - Build `src/pages/RegisterPage.jsx` with First Name, Last Name, Username, Email, Password fields + Google register button.

15. **[P2 | M2 PR-03] `feat/ui-app-shell`**
    - Build `src/components/Navbar.jsx`, `src/components/Sidebar.jsx`, and `src/components/AppShell.jsx` (responsive mobile + desktop layout).

16. **[P2 | M2 PR-04] `feat/ui-auth-callback`**
    - Build `src/pages/AuthCallbackPage.jsx` with loading spinner while OAuth session exchange and login guard complete.

17. **[P4 | M5 PR-01] `test/sprint1-auth-flows`**
    - Write Vitest tests in `src/__tests__/sprint1Auth.test.jsx` verifying email registration, Google OAuth flow, login guard blocking `INACTIVE`, and allowing `ACTIVE`.

18. **[P4 | M5 PR-02] `docs/sprint1-log-readme`**
    - Create `/docs/sprint1_log.md` and update `README.md` with setup instructions, `.env` guide, Supabase URL, and 4-member role mapping (noting M1+M3 combined).

---

## SPRINT 2: Customer CRUD, Views & Rights Enforcement (18 PRs)

19. **[P1 | M3 PR-01] `db/rls-customer`**
    - Create `/db/migrations/005_rls_customer.sql` with `SECURITY DEFINER` helpers (`get_my_user_type()`, `has_right(text)`) and 5 RLS policies on `customer` (`SELECT` ACTIVE for USER / all for ADMIN+, `INSERT` with `CUST_ADD=1`, `UPDATE` edit with `CUST_EDIT=1`, `UPDATE` deactivate with `CUST_DEL=1`, `UPDATE` recover for ADMIN+).

20. **[P1 | M3 PR-02] `db/rls-view-only-tables`**
    - Create `/db/migrations/006_rls_view_only.sql`: enable RLS on `sales`, `"salesDetail"`, `product`, `"priceHist"` with `SELECT`-only policy for `authenticated` and verification query proving zero write policies exist.

21. **[P1 | M3 PR-03] `db/view-product-current-price`**
    - Create `/db/migrations/007_view_product_current_price.sql` (`DISTINCT ON ("prodCode") ... ORDER BY "prodCode", "effDate" DESC`) + verification query.

22. **[P1 | M3 PR-04] `db/view-customer-sales-summary`**
    - Create `/db/migrations/008_view_customer_sales_summary.sql` joining `customer`, `sales`, `"salesDetail"`, `product`, and latest `"priceHist"` price (`custno`, `custname`, `total_transactions`, `total_spend`, `last_sale_date`) + verification query.

23. **[P3 | M4 PR-01] `feat/rights-context`**
    - Create `src/context/UserRightsContext.jsx` + `useRights()` hook loading all 9 `"UserModule_Rights"` rows into `{ CUST_VIEW: 1, ... }`.

24. **[P1 | M1 PR-01] `feat/customer-api`**
    - Create `src/services/customerService.js` (`getCustomers(userType)`, `addCustomer`, `updateCustomer`, `softDeleteCustomer`, `recoverCustomer`) with `stamp` formatting (`ACTION username YYYY-MM-DD HH:MM AM/PM`).

25. **[P1 | M1 PR-02] `feat/sales-product-api`**
    - Create read-only `src/services/salesService.js` (`getAllSales`, `getSalesByCustomer`, `getSalesDetail`) and `src/services/productService.js` (`getProducts`, `getPriceHistory`, `getCurrentPrice`).

26. **[P1 | M1 PR-03] `feat/rights-context-integration`**
    - Wrap `App.jsx` with `UserRightsProvider` and add `src/components/ErrorBoundary.jsx` + `src/components/LoadingSpinner.jsx`.

27. **[P1 | M1 PR-04] `feat/route-guard-deleted`**
    - Block `/deleted-customers` for `user_type === 'USER'` (redirect to `/customers`).

28. **[P2 | M2 PR-01] `feat/ui-customer-list`**
    - Build `src/pages/CustomerListPage.jsx` with search/filter by name or `payterm`, hiding `INACTIVE` for `USER`, showing `stamp` for `ADMIN`/`SUPERADMIN` only.

29. **[P2 | M2 PR-02] `feat/ui-customer-crud`**
    - Build `AddCustomerModal.jsx`, `EditCustomerModal.jsx`, and `SoftDeleteConfirmDialog.jsx` (`'Are you sure?'` with customer name).

30. **[P2 | M2 PR-03] `feat/ui-customer-detail`**
    - Build `src/pages/CustomerDetailPage.jsx`, `SalesHistoryPanel.jsx`, and `SalesDetailModal.jsx` (product description, quantity, unit price from latest `priceHist`) + read-only `src/pages/SalesPage.jsx` with ZERO mutation buttons.

31. **[P2 | M2 PR-04] `feat/ui-product-catalogue`**
    - Build read-only `src/pages/ProductCataloguePage.jsx` (`prodCode`, `description`, `unit`, current price + price history view) with ZERO add/edit/delete markup.

32. **[P2 | M2 PR-05] `feat/ui-deleted-customers`**
    - Build `src/pages/DeletedCustomersPage.jsx` (`INACTIVE` customers + Recover button).

33. **[P3 | M4 PR-02] `feat/rights-customer-gating`**
    - Gate Add (`CUST_ADD === 1`), Edit (`CUST_EDIT === 1`), Delete (`CUST_DEL === 1`), and `stamp` column (`ADMIN`/`SUPERADMIN`).

34. **[P3 | M4 PR-03] `feat/rights-sidebar-nav`**
    - Gate `Deleted Customers` and `Admin` sidebar links based on role/rights.

35. **[P4 | M5 PR-01] `test/sprint2-rights-27-cases`**
    - Create `src/__tests__/rights27Cases.test.jsx` + `/docs/rights_matrix_27.md` verifying all 3 roles x 9 rights = 27 cases.

36. **[P4 | M5 PR-02] `test/sprint2-viewonly-softdelete`**
    - Create `src/__tests__/viewOnlyAndSoftDelete.test.jsx` + `/docs/sprint2_log.md` confirming zero mutation buttons on Sales/Products for all 3 user types, soft-delete visibility, recovery,