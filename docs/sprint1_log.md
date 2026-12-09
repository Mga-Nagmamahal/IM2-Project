# HOPE, Inc. CMS — Sprint 1 Completion Log

**Sprint:** Sprint 1 — Setup, Schema & Auth (PRs #01–#18)  
**Target Integration Branch:** `dev` (`feature/* -> dev -> release PR -> main`)  
**Tech Stack:** Vite 6 + React 18 + React Router v6 + Tailwind CSS v4 (`@tailwindcss/vite`) + Supabase JS (`@supabase/supabase-js`) + PostgreSQL + Vitest & React Testing Library (`jsdom`)  
**Contract Compliance:** `GEMINI.md`, `docs/schema_contract.sql`, `src/constants/cmsContract.js`

---

## 1. Executive Summary

Sprint 1 establishes the foundational application scaffold, exact 10-table PostgreSQL database schema, canonical seed data, RBAC authorization model, automated user provisioning trigger, Supabase authentication services, responsive UI shell, and route/right enforcement guards for **HOPE, Inc. CMS**.

All 18 Sprint 1 work items are complete and verified against the engineering contract:
- **Zero schema deviation:** Exactly 10 base tables (`customer`, `sales`, `product`, `"salesDetail"`, `"priceHist"`, `"user"`, `"Module"`, `user_module`, `rights`, `"UserModule_Rights"`).
- **Soft-delete & view-only invariants:** Zero `DELETE FROM` or `TRUNCATE` statements anywhere in migrations or client code; `sales`, `"salesDetail"`, `product`, and `"priceHist"` remain view-only without `record_status` or `stamp`.
- **Contract-driven constants:** All table names, routes, user types, record statuses, modules, and rights keys are imported from `src/constants/cmsContract.js`.
- **Code & secret hygiene:** Zero `console.log` statements in `src/`; `.env` is gitignored and `SUPABASE_SERVICE_ROLE_KEY` is never referenced.

---

## 2. Sprint 1 PR Completion Matrix (PRs #01–#18)

> Note: GitHub PR numbers reflect the actual pull request sequence merged into `dev` (including early scaffold/UI merges #1–#6 before Sprint 1 tracking began at PR #8).

| Sprint 1 Item | Branch | GitHub PR / Commit | Primary Artifacts | Delivered Scope |
| :--- | :--- | :--- | :--- | :--- |
| **#01** | `feat/project-scaffold` | `4e14d8e` | `package.json`, `vite.config.js`, `src/index.css`, `src/constants/cmsContract.js`, `.gitignore`, `src/__tests__/scaffold.test.jsx` | Vite + React 18 + Tailwind CSS v4 (`@tailwindcss/vite` + `@import "tailwindcss";`), React Router v6, Vitest + RTL (`jsdom`), canonical contract constants, `.gitignore` excluding `.env` & `node_modules`. |
| **#02** | `feat/supabase-client` | PR #8 (`a83dee7`) | `src/lib/supabaseClient.js`, `.env.example`, `src/__tests__/supabaseClient.test.js` | Initialized `@supabase/supabase-js` client from `import.meta.env.VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; committed `.env.example` placeholder keys. |
| **#03** | `feat/router-shell` | PR #9 (`bc81326`) | `src/App.jsx`, `src/components/BaseLayout.jsx`, `src/components/ProtectedRoute.jsx`, 12 page components | Wired React Router v6 routes for `/login`, `/register`, `/auth/callback`, `/customers`, `/customers/:custno`, `/sales`, `/products`, `/deleted-customers`, `/admin`, and `/reports/*`. |
| **#04** | `chore/github-protection` | PR #11 (`32fee25`) | `.github/pull_request_template.md`, `README.md` | Added standardized PR template (What changed / Why / How to test / Checklist) and documented `feature/* -> dev -> release PR -> main` branch protection workflow. |
| **#05** | `db/initial-schema` | PR #12 (`c8205c2`) | `db/migrations/001_initial_schema.sql` | Created the 5 HopeDB domain tables (`customer`, `sales`, `product`, `"salesDetail"`, `"priceHist"`) and seeded **655 canonical domain rows**. |
| **#06** | `db/rights-seed` | PR #13 (`e966dee`) | `db/migrations/002_rights_seed.sql` | Created the 5 Rights & Auth tables (`"user"`, `"Module"`, `user_module`, `rights`, `"UserModule_Rights"`), seeded **4 modules**, **9 rights**, and **2 ACTIVE SUPERADMIN accounts** with all rights granted (`hasRight = 1`). |
| **#07** | `docs/db-erd` | PR #14 (`f2c7b17`) | `docs/erd.md` | Documented Mermaid ERD, 10-table master PK/FK mapping, 11-FK relationship matrix, lookup seed values, and PostgreSQL quoting/security invariants. |
| **#08** | `db/verify-seed` | PR #15 (`fda1038`) | `db/migrations/003_verify_seed.sql` | Added read-only SQL verification and fail-fast `DO $$` assertions across all 10 table counts, 11 FK checks, 2 RBAC consistency checks, and 5 domain/RBAC invariants. |
| **#09** | `feat/auth-context` | PR #16 (`f8db3bd`) | `src/context/AuthContext.jsx`, `src/main.jsx`, `src/__tests__/authContext.test.jsx` | Implemented `AuthProvider` and `useAuth()` with `onAuthStateChange` + `getSession()` sync, `"user"` profile lookup, and active-status guard (`record_status === 'ACTIVE'` required; otherwise `signOut()` + `/login?error=inactive`). |
| **#10** | `feat/auth-email` | PR #17 (`16a8b34`) | `src/services/authService.js`, `src/__tests__/authService.test.js` | Implemented `signUpWithEmail` (`firstName`, `lastName`, `username` metadata, length/format validation, duplicate identity detection) and `signInWithEmail`. |
| **#11** | `feat/auth-google` | PR #18 (`e3dc14e`) | `src/services/authService.js`, `src/__tests__/authService.test.js` | Added `signInWithGoogle()` (`redirectTo: ${origin}/auth/callback`) and `exchangeOAuthSession()` supporting PKCE `?code=...`, implicit `#access_token=...`, OAuth error parsing, and `getSession()` fallback. |
| **#12** | `db/trigger-provision-user` | PR #19 (`afbc98c`) | `db/migrations/004_provision_new_user.sql` | Created `public.provision_new_user()` (`SECURITY DEFINER SET search_path = ''`) and `on_auth_user_created` (`AFTER INSERT ON auth.users`) to auto-provision `"user"` (`USER`, `INACTIVE`), 4 `user_module` rows, and 9 `"UserModule_Rights"` rows. |
| **#13** | `feat/ui-login-page` | PR #20 (`3b9921d`) | `src/pages/LoginPage.jsx`, `src/__tests__/loginPage.test.jsx` | Built `LoginPage` with client validation, inline error alerts, `?error=inactive` pending-approval banner, Google OAuth button, and authenticated redirect to `/customers`. |
| **#14** | `feat/ui-register-page` | PR #21 (`43df611`) | `src/pages/RegisterPage.jsx`, `src/__tests__/registerPage.test.jsx` | Built `RegisterPage` with First Name, Last Name, Username, Email, Password fields, length/format validation, Google sign-up button, and pending-approval confirmation state. |
| **#15** | `feat/ui-app-shell` | PR #22 (`26aa099`) | `src/components/Navbar.jsx`, `src/components/Sidebar.jsx`, `src/components/AppShell.jsx`, `src/__tests__/appShell.test.jsx` | Built responsive desktop + mobile `AppShell` with `Navbar` (active user email, role badge, Sign Out) and `Sidebar` (role-filtered Core, Reports, and Administration navigation + mobile drawer). |
| **#16** | `feat/ui-auth-callback` | PR #23 (`bac3946`) | `src/pages/AuthCallbackPage.jsx`, `src/__tests__/authCallbackPage.test.jsx` | Built `AuthCallbackPage` with loading spinner, OAuth session exchange via `exchangeOAuthSession()`, error recovery UI, and active-status guard handoff (`/customers` vs. `/login?error=inactive`). |
| **#17** | `feat/ui-protected-routes` | PR #24 (`298c926`) | `src/components/ProtectedRoute.jsx`, `src/components/RightGate.jsx`, `src/App.jsx`, `src/__tests__/rightGate.test.jsx`, `src/__tests__/routing.test.jsx` | Wired live `ProtectedRoute` (active-session guard), `RightGate` (`hasRight` / `isSuperAdmin` check + 403 Access Denied fallback), `AppShell`, and all public/protected routes in `src/App.jsx` alongside comprehensive Vitest auth/route tests. |
| **#18** | `docs/sprint1-log` | Current PR | `docs/sprint1_log.md` | Documented Sprint 1 completion across PRs #01–#18 and reconciled canonical `HopeDB_audit.sql` seed row counts. |

---

## 3. Database Schema, RBAC Seed & User Provisioning

### 3.1 Exact 10-Table Schema (`docs/schema_contract.sql` & Migrations `001`–`002`)
1. **Domain Tables (5):**
   - `customer` (`custno` PK, `custname`, `address`, `payterm` `CHECK IN ('COD','30D','45D')`, `record_status` `NOT NULL DEFAULT 'ACTIVE' CHECK IN ('ACTIVE','INACTIVE')`, `stamp`)
   - `sales` (`"transNo"` PK, `"salesDate"`, `"custNo"` FK -> `customer(custno)`, `"empNo"` — no FK table, no `record_status`, no `stamp`)
   - `product` (`"prodCode"` PK, `description`, `unit` `CHECK IN ('pc','ea','mtr','pkg','ltr')` — no `record_status`, no `stamp`)
   - `"salesDetail"` (`"transNo"` FK -> `sales`, `"prodCode"` FK -> `product`, `quantity` `DECIMAL(10,2) CHECK >= 0.0`, PK `("transNo", "prodCode")` — no `record_status`, no `stamp`)
   - `"priceHist"` (`"effDate"`, `"prodCode"` FK -> `product`, `"unitPrice"` `DECIMAL(10,2) CHECK > 0`, PK `("effDate", "prodCode")` — no `record_status`, no `stamp`)
2. **Rights & Auth Tables (5):**
   - `"user"` (`"userId"` UUID PK -> `auth.users(id)`, `"firstName"`, `"lastName"`, `username` UNIQUE, `email` UNIQUE, `user_type` `NOT NULL DEFAULT 'USER' CHECK IN ('USER','ADMIN','SUPERADMIN')`, `record_status` `NOT NULL DEFAULT 'INACTIVE' CHECK IN ('ACTIVE','INACTIVE')`, `stamp`)
   - `"Module"` (`"moduleCode"` PK, `"moduleName"`)
   - `user_module` (`"userId"` FK -> `"user"`, `"moduleCode"` FK -> `"Module"`, PK `("userId", "moduleCode")`)
   - `rights` (`"rightCode"` PK, `"rightName"`, `"moduleCode"` FK -> `"Module"`)
   - `"UserModule_Rights"` (`"userId"` FK -> `"user"`, `"moduleCode"` FK -> `"Module"`, `"rightCode"` FK -> `rights`, `"hasRight"` `INT NOT NULL DEFAULT 0 CHECK IN (0,1)`, PK `("userId", "moduleCode", "rightCode")`)

### 3.2 Seeded RBAC Metadata & SUPERADMIN Accounts (`db/migrations/002_rights_seed.sql`)
- **4 Seeded Modules (`"Module"`):**
  - `Cust_Mod` — `Customer Module`
  - `Sales_Mod` — `Sales Module`
  - `Prod_Mod` — `Product Module`
  - `Adm_Mod` — `Admin Module`
- **9 Seeded Rights (`rights`):**
  - `Cust_Mod`: `CUST_VIEW` (`View Customers`), `CUST_ADD` (`Add Customer`), `CUST_EDIT` (`Edit Customer`), `CUST_DEL` (`Soft Delete Customer`)
  - `Sales_Mod`: `SALES_VIEW` (`View Sales`), `SD_VIEW` (`View Sales Detail`)
  - `Prod_Mod`: `PROD_VIEW` (`View Products`), `PRICE_VIEW` (`View Price History`)
  - `Adm_Mod`: `ADM_USER` (`Manage Users & Rights`)
- **2 Seeded `ACTIVE` `SUPERADMIN` Accounts (`"user"` + `auth.users`):**
  - `jcesperanza@neu.edu.ph` (`username`: `jcesperanza`, `user_type = 'SUPERADMIN'`, `record_status = 'ACTIVE'`, all 4 `user_module` rows, all 9 `"UserModule_Rights"` rows with `hasRight = 1`).
  - `superadmin.test@hopeinc.com` (`username`: `superadmin_test`, `user_type = 'SUPERADMIN'`, `record_status = 'ACTIVE'`, all 4 `user_module` rows, all 9 `"UserModule_Rights"` rows with `hasRight = 1`).

### 3.3 `provision_new_user` Trigger (`db/migrations/004_provision_new_user.sql`)
- Implemented `public.provision_new_user()` with `SECURITY DEFINER` and `SET search_path = ''`, attached to `on_auth_user_created` (`AFTER INSERT ON auth.users`).
- Extracts `firstName`, `lastName`, and `username` from `raw_user_meta_data` (supporting both email signup metadata and Google OAuth claims `given_name`, `family_name`, `full_name`, `name`), with deterministic collision fallback suffixes (`_<uid_short>` / `user_<uid_compact>`).
- Inserts into `public."user"` with `user_type = 'USER'`, `record_status = 'INACTIVE'`, and `stamp` formatted in `Asia/Manila` (`ADD system YYYY-MM-DD HH12:MI AM`).
- Seeds all 4 `public.user_module` rows and all 9 `public."UserModule_Rights"` rows idempotently (`ON CONFLICT DO NOTHING`):
  - **Default granted (`hasRight = 1`):** `CUST_VIEW`, `SALES_VIEW`, `SD_VIEW`, `PROD_VIEW`, `PRICE_VIEW` (5 view rights).
  - **Default denied (`hasRight = 0`):** `CUST_ADD`, `CUST_EDIT`, `CUST_DEL`, `ADM_USER` (4 write/admin rights).

### 3.4 Authenticated Self-Read RLS Policies on Auth & RBAC Tables
To support the Sprint 1 authentication guard (`AuthContext`) and client-side permission lookups without exposing cross-user records or relying on `SUPABASE_SERVICE_ROLE_KEY`, authenticated self-read RLS policies are applied across the 5 Auth & RBAC tables in Supabase:
- **`"user"`:** Authenticated users may `SELECT` only their own profile row (`"userId" = auth.uid()`), allowing `AuthContext` to verify `record_status === 'ACTIVE'` and `user_type` immediately after `SIGNED_IN` / `INITIAL_SESSION`.
- **`user_module`:** Authenticated users may `SELECT` only their own module assignments (`"userId" = auth.uid()`).
- **`"UserModule_Rights"`:** Authenticated users may `SELECT` only their own granular right flags (`"userId" = auth.uid()`).
- **`"Module"` and `rights`:** Authenticated users have read-only `SELECT` access to module and right catalog definitions.
- **Sprint 2 Scope Note:** Full domain RLS policies (`customer` 5-policy CRUD + `SECURITY DEFINER` helpers `get_my_user_type()` / `has_right(text)`, view-only `SELECT` RLS on `sales`, `"salesDetail"`, `product`, `"priceHist"`, and `ADMIN`/`SUPERADMIN` user-management RLS policies) are scheduled for Sprint 2/3 SQL migrations (`005_rls_customer.sql`, `006_rls_view_only.sql`, and admin RLS migrations).

---

## 4. Canonical `HopeDB_audit.sql` Row Count Reconciliation

During Sprint 1 DB implementation (PR #05 / `db/migrations/001_initial_schema.sql` and PR #08 / `db/migrations/003_verify_seed.sql`), the seeded tables were audited directly against the canonical `HopeDB_audit.sql` dump. Two domain tables in early `SPEC.md` prose (`product` and `"salesDetail"`) had preliminary estimates that differed from the canonical SQL dump. **All repository SQL migrations and verification checks match the canonical `HopeDB_audit.sql` dump exactly.**

### 4.1 Domain Tables Reconciliation (655 Canonical Rows)

| Table | Early `SPEC.md` Prose | Canonical `HopeDB_audit.sql` | `001_initial_schema.sql` & `003_verify_seed.sql` | Variance & Reconciliation Status |
| :--- | :---: | :---: | :---: | :--- |
| `customer` | 82 | **82** | **82** | Exact match (`0` variance); all 82 seeded as `record_status = 'ACTIVE'`. |
| `sales` | 124 | **124** | **124** | Exact match (`0` variance). |
| `product` | 52 *(early prose)* | **57** | **57** | **+5 rows** in canonical dump (`57` vs. `52` in early SPEC prose). Migrations & verification script match canonical **57**. |
| `"salesDetail"` | ~250 *(early prose)* | **313** | **313** | **+63 rows** vs. rough `~250` estimate in early SPEC prose. Migrations & verification script match canonical **313**. |
| `"priceHist"` | 79 | **79** | **79** | Exact match (`0` variance). |
| **Domain Subtotal** | ~587 *(prose est.)* | **655** | **655** | **Reconciled:** `82 + 124 + 57 + 313 + 79 = 655` canonical domain rows. |

### 4.2 Rights & Auth Seed Counts (41 Seeded Rows)

| Table | Seeded Rows (`002_rights_seed.sql` & `003_verify_seed.sql`) | Notes |
| :--- | :---: | :--- |
| `"user"` | **2** | `jcesperanza@neu.edu.ph` & `superadmin.test@hopeinc.com` (`SUPERADMIN`, `ACTIVE`). |
| `"Module"` | **4** | `Cust_Mod`, `Sales_Mod`, `Prod_Mod`, `Adm_Mod`. |
| `user_module` | **8** | 2 SUPERADMIN accounts × 4 modules. |
| `rights` | **9** | `CUST_VIEW`, `CUST_ADD`, `CUST_EDIT`, `CUST_DEL`, `SALES_VIEW`, `SD_VIEW`, `PROD_VIEW`, `PRICE_VIEW`, `ADM_USER`. |
| `"UserModule_Rights"` | **18** | 2 SUPERADMIN accounts × 9 rights (all `hasRight = 1`). |
| **RBAC Subtotal** | **41** | Verified in `003_verify_seed.sql`. |
| **Grand Total (10 Tables)** | **696** | `655` domain rows + `41` RBAC seed rows, with `0` violations across all 11 FKs and 2 RBAC consistency checks. |

---

## 5. Authentication, App Shell & Route Enforcement Summary

- **`AuthContext` (`src/context/AuthContext.jsx`):**
  - Subscribes to `supabase.auth.onAuthStateChange` and falls back to `supabase.auth.getSession()` on mount.
  - Fetches the `"user"` profile (`userId`, `firstName`, `lastName`, `username`, `email`, `user_type`, `record_status`, `stamp`) for any authenticated session.
  - Enforces the active-account login guard: if the profile query fails, returns `null`, or `record_status !== 'ACTIVE'`, clears state, invokes `supabase.auth.signOut()`, and redirects to `/login?error=inactive`.
- **Auth Service (`src/services/authService.js`):**
  - `signUpWithEmail`: trims/validates `firstName`, `lastName`, `username` (`<= 50` chars), `email` (`<= 100` chars + regex), and `password` (`>= 6` chars), passing profile metadata to `supabase.auth.signUp` and catching duplicate-email empty-identities responses.
  - `signInWithEmail`: validates credentials and calls `supabase.auth.signInWithPassword`.
  - `signInWithGoogle` & `exchangeOAuthSession`: initiates Google OAuth targeting `${window.location.origin}/auth/callback` and handles PKCE `?code=...`, implicit `#access_token=...`, OAuth error params, and existing-session checks.
- **Auth Pages (`LoginPage.jsx`, `RegisterPage.jsx`, `AuthCallbackPage.jsx`):**
  - `LoginPage`: renders email/password sign-in, field validation, `?error=inactive` pending-approval alert banner, and `'Sign in with Google'`.
  - `RegisterPage`: collects First Name, Last Name, Username, Email, and Password, supports Google sign-up, and shows an administrator-approval confirmation screen upon registration.
  - `AuthCallbackPage`: displays spinner feedback while completing `exchangeOAuthSession()`, maps active users to `/customers`, and routes inactive users to `/login?error=inactive`.
- **Responsive Shell (`AppShell.jsx`, `Navbar.jsx`, `Sidebar.jsx`):**
  - `Navbar` displays the `HOPE, Inc. CMS` brand header, mobile drawer toggle, active user email & color-coded role badge (`USER`, `ADMIN`, `SUPERADMIN`), and `Sign Out` action.
  - `Sidebar` provides desktop rail + mobile slide-over drawer (Escape key, backdrop click, close button) with role-filtered navigation (`Deleted Customers` and `Admin` restricted to `ADMIN` / `SUPERADMIN`).
- **Route & Right Guards (`ProtectedRoute.jsx`, `RightGate.jsx`, `src/App.jsx`):**
  - `ProtectedRoute`: displays a loading spinner while auth state resolves and redirects unauthenticated or inactive users to `/login`.
  - `RightGate`: checks `isSuperAdmin`, `hasRight(rightCode)`, or role fallback against `RIGHTS`, rendering children when authorized or a 403 `Access Denied` card (with return link to `/customers`) when unauthorized.
  - `src/App.jsx` wraps all authenticated routes inside `<ProtectedRoute>` + `<AppShell>` and enforces route-level rights: `CUST_VIEW` (`/customers`, `/customers/:custno`), `SALES_VIEW` (`/sales`, `/reports/customer-sales`, `/reports/top-customers`, `/reports/product-revenue`), `PROD_VIEW` (`/products`), and `ADM_USER` (`/deleted-customers`, `/admin`).

---

## 6. Verification & Quality Gate Results

- **Unit & Integration Tests (`npm test` -> `vitest run`):**
  - **10 test files passed (10/10)**, **97 tests passed (97/97)**:
    - `src/__tests__/supabaseClient.test.js` (3 tests)
    - `src/__tests__/authService.test.js` (10 tests)
    - `src/__tests__/rightGate.test.jsx` (9 tests)
    - `src/__tests__/authContext.test.jsx` (6 tests)
    - `src/__tests__/scaffold.test.jsx` (2 tests)
    - `src/__tests__/authCallbackPage.test.jsx` (7 tests)
    - `src/__tests__/routing.test.jsx` (30 tests)
    - `src/__tests__/appShell.test.jsx` (12 tests)
    - `src/__tests__/loginPage.test.jsx` (11 tests)
    - `src/__tests__/registerPage.test.jsx` (7 tests)
- **Production Build (`npm run build` -> `vite build`):**
  - Passed with 0 errors (`95` modules transformed, outputting `dist/index.html`, `dist/assets/index-DK31VYyj.css`, and `dist/assets/index-CM4W18Uh.js`).
- **Code Hygiene Check:**
  - Zero `console.log` statements across `src/`.
  - Zero modifications to `src/` or `db/` in PR #18.
