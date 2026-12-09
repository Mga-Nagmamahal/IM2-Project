# HOPE, Inc. Customer Management System (CMS) — Defense Presentation Deck (12 Slides)

**Target Audience:** Capstone / IM2 Panel & Technical Reviewers  
**Project:** HOPE, Inc. CMS (`Mga-Nagmamahal/IM2-Project`)  
**Scope:** 51 PRs across 3 Sprints (`feat/* -> dev -> Release PR -> main`)

---

## Slide 1: Title & Team Roles

### HOPE, Inc. Customer Management System (CMS)
**Secure Role-Based Customer, Sales, Product & Analytics Platform**

- **Tech Stack:** Vite 6 + React 18 + React Router v6 + Tailwind CSS v4 + Supabase Auth & PostgreSQL (RLS) + Vitest / RTL
- **Delivery Scope:** 51 Pull Requests across 3 Sprints (`S1` Setup/Schema/Auth, `S2` CRUD/Views/RBAC, `S3` Admin/Reports/Deploy/QA)

| Team Role | Module Ownership | Branch Scope | Core Responsibilities |
| :--- | :--- | :--- | :--- |
| **P1 — Project Lead + DB Engineer** | **M1 + M3** | `feat/*`, `chore/*`, `db/*`, `fix/db-*` | Project scaffold, 10-table PostgreSQL schema, 10 SQL migrations, 3 analytical views, RLS architecture, service APIs, Vercel deployment |
| **P2 — Frontend Developer** | **M2** | `feat/ui-*`, `fix/ui-*` | Responsive `AppShell`, Login/Register/Callback, Customer CRUD modals, Read-Only Sales/Products, Admin UI, Reports & CSV export |
| **P3 — Rights & Auth Specialist** | **M4** | `feat/auth-*`, `feat/rights-*` | `AuthContext` login guard, Email + Google OAuth, `on_auth_user_created` trigger, `UserRightsContext`, `RightGate`, `SUPERADMIN` guard |
| **P4 — QA / Documentation Specialist** | **M5** | `test/*`, `docs/*` | Automated Vitest/RTL suites (27-case RBAC matrix, soft-delete, E2E acceptance), Sprint logs, User Manual, 12-Slide Defense Deck |

> **Speaker Notes:** Welcome the panel and introduce HOPE, Inc. CMS. Highlight that our 4-person team divided responsibilities cleanly across database/API engineering (M1+M3), frontend UI (M2), authentication and RBAC enforcement (M4), and automated QA/documentation (M5) over 51 structured PRs.

---

## Slide 2: Business Problem & Scope

### Why HOPE, Inc. Needed a Modernized CMS
Legacy `HopeDB` operations lacked centralized authentication, audit accountability, and row-level protection:

| Business Risk | CMS Solution Implemented |
| :--- | :--- |
| Uncontrolled access to customer & sales records | Supabase Auth (Email + Google OAuth) with mandatory `INACTIVE` admin approval |
| Accidental permanent deletion of customer history | **Zero hard deletes** — soft-delete lifecycle (`record_status = 'INACTIVE'`) + recovery console |
| All-or-nothing permissions across staff | **3-tier RBAC** (`USER`, `ADMIN`, `SUPERADMIN`) + **9 granular rights** across 4 modules |
| Risk of tampering with historical sales & pricing | **Strict view-only financial integrity** (`SELECT`-only RLS + zero mutation UI controls) |
| Manual, error-prone sales & revenue reporting | 3 PostgreSQL views (`security_invoker = true`) powering sortable reports + CSV export |

> **Speaker Notes:** Emphasize that HOPE, Inc. CMS solves both usability and data-governance problems. Instead of just building CRUD screens, we enforced database-level financial immutability, non-destructive soft deletes, and fine-grained permission control.

---

## Slide 3: System Architecture

### End-to-End Client, Auth & Database Flow

