# HOPE, Inc. Customer Management System (CMS) — User Manual

**Application:** HOPE, Inc. CMS  
**Version:** Sprint 3 Production Release (`1.0.0`)  
**Tech Stack:** Vite 6, React 18, React Router v6, Tailwind CSS v4, Supabase Auth & PostgreSQL (with Row Level Security)  
**Related References:** [Database ERD](erd.md) | [27-Case RBAC Matrix](rights_matrix_27.md) | [Final RLS Audit](final_rls_audit.md) | [Deployment Checklist](deployment_checklist.md)

---

## 1. System Overview

The **HOPE, Inc. Customer Management System (CMS)** is a role-based web application for managing customer master records, reviewing historical sales transactions and product pricing, generating revenue and customer analytics reports, and administering user accounts and granular module permissions.

### 1.1 Key Architecture & Integrity Guarantees

- **10-Table Normalized PostgreSQL Schema:**
  - **Domain Tables (5):** `customer` (82 seeded records), `sales` (124 seeded records), `product` (57 seeded records), `"salesDetail"` (313 seeded records), and `"priceHist"` (79 seeded records) — **655 canonical domain rows**.
  - **Rights & Auth Tables (5):** `"user"`, `"Module"`, `user_module`, `rights`, and `"UserModule_Rights"` (41 initial RBAC seed rows across 2 `SUPERADMIN` accounts, 4 modules, and 9 rights).
- **3 Read-Only PostgreSQL Analytical Views:**
  - `product_current_price` — resolves each product's latest effective unit price (`DISTINCT ON ("prodCode") ... ORDER BY "prodCode", "effDate" DESC`).
  - `customer_sales_summary` — aggregates `total_transactions`, `total_spend`, and `last_sale_date` per customer.
  - `product_revenue` — aggregates `total_quantity_sold` and `total_revenue` across all products.
- **Soft-Delete Only Policy:** No hard `DELETE FROM` or `TRUNCATE` operations exist anywhere in the application or database migrations. Deactivating a customer or user updates `record_status` to `'INACTIVE'` and logs an `Asia/Manila` audit `stamp`.
- **View-Only Financial Protection:** Sales headers (`sales`), sales line items (`"salesDetail"`), products (`product`), price history (`"priceHist"`), and all analytical reports are strictly read-only for **every** role (`USER`, `ADMIN`, and `SUPERADMIN`).
- **Defense-in-Depth Security:** Every user action is enforced both in the React UI (`ProtectedRoute`, `RightGate`, `Sidebar`, and `UserRightsContext`) and in PostgreSQL via Row Level Security (`10/10` tables enabled, `20` active policies, `0` `DELETE` policies).

### 1.2 Modules, Granular Rights & Route Map

| Module (`Module`) | Right Code (`rights`) | Right Name | Controlled Route(s) & UI Capabilities |
| :--- | :--- | :--- | :--- |
| **`Cust_Mod`** *(Customer Module)* | `CUST_VIEW` | View Customers | `/customers`, `/customers/:custno` — Customer directory and profile view |
| `Cust_Mod` | `CUST_ADD` | Add Customer | `Add Customer` button and creation modal on `/customers` |
| `Cust_Mod` | `CUST_EDIT` | Edit Customer | `Edit` action and edit modal on `/customers` and `/customers/:custno` |
| `Cust_Mod` | `CUST_DEL` | Soft Delete Customer | `Delete` action and confirmation modal (sets `record_status = 'INACTIVE'`) |
| **`Sales_Mod`** *(Sales Module)* | `SALES_VIEW` | View Sales | `/sales` — Read-only sales transaction log & customer sales history panel |
| `Sales_Mod` | `SD_VIEW` | View Sales Detail | `SalesDetailModal` line-item drill-down with effective historical pricing |
| **`Prod_Mod`** *(Product Module)* | `PROD_VIEW` | View Products | `/products` — Read-only product catalogue with current unit price |
| `Prod_Mod` | `PRICE_VIEW` | View Price History | `PriceHistoryModal` historical effective-date pricing timeline |
| **`Adm_Mod`** *(Admin Module)* | `ADM_USER` | Manage Users & Rights | `/admin` — Account activation/deactivation and 9-right RBAC toggles |

