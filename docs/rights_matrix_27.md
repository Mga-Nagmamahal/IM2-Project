# HOPE, Inc. CMS — 27-Case RBAC Rights Matrix

**Work Item:** PR #36 (`SPEC.md` Item #35 — `[P4 | M5 PR-01]`)  
**Branch:** `test/sprint2-rights-27-cases`  
**Scope:** 3 Roles (`USER`, `ADMIN`, `SUPERADMIN`) × 9 Rights across 4 Modules = **27 Explicit Cases**  
**Automated Verification Suite:** `src/__tests__/rights27Cases.test.jsx`  
**Contract Reference:** `src/constants/cmsContract.js`, `db/migrations/002_rights_seed.sql`, `db/migrations/004_provision_new_user.sql`, `db/migrations/005_rls_customer.sql`, `db/migrations/006_rls_view_only.sql`

---

## 1. Module-to-Rights Overview

| Module Code | Module Name | Right Code | Right Name | Primary UI Surface |
| :--- | :--- | :--- | :--- | :--- |
| `Cust_Mod` | Customer Module | `CUST_VIEW` | View Customers | `Sidebar` (`/customers`), `App.jsx` (`/customers`, `/customers/:custno`), `CustomerListPage`, `CustomerDetailPage` |
| `Cust_Mod` | Customer Module | `CUST_ADD` | Add Customer | `CustomerListPage` (`Add Customer` button + `?action=add` modal guard) |
| `Cust_Mod` | Customer Module | `CUST_EDIT` | Edit Customer | `CustomerListPage` & `CustomerDetailPage` (`Edit` button + `?action=edit` modal guard) |
| `Cust_Mod` | Customer Module | `CUST_DEL` | Soft Delete Customer | `CustomerListPage` & `CustomerDetailPage` (`Delete` button + `?action=delete` soft-delete confirm guard) |
| `Sales_Mod` | Sales Module | `SALES_VIEW` | View Sales | `Sidebar` (`/sales`), `App.jsx` (`/sales`, `/reports/*`), `SalesPage`, `SalesHistoryPanel` |
| `Sales_Mod` | Sales Module | `SD_VIEW` | View Sales Detail | `RightGate` (`RIGHTS.SD_VIEW`) protecting sales line-item detail drill-down (`SalesDetailModal`) |
| `Prod_Mod` | Product Module | `PROD_VIEW` | View Products | `Sidebar` (`/products`), `App.jsx` (`/products`), `ProductCataloguePage` |
| `Prod_Mod` | Product Module | `PRICE_VIEW` | View Price History | `RightGate` (`RIGHTS.PRICE_VIEW`) protecting historical price drill-down (`PriceHistoryModal`) |
| `Adm_Mod` | Admin Module | `ADM_USER` | Manage Users & Rights | `Sidebar` (`/admin`), `App.jsx` (`/admin`), `AdminPage` / `UserManagementPage`, restore/admin gating |

---

## 2. Provisioning, Bypass & Status Guard Rules

1. **New `USER` Provisioning (`db/migrations/004_provision_new_user.sql`):**
   - `public.provision_new_user()` fires `AFTER INSERT ON auth.users` (`SECURITY DEFINER SET search_path = ''`).
   - Inserts `"user"` with `user_type = 'USER'` and `record_status = 'INACTIVE'`, all 4 `user_module` rows, and all 9 `"UserModule_Rights"` rows:
     - **Granted (`hasRight = 1`):** `CUST_VIEW`, `SALES_VIEW`, `SD_VIEW`, `PROD_VIEW`, `PRICE_VIEW` (5 view rights).
     - **Denied (`hasRight = 0`):** `CUST_ADD`, `CUST_EDIT`, `CUST_DEL`, `ADM_USER` (4 write/admin rights).