```mermaid
flowchart LR
    U["Browser (React 18 + Vite 6 + Tailwind v4)"] -->|HTTPS / Vercel SPA| R["React Router v6 + ProtectedRoute + RightGate"]
    R -->|VITE_SUPABASE_ANON_KEY Only| SB["Supabase JS Client (@supabase/supabase-js)"]
    SB -->|Email/Password & Google OAuth| AUTH["Supabase Auth (auth.users)"]
    AUTH -->|AFTER INSERT Trigger| TRG["provision_new_user() SECURITY DEFINER"]
    TRG -->|Seeds USER + INACTIVE + 9 Rights| PG["PostgreSQL (10 Tables + 3 Views)"]
    SB -->|JWT-Authenticated Queries| RLS["20 Row Level Security Policies"]
    RLS --> PG
```

- **Client Security:** Uses **only** `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` — zero `SUPABASE_SERVICE_ROLE_KEY` in client code.
- **SPA Routing:** `vercel.json` rewrites `/(.*)` to `/index.html` for refresh-safe deep links (`/customers/:custno`, `/auth/callback`, `/reports/*`).

> **Speaker Notes:** Walk through a request lifecycle from the browser through React Router guards (`ProtectedRoute` and `RightGate`) down to Supabase PostgreSQL. Note that client code never holds a service-role secret—every query relies on the user's JWT and PostgreSQL RLS.

---

## Slide 4: 10-Table Normalized ERD

### Exact 10-Table Contract (Zero Deviation) & 3 Analytical Views

```mermaid
erDiagram
    customer ||--o{ sales : "places (custNo)"
    sales ||--o{ salesDetail : "contains (transNo)"
    product ||--o{ salesDetail : "sold in (prodCode)"
    product ||--o{ priceHist : "priced by (prodCode)"
    user ||--o{ user_module : "assigned"
    Module ||--o{ user_module : "maps"
    Module ||--o{ rights : "defines"
    user ||--o{ UserModule_Rights : "holds"
    Module ||--o{ UserModule_Rights : "scopes"
    rights ||--o{ UserModule_Rights : "evaluated in"
```

- **5 Domain Tables (`655` Canonical `HopeDB_audit.sql` Rows):** `customer` (`82`), `sales` (`124`), `product` (`57`), `"salesDetail"` (`313`), `"priceHist"` (`79`).
- **5 Auth & RBAC Tables (`41` Seeded Rows):** `"user"` (`2` `SUPERADMIN`), `"Module"` (`4`), `user_module` (`8`), `rights` (`9`), `"UserModule_Rights"` (`18`).
- **3 Read-Only SQL Views (`security_invoker = true`):** `product_current_price`, `customer_sales_summary`, `product_revenue`.
- **PostgreSQL Hygiene:** Reserved/mixed-case identifiers (`"user"`, `"salesDetail"`, `"priceHist"`, `"Module"`, `"UserModule_Rights"`) are consistently double-quoted across all 10 migrations (`001`–`010`).

> **Speaker Notes:** Point out that our schema maintains exact parity with the 10-table specification (`696` total seeded rows, `11` foreign keys). Also note the reconciliation against `HopeDB_audit.sql` (`57` products, `313` sales details) verified by `003_verify_seed.sql`.

---

## Slide 5: 3-Tier RBAC & 9 Granular Rights

### 27-Case Permission Matrix (`3 Roles × 9 Rights`)

| Module | Rights (`rights`) | `USER` Default | `ADMIN` Default | `SUPERADMIN` |
| :--- | :--- | :---: | :---: | :---: |
| **`Cust_Mod`** | `CUST_VIEW` | `1` | `1` *(toggleable)* | `1` *(bypass)* |
| **`Cust_Mod`** | `CUST_ADD`, `CUST_EDIT`, `CUST_DEL` | `0` *(toggleable)* | `1` *(toggleable)* | `1` *(bypass)* |
| **`Sales_Mod`** | `SALES_VIEW`, `SD_VIEW` | `1` | `1` *(toggleable)* | `1` *(bypass)* |
| **`Prod_Mod`** | `PROD_VIEW`, `PRICE_VIEW` | `1` | `1` *(toggleable)* | `1` *(bypass)* |
| **`Adm_Mod`** | `ADM_USER` | `0` *(toggleable)* | `1` *(toggleable)* | `1` *(bypass)* |