**Additional Application Routes:**
- `/login` — Email/Password and Google OAuth sign-in page
- `/register` — New user registration page (Email/Password or Google OAuth)
- `/auth/callback` — OAuth callback handler exchanging the Google session and validating account status
- `/deleted-customers` — Archived (`INACTIVE`) customer recovery console (restricted to `ADMIN` and `SUPERADMIN`)
- `/reports/customer-sales` — Customer Sales Summary report + CSV export
- `/reports/top-customers` — Top 10 Customers revenue leaderboard + CSV export
- `/reports/product-revenue` — Product Revenue Breakdown report + CSV export

---

## 2. Login, Registration & `INACTIVE` Account Approval Flow

All new self-registered accounts follow a secure **pending-approval** workflow. An account cannot access any CMS module until an authorized administrator activates it.

### 2.1 Registering with Email & Password (`/register`)

1. Navigate to `/register` (or click **Create an account** from `/login`).
2. Complete all required fields:
   - **First Name** (required, max `50` characters)
   - **Last Name** (required, max `50` characters)
   - **Username** (required, unique, max `50` characters)
   - **Email** (required, unique valid email, max `100` characters)
   - **Password** (required, minimum `6` characters)
3. Click **Create Account**.
4. **What happens automatically (`on_auth_user_created` database trigger):**
   - PostgreSQL `public.provision_new_user()` creates your profile in `"user"` with `user_type = 'USER'` and `record_status = 'INACTIVE'`, stamped with `ADD system YYYY-MM-DD HH:MM AM/PM` (`Asia/Manila` time).
   - Assigns all 4 module memberships in `user_module` (`Cust_Mod`, `Sales_Mod`, `Prod_Mod`, `Adm_Mod`).
   - Seeds 9 rows in `"UserModule_Rights"` with read-only defaults:
     - **Granted (`hasRight = 1`):** `CUST_VIEW`, `SALES_VIEW`, `SD_VIEW`, `PROD_VIEW`, `PRICE_VIEW`.
     - **Denied (`hasRight = 0`):** `CUST_ADD`, `CUST_EDIT`, `CUST_DEL`, `ADM_USER`.
5. A confirmation message informs you that your account is created and **pending administrator approval**.

### 2.2 Registering or Signing In with Google OAuth

1. On `/login` or `/register`, click **Sign in with Google** (or **Continue with Google**).
2. Authenticate with your Google account when prompted.
3. Google redirects back to `/auth/callback` (`AuthCallbackPage`), which displays a loading spinner while `exchangeOAuthSession()` verifies your Supabase session.
4. If this is your **first time** signing in with Google, `public.provision_new_user()` automatically creates your `"user"` record using your Google profile name/email with `user_type = 'USER'` and `record_status = 'INACTIVE'`.

### 2.3 The `INACTIVE` Account Approval Flow

1. Whenever a user signs in (Email/Password or Google OAuth), `AuthContext` queries `"user"` for the user's `record_status`.
2. If `record_status !== 'ACTIVE'`:
   - `AuthContext` immediately executes `supabase.auth.signOut()` so no inactive session remains active.
   - The browser redirects to `/login?error=inactive`.
   - `LoginPage` displays the **Account Pending Approval** banner explaining that an administrator must activate the account before access is granted.
3. **Administrator Activation:**
   - An active `ADMIN` or `SUPERADMIN` with `ADM_USER = 1` opens **Admin** (`/admin`).
   - Locates the newly registered user (`INACTIVE` badge) and clicks **Activate**.
   - The account's `record_status` updates to `'ACTIVE'` with an `ACTIVATE <admin_username> <timestamp>` audit stamp.
4. Once activated, the user can sign in normally and is routed to `/customers`.

### 2.4 Standard Sign-In (`/login`) & Sign-Out

1. Open `/login`.
2. Enter your registered **Email** and **Password** and click **Sign In**, or click **Sign in with Google**.
3. Upon successful verification (`record_status === 'ACTIVE'`), you are redirected to `/customers`.
4. The top **Navbar** displays your signed-in email and color-coded role badge (`USER`, `ADMIN`, or `SUPERADMIN`), along with the **Sign Out** button.
5. Click **Sign Out** at any time to end your session and return to `/login`.

---

## 3. Role-by-Role Walkthrough

### 3.1 Role Capability Comparison