2. **`ADMIN` Role Defaults & Granular Toggles:**
   - Promoted `ADMIN` accounts are provisioned with all 9 rights (`hasRight = 1`) as default, while every individual right remains toggleable in `"UserModule_Rights"` (`hasRight IN (0, 1)`). When a right is toggled to `0`, `UserRightsContext.hasRight()`, `RightGate`, `Sidebar`, and page action controls deny access for that right.
   - `ADMIN` also unlocks role-gated visibility for `Deleted Customers` (`/deleted-customers` via `ProtectedRoute` `allowedRoles`) and customer `Status` / `Audit Stamp` columns.
3. **`SUPERADMIN` Seed & UI Bypass (`db/migrations/002_rights_seed.sql` & `src/context/UserRightsContext.jsx`):**
   - Seeded `SUPERADMIN` accounts (`jcesperanza@neu.edu.ph`, `superadmin.test@hopeinc.com`) receive `record_status = 'ACTIVE'`, all 4 `user_module` rows, and all 9 `"UserModule_Rights"` rows with `hasRight = 1`.
   - At runtime, `UserRightsContext` sets `isSuperAdmin = profile?.user_type === 'SUPERADMIN'`, so `hasRight(rightCode)`, `RightGate`, and `Sidebar` always evaluate to `true` even if explicit `"UserModule_Rights"` rows are `0`.
4. **`INACTIVE` Account Guard (`AuthContext`, `ProtectedRoute`, `UserRightsContext`, `Sidebar`, DB Helpers):**
   - Users with `record_status = 'INACTIVE'` are signed out by `AuthContext`, blocked by `ProtectedRoute`, zeroed out by `UserRightsContext`, stripped of links in `Sidebar`, and return `NULL`/`FALSE` from DB `get_my_user_type()` and `has_right(text)`.
5. **View-Only & Non-Destructive Invariants:**
   - `sales`, `"salesDetail"`, `product`, and `"priceHist"` have `SELECT`-only RLS (`006_rls_view_only.sql`) and zero mutation buttons in UI.
   - `ADM_USER` DB-level RLS on `"user"` and `"UserModule_Rights"` (including `SUPERADMIN` write protection) is enforced by Sprint 3 migration `010_rls_admin_module.sql`.

---

## 3. Full 27-Case RBAC Matrix