- **Auto-Provisioning (`004_provision_new_user.sql`):** New Email or Google signups start as `USER` with `record_status = 'INACTIVE'` (`AuthContext` signs them out and redirects to `/login?error=inactive` until activated).
- **Multi-Layer UI Gating:** `UserRightsContext` + `RightGate` (`403 Access Denied`) + `ProtectedRoute` (`allowedRoles`) + dynamic `Sidebar` + action-level button guards.

> **Speaker Notes:** Explain how all 27 combinations of roles and rights are explicitly documented in `docs/rights_matrix_27.md` and tested automatically. Even an `ADMIN` respects individual `"UserModule_Rights"` toggles, whereas `SUPERADMIN` has an explicit runtime bypass.

---

## Slide 6: Database RLS & `SUPERADMIN` Protection

### PostgreSQL Row Level Security (`10/10` Tables, `20` Policies, `0` `DELETE` Policies)

- **Recursion-Safe Helpers (`42P17` Prevention):** All 4 `SECURITY DEFINER` functions (`provision_new_user`, `get_my_user_type`, `has_right`, `is_target_superadmin`) enforce `SET search_path = ''` with fully qualified `public.*` names.
- **Policy Breakdown (`docs/final_rls_audit.md`):**
  - `customer`: `5` policies (`SELECT` active for `USER` / all for `ADMIN+`, `INSERT` via `CUST_ADD`, `UPDATE` edit via `CUST_EDIT`, `UPDATE` soft-delete/recover).
  - `sales`, `"salesDetail"`, `product`, `"priceHist"`: `1 SELECT` policy each (`0` write policies).
  - `"user"` (`3` policies) & `"UserModule_Rights"` (`5` policies): `ADMIN` can manage non-`SUPERADMIN` rows only; `"Module"`, `rights`, and `user_module` are `SELECT`-only.

#### 3-Layer `SUPERADMIN` Protection Guard
1. **UI Layer (`AdminPage.jsx` & `UserRightsModal.jsx`):** `SUPERADMIN` rows show a `Protected` badge, disabled buttons, and tooltip `'SUPERADMIN accounts cannot be modified'`.
2. **Service Layer (`adminService.js`):** `assertTargetNotSuperadmin()` blocks non-`SUPERADMIN` mutations before network calls.
3. **Database Layer (`010_rls_admin_module.sql`):** `USING` + `WITH CHECK` reject any `ADMIN` write targeting `user_type = 'SUPERADMIN'` or attempting privilege escalation.

> **Speaker Notes:** Highlight that UI disabling alone is never real security. Even if someone crafts a raw Supabase REST call with an `ADMIN` JWT, PostgreSQL RLS (`010_rls_admin_module.sql`) rejects any modification to a `SUPERADMIN` row or its rights.

---

## Slide 7: View-Only Financial Integrity

### Immutable Historical Sales, Line Items, Products & Prices

- **Schema Design:** `sales`, `"salesDetail"`, `product`, and `"priceHist"` intentionally have **no** `record_status` and **no** `stamp` columns.
- **Database Enforcement (`006_rls_view_only.sql`):**
  - `SELECT` policy for `authenticated` users only.
  - **Zero** `INSERT`, `UPDATE`, or `DELETE` policies — any client mutation attempt fails at PostgreSQL with RLS `42501`.