| Capability | `USER` *(Default)* | `ADMIN` | `SUPERADMIN` |
| :--- | :--- | :--- | :--- |
| **Default Customer Rights** | `CUST_VIEW = 1` *(Add/Edit/Del = `0` unless granted)* | All 9 rights = `1` *(individually toggleable)* | All 9 rights = `1` *(runtime `isSuperAdmin` bypass)* |
| **`INACTIVE` Customer Visibility** | Hidden by UI & RLS (`ACTIVE` rows only) | Visible (`Active` / `Inactive` / `All` tabs) | Visible (`Active` / `Inactive` / `All` tabs) |
| **Customer `Status` & `Audit Stamp` Columns** | Hidden | Visible | Visible |
| **Deleted Customers (`/deleted-customers`)** | Blocked (redirects to `/customers`) | Full access + **Recover** button | Full access + **Recover** button |
| **Sales & Product Catalogue** | View-only *(zero mutation controls)* | View-only *(zero mutation controls)* | View-only *(zero mutation controls)* |
| **Analytical Reports & CSV Export** | View-only + CSV export | View-only + CSV export | View-only + CSV export |
| **Admin Console (`/admin`)** | Blocked unless `ADM_USER = 1` | Access when `ADM_USER = 1`; **cannot modify `SUPERADMIN`** | Full access across all users including `SUPERADMIN` |

---

### 3.2 `USER` Role Walkthrough

#### A. Customer Directory (`/customers`) & Customer Profile (`/customers/:custno`)
- **Viewing & Filtering:** Navigate to **Customers** in the sidebar. Search by customer code (`custno`) or name (`custname`), filter by payment terms (`All`, `COD`, `30D`, `45D`), and page through results.
- **Active-Only Isolation:** As a `USER`, only customers with `record_status = 'ACTIVE'` are visible. Soft-deleted (`INACTIVE`) records, status tabs, and the `Audit Stamp` column are hidden at both the UI and database RLS layers.
- **Customer Detail View:** Click any customer row or code (`custno`) to open `/customers/:custno`, showing full customer details (`custno`, `custname`, `address`, `payterm`) and the customer's read-only **Sales History Panel**.
- **Right-Gated CRUD (When Granted by Admin):**
  - **Add Customer (`CUST_ADD = 1`):** Click **Add Customer**, enter `custno` (max `5` chars), `custname` (max `20` chars), `address` (max `50` chars), and select `payterm` (`COD`, `30D`, or `45D`), then save.
  - **Edit Customer (`CUST_EDIT = 1`):** Click **Edit** on a row or detail page to update `custname`, `address`, or `payterm`.
  - **Soft Delete (`CUST_DEL = 1`):** Click **Delete** on a customer. A confirmation dialog asks *"Are you sure?"* displaying the customer's name. Confirming sets `record_status = 'INACTIVE'`; the customer immediately disappears from the `USER` directory while preserving all historical sales links.

#### B. Read-Only Sales & Product Catalogue Drilldowns
- **Sales Log (`/sales`):** View all sales transactions (`transNo`, `salesDate`, `custNo`, `empNo`). Search by transaction number, customer code, or employee code. Click **View Details** on any transaction (requires `SD_VIEW = 1`) to open `SalesDetailModal`, which displays:
  - Product code (`prodCode`) and description
  - Quantity ordered
  - Effective unit price resolved from `"priceHist"` (`effDate <= salesDate`, falling back to `product_current_price`)
  - Line-item subtotal and invoice grand total
- **Product Catalogue (`/products`):** View all products (`prodCode`, `description`, `unit` in `pc`/`ea`/`mtr`/`pkg`/`ltr`, and current price from `product_current_price`). Click **Price History** (requires `PRICE_VIEW = 1`) to open `PriceHistoryModal`, showing historical price changes ordered newest-first.
- **Zero Mutation Guarantee:** Neither `/sales`, `/products`, `SalesDetailModal`, nor `PriceHistoryModal` contains any Add, Edit, or Delete buttons.

#### C. Analytical Reports & CSV Export
Accessible from the **Reports** section of the sidebar (requiring at least one view right among `CUST_VIEW`, `SALES_VIEW`, or `PROD_VIEW`):
1. **Customer Sales Report (`/reports/customer-sales`):**
   - Displays summary KPI cards (**Total Customers**, **Total Transactions**, **Grand Total Spend**).
   - Search by `custno` or `custname`, sort columns ascending/descending, click a customer link to open `/customers/:custno`, or click **Export CSV** to download `customer-sales-report.csv`.
2. **Top Customers Report (`/reports/top-customers`):**
   - Displays the **Top 10** positive-spend customers ranked `#1` through `#10` with KPI cards (**Ranked Customers**, **Top Customer Spend**, **Combined Top Spend**), visual relative spend bars, customer profile links, and **Export CSV**.
3. **Product Revenue Report (`/reports/product-revenue`):**
   - Displays **Total Products**, **Total Units Sold**, and **Grand Total Revenue** KPIs, product search, sortable columns, PHP-formatted pricing (showing `—` if no price history exists), and **Export CSV**.