| Case # | Role | Right Code | Module Code | Default Provisioned Value | Granted Value Behavior | UI & DB Enforcement Layer | Vitest Status |
| :---: | :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| **1** | `USER` | `CUST_VIEW` | `Cust_Mod` | `1` | `hasRight=1`: `hasRight()` is `true`, `Customers` link visible in `Sidebar`, `/customers` renders active rows only (`INACTIVE` filtered out). `hasRight=0`: `Customers` link hidden, `/customers` renders `403 Forbidden` (`Access Denied`). | **UI:** `UserRightsContext`, `Sidebar`, `App.jsx` (`RightGate`), `CustomerListPage` (hides `INACTIVE` & `stamp`). **DB:** `004_provision_new_user.sql` (`1`), `005_rls_customer.sql` (`customer_select_user_active` using `get_my_user_type() = 'USER' AND has_right('CUST_VIEW') AND record_status = 'ACTIVE'`). | `PASS` (`rights27Cases.test.jsx` Case #1) |
| **2** | `USER` | `CUST_ADD` | `Cust_Mod` | `0` | `hasRight=0`: `hasRight()` is `false`, `RightGate` denies, `Add Customer` button hidden, `?action=add` blocked. `hasRight=1`: `Add Customer` button rendered and `?action=add` opens modal. | **UI:** `UserRightsContext`, `RightGate`, `CustomerListPage` (`canAdd`). **DB:** `004_provision_new_user.sql` (`0`), `005_rls_customer.sql` (`customer_insert_with_cust_add` checking `has_right('CUST_ADD') AND record_status = 'ACTIVE'`). | `PASS` (`rights27Cases.test.jsx` Case #2) |
| **3** | `USER` | `CUST_EDIT` | `Cust_Mod` | `0` | `hasRight=0`: `hasRight()` is `false`, `RightGate` denies, `Edit` row button hidden, `?action=edit` blocked. `hasRight=1`: `Edit` button rendered and modal allowed. | **UI:** `UserRightsContext`, `RightGate`, `CustomerListPage` & `CustomerDetailPage` (`canEdit`). **DB:** `004_provision_new_user.sql` (`0`), `005_rls_customer.sql` (`customer_update_edit_with_cust_edit` checking `has_right('CUST_EDIT') AND record_status = 'ACTIVE'`). | `PASS` (`rights27Cases.test.jsx` Case #3) |
| **4** | `USER` | `CUST_DEL` | `Cust_Mod` | `0` | `hasRight=0`: `hasRight()` is `false`, `RightGate` denies, `Delete` row button hidden, `?action=delete` blocked. `hasRight=1`: `Delete` button rendered for soft-delete (`record_status = 'INACTIVE'`). | **UI:** `UserRightsContext`, `RightGate`, `CustomerListPage` & `CustomerDetailPage` (`canDelete`). **DB:** `004_provision_new_user.sql` (`0`), `005_rls_customer.sql` (`customer_update_status_del_or_recover` soft-deactivate via `has_right('CUST_DEL')`; zero `DELETE FROM`). | `PASS` (`rights27Cases.test.jsx` Case #4) |
| **5** | `USER` | `SALES_VIEW` | `Sales_Mod` | `1` | `hasRight=1`: `hasRight()` is `true`, `Sales` link visible in `Sidebar`, `/sales` renders read-only `SalesPage`. `hasRight=0`: `Sales` link hidden, `/sales` renders `403 Forbidden`. | **UI:** `UserRightsContext`, `Sidebar`, `App.jsx` (`RightGate`), `SalesPage` (view-only), `CustomerDetailPage` (`SalesHistoryPanel`). **DB:** `004_provision_new_user.sql` (`1`), `006_rls_view_only.sql` (`sales_select_authenticated`, `SELECT`-only). | `PASS` (`rights27Cases.test.jsx` Case #5) |
| **6** | `USER` | `SD_VIEW` | `Sales_Mod` | `1` | `hasRight=1`: `hasRight()` is `true`, `RightGate` renders sales detail content. `hasRight=0`: `hasRight()` is `false`, `RightGate` blocks with `403 Forbidden` (`Access Denied`). | **UI:** `UserRightsContext`, `RightGate` (`RIGHTS.SD_VIEW`), `SalesDetailModal` (view-only). **DB:** `004_provision_new_user.sql` (`1`), `006_rls_view_only.sql` (`sales_detail_select_authenticated`, `SELECT`-only on `"salesDetail"`). | `PASS` (`rights27Cases.test.jsx` Case #6) |
| **7** | `USER` | `PROD_VIEW` | `Prod_Mod` | `1` | `hasRight=1`: `hasRight()` is `true`, `Products` link visible in `Sidebar`, `/products` renders read-only `ProductCataloguePage`. `hasRight=0`: `Products` link hidden, `/products` renders `403 Forbidden`. | **UI:** `UserRightsContext`, `Sidebar`, `App.jsx` (`RightGate`), `ProductCataloguePage` (view-only). **DB:** `004_provision_new_user.sql` (`1`), `006_rls_view_only.sql` (`product_select_authenticated`, `SELECT`-only). | `PASS` (`rights27Cases.test.jsx` Case #7) |
| **8** | `USER` | `PRICE_VIEW` | `Prod_Mod` | `1` | `hasRight=1`: `hasRight()` is `true`, `RightGate` renders price history content. `hasRight=0`: `hasRight()` is `false`, `RightGate` blocks with `403 Forbidden`. | **UI:** `UserRightsContext`, `RightGate` (`RIGHTS.PRICE_VIEW`), `PriceHistoryModal` (view-only). **DB:** `004_provision_new_user.sql` (`1`), `006_rls_view_only.sql` (`price_hist_select_authenticated`, `SELECT`-only on `"priceHist"`). | `PASS` (`rights27Cases.test.jsx` Case #8) |
| **9** | `USER` | `ADM_USER` | `Adm_Mod` | `0` | `hasRight=0`: `hasRight()` is `false`, `Admin` & `Deleted Customers` links hidden in `Sidebar`, `/admin` renders `403 Forbidden`. `hasRight=1`: `hasRight()` & `Admin` route enabled while `Deleted Customers` remains blocked for `USER`. | **UI:** `UserRightsContext`, `RightGate`, `Sidebar`, `App.jsx` (`RightGate` on `/admin`; `ProtectedRoute` `allowedRoles` on `/deleted-customers`). **DB:** `004_provision_new_user.sql` (`0`), Sprint 3 `010_rls_admin_module.sql` (role + `SUPERADMIN` guard). | `PASS` (`rights27Cases.test.jsx` Case #9) |
| **10** | `ADMIN` | `CUST_VIEW` | `Cust_Mod` | `1` | `hasRight=1`: `hasRight()` is `true`, `Customers` link visible, `/customers` renders `CustomerListPage` with `Status`, `Audit Stamp`, and `INACTIVE` visibility. `hasRight=0`: `Customers` link hidden, `/customers` renders `403 Forbidden`. | **UI:** `UserRightsContext`, `Sidebar`, `App.jsx` (`RightGate`), `CustomerListPage` (shows `Status` + `Audit Stamp`). **DB:** `005_rls_customer.sql` (`customer_select_admin_all` using `get_my_user_type() IN ('ADMIN','SUPERADMIN') AND has_right('CUST_VIEW')`). | `PASS` (`rights27Cases.test.jsx` Case #10) |
| **11** | `ADMIN` | `CUST_ADD` | `Cust_Mod` | `1` | `hasRight=1`: `Add Customer` button visible alongside `Audit Stamp` column. `hasRight=0`: `Add Customer` button hidden even for `ADMIN`, `RightGate` denies. | **UI:** `UserRightsContext`, `RightGate`, `CustomerListPage` (`canAdd`). **DB:** `005_rls_customer.sql` (`customer_insert_with_cust_add` checking `has_right('CUST_ADD')`). | `PASS` (`rights27Cases.test.jsx` Case #11) |
| **12** | `ADMIN` | `CUST_EDIT` | `Cust_Mod` | `1` | `hasRight=1`: `Edit` row action visible. `hasRight=0`: `Edit` button hidden even for `ADMIN`, `RightGate` denies. | **UI:** `UserRightsContext`, `RightGate`, `CustomerListPage` & `CustomerDetailPage` (`canEdit`). **DB:** `005_rls_customer.sql` (`customer_update_edit_with_cust_edit` checking `has_right('CUST_EDIT')`). | `PASS` (`rights27Cases.test.jsx` Case #12) |
| **13** | `ADMIN` | `CUST_DEL` | `Cust_Mod` | `1` | `hasRight=1`: `Delete` row action visible for soft-delete. `hasRight=0`: `Delete` button hidden even for `ADMIN`, `RightGate` denies. | **UI:** `UserRightsContext`, `RightGate`, `CustomerListPage` & `CustomerDetailPage` (`canDelete`). **DB:** `005_rls_customer.sql` (`customer_update_status_del_or_recover` checking `has_right('CUST_DEL')`). | `PASS` (`rights27Cases.test.jsx` Case #13) |
| **14** | `ADMIN` | `SALES_VIEW` | `Sales_Mod` | `1` | `hasRight=1`: `Sales` link visible and `/sales` renders read-only `SalesPage`. `hasRight=0`: `Sales` link hidden and `/sales` renders `403 Forbidden`. | **UI:** `UserRightsContext`, `Sidebar`, `App.jsx` (`RightGate`), `SalesPage`. **DB:** `006_rls_view_only.sql` (`sales_select_authenticated`, `SELECT`-only). | `PASS` (`rights27Cases.test.jsx` Case #14) |
| **15** | `ADMIN` | `SD_VIEW` | `Sales_Mod` | `1` | `hasRight=1`: `RightGate` renders sales detail content. `hasRight=0`: `RightGate` blocks with `403 Forbidden`. | **UI:** `UserRightsContext`, `RightGate` (`RIGHTS.SD_VIEW`), `SalesDetailModal`. **DB:** `006_rls_view_only.sql` (`sales_detail_select_authenticated`, `SELECT`-only). | `PASS` (`rights27Cases.test.jsx` Case #15) |
| **16** | `ADMIN` | `PROD_VIEW` | `Prod_Mod` | `1` | `hasRight=1`: `Products` link visible and `/products` renders read-only `ProductCataloguePage`. `hasRight=0`: `Products` link hidden and `/products` renders `403 Forbidden`. | **UI:** `UserRightsContext`, `Sidebar`, `App.jsx` (`RightGate`), `ProductCataloguePage`. **DB:** `006_rls_view_only.sql` (`product_select_authenticated`, `SELECT`-only). | `PASS` (`rights27Cases.test.jsx` Case #16) |
| **17** | `ADMIN` | `PRICE_VIEW` | `Prod_Mod` | `1` | `hasRight=1`: `RightGate` renders price history content. `hasRight=0`: `RightGate` blocks with `403 Forbidden`. | **UI:** `UserRightsContext`, `RightGate` (`RIGHTS.PRICE_VIEW`), `PriceHistoryModal`. **DB:** `006_rls_view_only.sql` (`price_hist_select_authenticated`, `SELECT`-only). | `PASS` (`rights27Cases.test.jsx` Case #17) |
| **18** | `ADMIN` | `ADM_USER` | `Adm_Mod` | `1` | `hasRight=1`: `Admin` & `Deleted Customers` links visible in `Sidebar`, `/admin` renders `AdminPage`. `hasRight=0`: `Deleted Customers` remains visible (role-gated) while `Admin` link is hidden and `/admin` renders `403 Forbidden`. | **UI:** `UserRightsContext`, `Sidebar`, `App.jsx` (`RightGate` on `/admin`; `ProtectedRoute` `allowedRoles` on `/deleted-customers`). **DB:** Sprint 3 `010_rls_admin_module.sql` (blocks `ADMIN` updates targeting `SUPERADMIN`). | `PASS` (`rights27Cases.test.jsx` Case #18) |
| **19** | `SUPERADMIN` | `CUST_VIEW` | `Cust_Mod` | `1` | Always `true` (`isSuperAdmin` bypass): `Customers` link visible, `/customers` renders active/inactive directory with `Audit Stamp` even if row `hasRight=0`. | **UI:** `UserRightsContext` (`isSuperAdmin` bypass), `RightGate`, `Sidebar`, `App.jsx`, `CustomerListPage`. **DB:** `002_rights_seed.sql` (`hasRight=1`), `005_rls_customer.sql` (`customer_select_admin_all`). | `PASS` (`rights27Cases.test.jsx` Case #19) |
| **20** | `SUPERADMIN` | `CUST_ADD` | `Cust_Mod` | `1` | Always `true` (`isSuperAdmin` bypass): `Add Customer` button rendered even if row `hasRight=0`. | **UI:** `UserRightsContext` (`isSuperAdmin` bypass), `RightGate`, `CustomerListPage`. **DB:** `002_rights_seed.sql` (`hasRight=1`), `005_rls_customer.sql` (`customer_insert_with_cust_add`). | `PASS` (`rights27Cases.test.jsx` Case #20) |
| **21** | `SUPERADMIN` | `CUST_EDIT` | `Cust_Mod` | `1` | Always `true` (`isSuperAdmin` bypass): `Edit` button rendered even if row `hasRight=0`. | **UI:** `UserRightsContext` (`isSuperAdmin` bypass), `RightGate`, `CustomerListPage` & `CustomerDetailPage`. **DB:** `002_rights_seed.sql` (`hasRight=1`), `005_rls_customer.sql` (`customer_update_edit_with_cust_edit`). | `PASS` (`rights27Cases.test.jsx` Case #21) |
| **22** | `SUPERADMIN` | `CUST_DEL` | `Cust_Mod` | `1` | Always `true` (`isSuperAdmin` bypass): `Delete` button rendered (soft-delete only) even if row `hasRight=0`. | **UI:** `UserRightsContext` (`isSuperAdmin` bypass), `RightGate`, `CustomerListPage` & `CustomerDetailPage`. **DB:** `002_rights_seed.sql` (`hasRight=1`), `005_rls_customer.sql` (`customer_update_status_del_or_recover`). | `PASS` (`rights27Cases.test.jsx` Case #22) |
| **23** | `SUPERADMIN` | `SALES_VIEW` | `Sales_Mod` | `1` | Always `true` (`isSuperAdmin` bypass): `Sales` link visible and `/sales` renders read-only `SalesPage` even if row `hasRight=0`. | **UI:** `UserRightsContext` (`isSuperAdmin` bypass), `RightGate`, `Sidebar`, `App.jsx`, `SalesPage`. **DB:** `002_rights_seed.sql` (`hasRight=1`), `006_rls_view_only.sql` (`SELECT`-only). | `PASS` (`rights27Cases.test.jsx` Case #23) |
| **24** | `SUPERADMIN` | `SD_VIEW` | `Sales_Mod` | `1` | Always `true` (`isSuperAdmin` bypass): `RightGate` renders sales detail content even if row `hasRight=0`. | **UI:** `UserRightsContext` (`isSuperAdmin` bypass), `RightGate` (`RIGHTS.SD_VIEW`), `SalesDetailModal`. **DB:** `002_rights_seed.sql` (`hasRight=1`), `006_rls_view_only.sql` (`SELECT`-only). | `PASS` (`rights27Cases.test.jsx` Case #24) |
| **25** | `SUPERADMIN` | `PROD_VIEW` | `Prod_Mod` | `1` | Always `true` (`isSuperAdmin` bypass): `Products` link visible and `/products` renders read-only `ProductCataloguePage` even if row `hasRight=0`. | **UI:** `UserRightsContext` (`isSuperAdmin` bypass), `RightGate`, `Sidebar`, `App.jsx`, `ProductCataloguePage`. **DB:** `002_rights_seed.sql` (`hasRight=1`), `006_rls_view_only.sql` (`SELECT`-only). | `PASS` (`rights27Cases.test.jsx` Case #25) |
| **26** | `SUPERADMIN` | `PRICE_VIEW` | `Prod_Mod` | `1` | Always `true` (`isSuperAdmin` bypass): `RightGate` renders price history content even if row `hasRight=0`. | **UI:** `UserRightsContext` (`isSuperAdmin` bypass), `RightGate` (`RIGHTS.PRICE_VIEW`), `PriceHistoryModal`. **DB:** `002_rights_seed.sql` (`hasRight=1`), `006_rls_view_only.sql` (`SELECT`-only). | `PASS` (`rights27Cases.test.jsx` Case #26) |
| **27** | `SUPERADMIN` | `ADM_USER` | `Adm_Mod` | `1` | Always `true` (`isSuperAdmin` bypass): `Admin` & `Deleted Customers` links visible and `/admin` renders `AdminPage` even if row `hasRight=0`. | **UI:** `UserRightsContext` (`isSuperAdmin` bypass), `RightGate`, `Sidebar`, `App.jsx`. **DB:** `002_rights_seed.sql` (`hasRight=1`), Sprint 3 `010_rls_admin_module.sql` (`SUPERADMIN` target protection). | `PASS` (`rights27Cases.test.jsx` Case #27) |

---

## 4. Verification Commands

Run inside `IM2-Project/`:

```bash
npx vitest run src/__tests__/rights27Cases.test.jsx
npx vitest run
npm run build
```