- **UI Enforcement:** `SalesPage`, `SalesHistoryPanel`, `SalesDetailModal`, `ProductCataloguePage`, `PriceHistoryModal`, and all 3 `/reports/*` pages contain **zero** add, edit, or delete buttons—not even hidden conditional markup—for all 3 roles including `SUPERADMIN`.
- **Historical Price Accuracy:** `SalesDetailModal` and `customer_sales_summary` resolve each line item's unit price from `"priceHist"` using `effDate <= salesDate` (falling back to `product_current_price`) so historical invoices never shift when catalog prices change.

> **Speaker Notes:** Emphasize that financial integrity applies equally to everyone, including `SUPERADMIN`. Historical sales and pricing data remain tamper-proof across the database, services, and React DOM.

---

## Slide 8: Soft-Delete Audit & Recovery

### Non-Destructive Lifecycle Across All Migrations & Services

- **Zero `DELETE FROM` / `TRUNCATE` Invariant:** Verified across all 10 SQL migrations (`001`–`010`), all service files, and all UI components.
- **Manila-Time Audit Stamps (`src/utils/stamp.js`):**
  - Every `ADD`, `EDIT`, `DELETE`, `RECOVER`, `ACTIVATE`, and `DEACTIVATE` operation writes `ACTION username YYYY-MM-DD HH:MM AM/PM` in `Asia/Manila` timezone (clamped to `60` chars).
- **Role-Scoped Visibility & Recovery:**
  - **Soft Delete (`CUST_DEL = 1`):** Confirmation modal (`'Are you sure?'` with customer name) updates `record_status = 'INACTIVE'`.
  - **`USER` View:** `INACTIVE` rows vanish immediately (blocked by both `CustomerListPage` and `customer_select_user_active` RLS; `/deleted-customers` redirects to `/customers`).
  - **`ADMIN` / `SUPERADMIN` View:** Can inspect `INACTIVE` rows + `Audit Stamp` on `/customers` and restore records to `ACTIVE` via `/deleted-customers` or `/customers/:custno`.

> **Speaker Notes:** Explain why soft deletes matter for relational integrity: because `sales` references `customer(custno)`, hard-deleting a customer would either fail FK checks or orphan financial history. Soft deletes preserve 100% of sales history while cleanly hiding inactive records from standard users.

---

## Slide 9: Live Module Walkthrough — Customer & Sales

### Demonstration Flow (Part 1: Core Operations)

1. **Auth & Approval Guard (`/register` -> `/login?error=inactive` -> `/customers`):**
   - Show newly registered account blocked by `AuthContext` until activated.
2. **Customer Directory (`/customers`):**
   - Search by code/name, filter by `payterm` (`COD`, `30D`, `45D`), demonstrate right-gated **Add Customer**, **Edit**, and **Soft Delete** (`'Are you sure?'` modal).
3. **Deleted Customers Recovery (`/deleted-customers`):**
   - Switch to `ADMIN`/`SUPERADMIN`, inspect `DELETE` audit stamp, click **Recover**, confirm record returns to `ACTIVE` with `RECOVER` stamp.
4. **Customer Profile & Sales Drill-Down (`/customers/:custno` & `/sales`):**
   - Open `SalesHistoryPanel` and click **View Details** (`SalesDetailModal`) to show product descriptions, quantities, effective `priceHist` unit prices, subtotals, and invoice grand total.
5. **Product Catalogue (`/products`):**
   - View current prices from `product_current_price` and open `PriceHistoryModal` (newest-first, zero mutation buttons).

> **Speaker Notes:** Use this slide as the live demo script for Part 1. Keep transitions crisp: show a `USER` losing visibility after soft-delete, an `ADMIN` recovering that customer, and then drill into a sales invoice and product price timeline to prove view-only integrity.

---

## Slide 10: Live Module Walkthrough — Reports & Admin

### Demonstration Flow (Part 2: Analytics & Governance)