#### D. Restricted Routes for `USER`
- Navigating directly to `/deleted-customers` redirects back to `/customers`.
- Navigating directly to `/admin` (with `ADM_USER = 0`) displays a **403 Forbidden / Access Denied** screen with a link back to `/customers`.

---

### 3.3 `ADMIN` Role Walkthrough

`ADMIN` accounts include all `USER` capabilities plus administrative visibility, customer recovery, and user/rights management (when `ADM_USER = 1`).

#### A. Full Customer Visibility & Audit Stamps (`/customers`)
- Use the status filter tabs (**Active**, **Inactive**, **All**) to inspect both active and soft-deleted customers.
- View the **Status** badge (`ACTIVE` / `INACTIVE`) and **Audit Stamp** column (`ACTION username YYYY-MM-DD HH:MM AM/PM` in `Asia/Manila` time) on customer records.
- Individual CRUD buttons (`Add Customer`, `Edit`, `Delete`) remain gated by `CUST_ADD`, `CUST_EDIT`, and `CUST_DEL` rights.

#### B. Soft-Delete Recovery (`/deleted-customers` & `/customers/:custno`)
1. Open **Deleted Customers** from the **Administration** sidebar section (`/deleted-customers`).
2. Search archived (`INACTIVE`) customer records and inspect each record's `DELETE` audit stamp.
3. Click **Recover** on the target customer (or click **Restore** from `/customers/:custno`) and confirm.
4. The customer's `record_status` changes back to `'ACTIVE'` with a `RECOVER <admin_username> <timestamp>` stamp, and the record returns to the active directory immediately.

#### C. Read-Only Financial Integrity
- All sales transactions (`/sales`), sales detail drilldowns, product catalogue (`/products`), price histories, and all three analytical reports (`/reports/*`) remain strictly **View-Only** for `ADMIN` — zero mutation controls exist.

#### D. Admin User & 9-Right RBAC Management (`/admin`)
Requires `ADM_USER = 1`:
1. Open **Admin** (`/admin`) from the sidebar.
2. Review user summary metrics (total, active, inactive, role breakdown) and filter the user directory by name, username, email, or role.
3. **Activate / Deactivate Users:**
   - Click **Activate** on a pending `INACTIVE` user to allow sign-in (`record_status = 'ACTIVE'`).
   - Click **Deactivate** on an active user to revoke access (`record_status = 'INACTIVE'`). User accounts are never hard-deleted.
4. **Manage 9 Granular Rights (`UserRightsModal`):**
   - Click **Manage Rights** next to a user.
   - Toggle individual rights grouped across the 4 modules:
     - **Customer Module (`Cust_Mod`):** `CUST_VIEW`, `CUST_ADD`, `CUST_EDIT`, `CUST_DEL`
     - **Sales Module (`Sales_Mod`):** `SALES_VIEW`, `SD_VIEW`
     - **Product Module (`Prod_Mod`):** `PROD_VIEW`, `PRICE_VIEW`
     - **Admin Module (`Adm_Mod`):** `ADM_USER`
   - Each toggle persists immediately to `"UserModule_Rights"` in PostgreSQL (`hasRight = 1` or `0`).

#### E. `SUPERADMIN` Protection Rules for `ADMIN`
- On `/admin`, any row with `user_type = 'SUPERADMIN'` displays a **Protected** badge, and its **Activate/Deactivate** and **Manage Rights** controls are disabled/locked with the tooltip: **`SUPERADMIN accounts cannot be modified`**.
- Inside `UserRightsModal` (if opened in read-only inspection), all switches for a `SUPERADMIN` are locked with the protection notice.
- Even if attempted via API or direct SQL, both `adminService.js` and PostgreSQL RLS (`010_rls_admin_module.sql`) strictly reject any `UPDATE` or `INSERT` by an `ADMIN` targeting a `SUPERADMIN` account or attempting to escalate a user's `user_type` to `'SUPERADMIN'`.

---

### 3.4 `SUPERADMIN` Role Walkthrough

`SUPERADMIN` is the highest governance tier (e.g., seeded accounts `jcesperanza@neu.edu.ph` and `superadmin.test@hopeinc.com`):

- **Unrestricted Module & Right Access:** `UserRightsContext` sets `isSuperAdmin = true`, granting access to all 4 modules and all 9 rights across the UI (`Sidebar`, `RightGate`, and page actions), while database RLS grants full `SUPERADMIN` policies on `customer`, `"user"`, and `"UserModule_Rights"`.
- **Full User & Role Governance (`/admin`):** Unlike `ADMIN`, a `SUPERADMIN` can manage permissions and status across `USER`, `ADMIN`, and `SUPERADMIN` rows without restriction.
- **Customer CRUD & Recovery:** Full access to `/customers`, `/customers/:custno`, and `/deleted-customers` (including `Add`, `Edit`, `Soft Delete`, and `Recover`).
- **Financial View-Only Parity:** `SUPERADMIN` is still bound by the system's financial integrity rules — `/sales`, `/products`, and all `/reports/*` pages remain strictly read-only with zero add/edit/delete controls and `SELECT`-only PostgreSQL RLS policies.

---

## 4. Troubleshooting & FAQ

### Q1: I registered or signed in with Google, but I was sent back to `/login?error=inactive`. Why?
**Answer:** Every newly registered account (via Email/Password or Google OAuth) is provisioned by PostgreSQL with `record_status = 'INACTIVE'`. For security, `AuthContext` automatically signs out inactive accounts. Ask an active `ADMIN` or `SUPERADMIN` to open `/admin` and click **Activate** on your user row.

### Q2: Why do I see `403 Forbidden` / `Access Denied` when opening `/admin` or clicking a drill-down modal?
**Answer:** Your account lacks the required granular right in `"UserModule_Rights"` (for example, `ADM_USER` for `/admin`, `SD_VIEW` for `SalesDetailModal`, or `PRICE_VIEW` for `PriceHistoryModal`). An `ADMIN` or `SUPERADMIN` can grant the specific right from `/admin` -> **Manage Rights**.

### Q3: An Admin just granted me `CUST_ADD` (or another right), but I still do not see the button. What should I do?
**Answer:** `UserRightsContext` loads your rights when your session initializes or when `refreshRights()` runs. Refresh the browser page (`F5`) or sign out and sign back in so the client fetches the updated `"UserModule_Rights"` rows from Supabase.

### Q4: Why are there no Add, Edit, or Delete buttons on `/sales`, `/products`, or `/reports/*`?
**Answer:** By business and security contract, historical sales transactions (`sales`, `"salesDetail"`), products (`product`), price histories (`"priceHist"`), and analytical reports are **strictly view-only** across all roles—including `SUPERADMIN`. PostgreSQL RLS permits `SELECT` only on those 4 tables with zero write policies.

### Q5: I am logged in as an `ADMIN`. Why can't I deactivate or edit a `SUPERADMIN` account's rights?
**Answer:** `SUPERADMIN` accounts are protected at three layers (UI, `adminService.js`, and PostgreSQL RLS `010_rls_admin_module.sql`). An `ADMIN` cannot deactivate, modify, or change the rights of a `SUPERADMIN` (`'SUPERADMIN accounts cannot be modified'`), nor promote another user to `SUPERADMIN`.

### Q6: A customer was accidentally deleted. Is the data lost?
**Answer:** No. Deletions in HOPE, Inc. CMS are always **soft deletes** (`record_status = 'INACTIVE'`), never `DELETE FROM`. An `ADMIN` or `SUPERADMIN` can open **Deleted Customers** (`/deleted-customers`) or `/customers/:custno` and click **Recover** to restore the customer and preserve all linked sales history.

### Q7: Google OAuth login fails with a `redirect_uri_mismatch` or lands on a 404 page after deployment.
**Answer:** Verify that:
1. Google Cloud Console OAuth 2.0 credentials include `https://<your-project-ref>.supabase.co/auth/v1/callback` in **Authorized redirect URIs** and your Vercel domain in **Authorized JavaScript origins**.
2. Supabase Dashboard (`Authentication -> URL Configuration`) lists `https://<your-vercel-domain>.vercel.app/auth/callback` in **Additional Redirect URLs**.
3. `vercel.json` is deployed at the repository root so `/(.*)` rewrites to `/index.html`.

### Q8: Why do I get a 404 when refreshing `/customers` or `/reports/top-customers` in production?
**Answer:** Single-Page Applications require server-side fallback rewrites to `index.html`. Confirm `vercel.json` is present with `{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }` (see [Deployment Checklist](deployment_checklist.md)).

### Q9: How are currency and empty values formatted in CSV exports?
**Answer:** CSV files generated from `/reports/customer-sales`, `/reports/top-customers`, and `/reports/product-revenue` properly escape commas, quotes, and newlines via `reportExport.js` (`escapeCsvCell`). Products without a recorded price in `"priceHist"` display `—` in the UI table.