1. **Customer Sales Summary (`/reports/customer-sales`):**
   - Inspect **Total Customers**, **Total Transactions**, **Grand Total Spend** KPIs, sort columns, drill down to `/customers/:custno`, and trigger **Export CSV**.
2. **Top Customers Leaderboard (`/reports/top-customers`):**
   - Showcase Top 10 positive-spend customers (`#1`–`#10`), relative spend progress bars, and CSV export.
3. **Product Revenue Report (`/reports/product-revenue`):**
   - Review `Total Units Sold`, `Grand Total Revenue` (`product_revenue` view), null-safe price formatting (`—`), and CSV export.
4. **Admin Console (`/admin`) & Granular 9-Right Toggling (`UserRightsModal`):**
   - Activate a pending `INACTIVE` user, toggle a right (e.g., `CUST_ADD`) on a `USER` account and observe immediate UI unlock upon refresh.
   - Show `SUPERADMIN` row locked for `ADMIN` (`Protected` badge + `'SUPERADMIN accounts cannot be modified'` tooltip).

> **Speaker Notes:** In Part 2 of the live demo, highlight both executive visibility (the 3 reports + CSV export) and live RBAC governance. Toggling `CUST_ADD` on `/admin` and watching the `Add Customer` button appear for that user proves end-to-end database-backed rights enforcement.

---

## Slide 11: Automated Vitest & Security Verification

### Passing Quality Gates & Static Security Audit

| Verification Check | Result | Coverage Details |
| :--- | :---: | :--- |
| **Vitest Unit / Integration / E2E Suite (`npx vitest run`)** | **PASS (100%)** | **35 test files / 411 tests passed**, 0 failures, exit code `0` |
| **Production Bundle (`npm run build`)** | **PASS** | `vite build` succeeded (`111` modules transformed -> `dist/`) |
| **27-Case RBAC Matrix (`rights27Cases.test.jsx`)** | **PASS (27/27)** | All `3 roles × 9 rights` verified across UI & service guards |
| **Sprint 3 E2E Acceptance (`sprint3E2eAcceptance.test.jsx`)** | **PASS (12/12)** | 3 reports, view-only parity, 8-route smoke tests across all 3 roles |
| **RLS Security Audit (`docs/final_rls_audit.md`)** | **PASS** | `10/10` tables RLS-enabled, `20` policies, `0` `DELETE` policies, `4/4` `SECURITY DEFINER SET search_path = ''` |
| **Code & Secret Hygiene** | **PASS** | `0` `DELETE FROM`/`TRUNCATE` in migrations, `0` `console.log` in `src/`, `0` `SUPABASE_SERVICE_ROLE_KEY` |

> **Speaker Notes:** Emphasize that quality was verified continuously across Sprints 1, 2, and 3—growing from 97 tests in Sprint 1, to 267 tests in Sprint 2, to 411 passing tests across 35 suites in Sprint 3 alongside a formal RLS audit.

---

## Slide 12: Deployment, Future Enhancements & Q&A

### Production Release Workflow & Roadmap

- **Guarded Git & Release Flow:** `feature/* -> dev -> Release PR -> main` with branch protection, `.github/pull_request_template.md`, and required passing checks (`npx vitest run`, `npm run build`).
- **Production Stack (`docs/deployment_checklist.md`):**
  - **Supabase:** Migrations `001`–`010` applied in order + automated backups + `/auth/callback` Google OAuth redirect URIs.
  - **Vercel:** Vite static output (`dist/`) + `vercel.json` SPA rewrite + `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` env vars.

#### Future Enhancements
- Date-range filtering and PDF report generation alongside CSV export.
- Multi-currency localization and customer credit-limit tracking.
- Dedicated audit-log history viewer aggregating user & customer `stamp` events.

### Thank You — Questions & Live Defense Demo Ready!

> **Speaker Notes:** Conclude by summarizing our deployment readiness (`dev -> main` Release PR, Vercel SPA config, and Supabase backup checklist) and invite the panel's questions or live test scenarios.
