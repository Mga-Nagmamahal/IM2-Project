# HOPE, INC. CMS — Final RLS & Database Security Audit

- **Project:** HOPE, INC. Customer Management System (CMS)
- **PR / Spec Reference:** PR #40 (`SPEC.md` Item #39 — `docs/final-rls-audit`)
- **Branch:** `docs/final-rls-audit` (base: `dev`)
- **Audit Scope:** All 10 PostgreSQL tables, migrations `001_initial_schema.sql` through `010_rls_admin_module.sql`, 20 RLS policies, 3 SQL views, and 4 `SECURITY DEFINER` helper/trigger functions.
- **Static Audit Status:** **PASS** (10/10 tables RLS-enabled, 20 policies active, 0 `DELETE` policies, 0 `DELETE FROM` / `TRUNCATE` statements across `/db/migrations`, 4/4 `SECURITY DEFINER` functions configured with `SET search_path = ''`, 3/3 SQL views configured with `security_invoker = true`).

---

## 1. Table-by-Table RLS Status Across All 10 Tables

Every table in the canonical 10-table schema has Row Level Security (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`) enabled. All references to the PostgreSQL `"user"` table are double-quoted.

| # | Table Name | Category | Migration Enabling RLS | RLS Enabled | Policy Breakdown (`SELECT` / `INSERT` / `UPDATE` / `DELETE`) | Total Policies |
|---:|---|---|---|---:|---:|---:|
| 1 | `public.customer` | Domain (CRUD + Soft Delete) | `005_rls_customer.sql` | Yes | 2 / 1 / 2 / **0** | 5 |
| 2 | `public.sales` | Domain (View-Only) | `006_rls_view_only.sql` | Yes | 1 / 0 / 0 / **0** | 1 |
| 3 | `public."salesDetail"` | Domain (View-Only) | `006_rls_view_only.sql` | Yes | 1 / 0 / 0 / **0** | 1 |
| 4 | `public.product` | Domain (View-Only) | `006_rls_view_only.sql` | Yes | 1 / 0 / 0 / **0** | 1 |
| 5 | `public."priceHist"` | Domain (View-Only) | `006_rls_view_only.sql` | Yes | 1 / 0 / 0 / **0** | 1 |
| 6 | `public."user"` | Rights & Auth (Admin Guarded) | `010_rls_admin_module.sql` | Yes | 1 / 0 / 2 / **0** | 3 |
| 7 | `public."Module"` | Rights & Auth (Reference) | `010_rls_admin_module.sql` | Yes | 1 / 0 / 0 / **0** | 1 |
| 8 | `public.user_module` | Rights & Auth (Mapping) | `010_rls_admin_module.sql` | Yes | 1 / 0 / 0 / **0** | 1 |
| 9 | `public.rights` | Rights & Auth (Reference) | `010_rls_admin_module.sql` | Yes | 1 / 0 / 0 / **0** | 1 |
| 10 | `public."UserModule_Rights"` | Rights & Auth (Admin Guarded) | `010_rls_admin_module.sql` | Yes | 1 / 2 / 2 / **0** | 5 |
| **Total** | **10 / 10 Tables** | **5 Domain + 5 Auth/RBAC** | `005`, `006`, `010` | **10 / 10** | **10 / 3 / 7 / 0** | **20** |

---

## 2. Confirmation of the 5 Policies on `public.customer` (`005_rls_customer.sql`)

Row Level Security on `public.customer` enforces role-scoped visibility, right-gated mutations, soft deletes (`record_status = 'INACTIVE'`), and recovery (`record_status = 'ACTIVE'`) with **0 `DELETE` policies**:

| # | Policy Name | Command | Target Role | `USING` / `WITH CHECK` Enforcement | Verified Purpose |
|---:|---|---|---|---|---|
| 1 | `customer_select_user_active` | `SELECT` | `authenticated` | `USING`: `public.get_my_user_type() = 'USER' AND public.has_right('CUST_VIEW') AND record_status = 'ACTIVE'` | Restricts `USER` accounts to `ACTIVE` customer rows only. |
| 2 | `customer_select_admin_all` | `SELECT` | `authenticated` | `USING`: `public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN') AND public.has_right('CUST_VIEW')` | Grants `ADMIN` and `SUPERADMIN` full visibility across both `ACTIVE` and `INACTIVE` (deleted) customers. |
| 3 | `customer_insert_with_cust_add` | `INSERT` | `authenticated` | `WITH CHECK`: `public.has_right('CUST_ADD') AND record_status = 'ACTIVE'` | Gates customer creation to `CUST_ADD = 1` and enforces initial `ACTIVE` status. |
| 4 | `customer_update_edit_with_cust_edit` | `UPDATE` | `authenticated` | `USING` & `WITH CHECK`: `public.has_right('CUST_EDIT') AND record_status = 'ACTIVE'` | Allows editing fields of `ACTIVE` customers with `CUST_EDIT = 1` without permitting status changes via edit. |
| 5 | `customer_update_status_del_or_recover` | `UPDATE` | `authenticated` | `USING`: `(public.has_right('CUST_DEL') AND record_status = 'ACTIVE') OR (public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN') AND record_status = 'INACTIVE')`<br>`WITH CHECK`: `(public.has_right('CUST_DEL') AND record_status = 'INACTIVE') OR (public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN') AND record_status = 'ACTIVE')` | Gates `CUST_DEL = 1` soft-deactivation (`ACTIVE -> INACTIVE`) and `ADMIN`/`SUPERADMIN` recovery (`INACTIVE -> ACTIVE`). |

- **Confirmation:** Zero `FOR DELETE` policies exist on `public.customer`. All deletions are soft-deletes via `record_status = 'INACTIVE'`.

---

## 3. Confirmation of `SELECT`-Only Policies on the 4 View-Only Tables (`006_rls_view_only.sql`)

All 4 historical/catalogue domain tables enforce `SELECT`-only access for `authenticated` users and contain **zero `INSERT`, `UPDATE`, or `DELETE` policies**:

| Table | Policy Name | Command | Target Role | `USING` Clause | Write Policies (`INSERT`/`UPDATE`/`DELETE`) |
|---|---|---|---|---|---|
| `public.sales` | `sales_select_authenticated` | `SELECT` | `authenticated` | `true` | **0** |
| `public."salesDetail"` | `sales_detail_select_authenticated` | `SELECT` | `authenticated` | `true` | **0** |
| `public.product` | `product_select_authenticated` | `SELECT` | `authenticated` | `true` | **0** |
| `public."priceHist"` | `price_hist_select_authenticated` | `SELECT` | `authenticated` | `true` | **0** |

- **Confirmation:** `006_rls_view_only.sql` includes a built-in verification query asserting `c.relrowsecurity = true`, `total_policy_count = 1`, `select_policy_count = 1`, and `write_policy_count = 0` (`status = 'PASS'`) for all 4 tables.

---

## 4. Confirmation of `SUPERADMIN` Protection Guard on `"user"` and `"UserModule_Rights"` (`010_rls_admin_module.sql`)

### 4.1 `public."user"` (3 Policies: 1 `SELECT`, 0 `INSERT`, 2 `UPDATE`, 0 `DELETE`)
New `"user"` rows are provisioned exclusively by the `auth.users` trigger (`004_provision_new_user.sql`); direct client `INSERT` and `DELETE` are blocked by having zero `INSERT` or `DELETE` policies.

| Policy Name | Command | `USING` / `WITH CHECK` Enforcement | Guard Verified |
|---|---|---|---|
| `user_select_own_or_admin` | `SELECT` | `USING`: `"userId" = auth.uid() OR public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')` | `USER` reads only own row; `ADMIN`/`SUPERADMIN` read all rows. |
| `user_update_admin_non_superadmin` | `UPDATE` | `USING` & `WITH CHECK`: `public.get_my_user_type() = 'ADMIN' AND public.has_right('ADM_USER') AND user_type <> 'SUPERADMIN'` | `ADMIN` with `ADM_USER = 1` can update non-`SUPERADMIN` rows only; target `SUPERADMIN` rows are strictly rejected AND privilege escalation to `'SUPERADMIN'` is blocked by `WITH CHECK`. |
| `user_update_superadmin_all` | `UPDATE` | `USING` & `WITH CHECK`: `public.get_my_user_type() = 'SUPERADMIN'` | Only an active `SUPERADMIN` may update `SUPERADMIN` rows. |

### 4.2 `public."UserModule_Rights"` (5 Policies: 1 `SELECT`, 2 `INSERT`, 2 `UPDATE`, 0 `DELETE`)

| Policy Name | Command | `USING` / `WITH CHECK` Enforcement | Guard Verified |
|---|---|---|---|
| `user_module_rights_select_own_or_admin` | `SELECT` | `USING`: `"userId" = auth.uid() OR public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN')` | `USER` reads own rights; `ADMIN`/`SUPERADMIN` read all rights. |
| `user_module_rights_insert_admin_non_superadmin` | `INSERT` | `WITH CHECK`: `public.get_my_user_type() = 'ADMIN' AND public.has_right('ADM_USER') AND NOT public.is_target_superadmin("userId")` | Blocks `ADMIN` from inserting rights rows for any `SUPERADMIN`. |
| `user_module_rights_insert_superadmin_all` | `INSERT` | `WITH CHECK`: `public.get_my_user_type() = 'SUPERADMIN'` | Allows `SUPERADMIN` rights insertion. |
| `user_module_rights_update_admin_non_superadmin` | `UPDATE` | `USING` & `WITH CHECK`: `public.get_my_user_type() = 'ADMIN' AND public.has_right('ADM_USER') AND NOT public.is_target_superadmin("userId")` | Blocks `ADMIN` from altering `"hasRight"` on any `SUPERADMIN` row. |
| `user_module_rights_update_superadmin_all` | `UPDATE` | `USING` & `WITH CHECK`: `public.get_my_user_type() = 'SUPERADMIN'` | Allows `SUPERADMIN` rights updates. |

### 4.3 Supporting Rights & Auth Reference Tables (`010_rls_admin_module.sql`)
All 3 remaining auth/RBAC tables have RLS enabled and are strictly `SELECT`-only (0 `INSERT`, 0 `UPDATE`, 0 `DELETE` policies):
- `public."Module"`: `module_select_authenticated` (`FOR SELECT TO authenticated USING (true)`).
- `public.rights`: `rights_select_authenticated` (`FOR SELECT TO authenticated USING (true)`).
- `public.user_module`: `user_module_select_own_or_admin` (`FOR SELECT TO authenticated USING ("userId" = auth.uid() OR public.get_my_user_type() IN ('ADMIN', 'SUPERADMIN'))`).

---

## 5. Confirmation of 3 SQL Views & `SECURITY DEFINER SET search_path = ''` Functions

### 5.1 3 SQL Views (All `security_invoker = true`, `REVOKE ALL FROM PUBLIC`, `GRANT SELECT TO authenticated`)

| # | View Name | Migration | Underlying Logic & Security Confirmation |
|---:|---|---|---|
| 1 | `public.product_current_price` | `007_view_product_current_price.sql` | Joins `public.product` with `DISTINCT ON ("prodCode") ... ORDER BY "prodCode", "effDate" DESC` from `public."priceHist"`. Configured with `ALTER VIEW ... SET (security_invoker = true)`. |
| 2 | `public.customer_sales_summary` | `008_view_customer_sales_summary.sql` | Joins `public.customer`, `public.sales`, `public."salesDetail"`, `public.product`, and lateral `public."priceHist"` (`effDate <= salesDate`, fallback `public.product_current_price`) returning `custno`, `custname`, `total_transactions`, `total_spend`, `last_sale_date`. Inherits `customer` RLS automatically via `security_invoker = true`. |
| 3 | `public.product_revenue` | `009_view_product_revenue.sql` | Joins `public.product`, `public.product_current_price`, and `public."salesDetail"` computing `total_quantity_sold` and `total_revenue` (`SUM(sd.quantity * pcp."unitPrice")`). Configured with `security_invoker = true`. |

### 5.2 4 `SECURITY DEFINER SET search_path = ''` Helper & Trigger Functions

Every function querying `"user"` or `"UserModule_Rights"` inside RLS or auth triggers uses `SECURITY DEFINER` with `SET search_path = ''` and fully schema-qualified `public.*` table references to prevent PostgreSQL infinite recursion (`42P17`) and search-path hijacking:

| # | Function Name | Migration | Attributes & Grants | Purpose & Audit Mapping |
|---:|---|---|---|---|
| 1 | `public.get_my_user_type()` | `005_rls_customer.sql` | `LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''`; `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO authenticated` | Returns `u.user_type::text` from `public."user"` for `auth.uid()` only when `record_status = 'ACTIVE'`. |
| 2 | `public.has_right(p_right_code TEXT)` | `005_rls_customer.sql` | `LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''`; `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO authenticated` | Evaluates `ACTIVE` user + `public.user_module` + `public.rights` + `public."UserModule_Rights"."hasRight" = 1`. |
| 3 | `public.provision_new_user()` *(spec/audit role: `handle_new_user`)* | `004_provision_new_user.sql` | `RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''`; trigger `on_auth_user_created AFTER INSERT ON auth.users` | Implements the `handle_new_user` auto-provisioning behavior: inserts `public."user"` (`USER`, `INACTIVE`), 4 `public.user_module` rows, and 9 `public."UserModule_Rights"` rows (`CUST_VIEW`, `SALES_VIEW`, `SD_VIEW`, `PROD_VIEW`, `PRICE_VIEW` = `1`; write/admin rights = `0`). |
| 4 | `public.is_target_superadmin(p_user_id UUID)` | `010_rls_admin_module.sql` | `LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''`; `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO authenticated` | Checks whether target `"userId"` in `public."user"` has `user_type = 'SUPERADMIN'` without triggering RLS recursion. |

---

## 6. Migration Hygiene Audit (`001`–`010`) — Zero `DELETE FROM` / `TRUNCATE`

Static inspection of every file in `IM2-Project/db/migrations/` confirms zero destructive `DELETE FROM` or `TRUNCATE` statements and zero unguarded `SECURITY DEFINER` definitions:

| Migration File | `DELETE FROM` Count | `TRUNCATE` Count | `FOR DELETE` Policies | `SECURITY DEFINER` Functions | `SET search_path = ''` Verified |
|---|---:|---:|---:|---|---|
| `001_initial_schema.sql` | 0 | 0 | 0 | None | N/A |
| `002_rights_seed.sql` | 0 | 0 | 0 | None | N/A |
| `003_verify_seed.sql` | 0 | 0 | 0 | None | N/A |
| `004_provision_new_user.sql` | 0 | 0 | 0 | `public.provision_new_user()` | Yes |
| `005_rls_customer.sql` | 0 | 0 | 0 | `public.get_my_user_type()`, `public.has_right(TEXT)` | Yes (2/2) |
| `006_rls_view_only.sql` | 0 | 0 | 0 | None | N/A |
| `007_view_product_current_price.sql` | 0 | 0 | 0 | None (`security_invoker = true` view) | N/A |
| `008_view_customer_sales_summary.sql` | 0 | 0 | 0 | None (`security_invoker = true` view) | N/A |
| `009_view_product_revenue.sql` | 0 | 0 | 0 | None (`security_invoker = true` view) | N/A |
| `010_rls_admin_module.sql` | 0 | 0 | 0 | `public.is_target_superadmin(UUID)` | Yes |
| **Total Across `/db/migrations`** | **0** | **0** | **0** | **4 Functions** | **4 / 4 (100%)** |

*(Note: `004_provision_new_user.sql` contains `DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;` immediately followed by `CREATE TRIGGER` for idempotent migration re-runs; zero row-deletion `DELETE FROM` or `TRUNCATE` statements exist.)*

---

## 7. Consolidated Live Database Audit Query (Supabase SQL Editor)

Run this read-only verification query in the Supabase SQL Editor against the live database to confirm catalog state matches this audit:

```sql
-- 1. Confirm RLS is enabled on all 10 tables and 0 DELETE policies exist
SELECT
    c.relname AS table_name,
    c.relrowsecurity AS rls_enabled,
    count(p.policyname)::BIGINT AS total_policies,
    count(p.policyname) FILTER (WHERE p.cmd = 'SELECT')::BIGINT AS select_policies,
    count(p.policyname) FILTER (WHERE p.cmd = 'INSERT')::BIGINT AS insert_policies,
    count(p.policyname) FILTER (WHERE p.cmd = 'UPDATE')::BIGINT AS update_policies,
    count(p.policyname) FILTER (WHERE p.cmd = 'DELETE')::BIGINT AS delete_policies
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
LEFT JOIN pg_policies AS p
  ON p.schemaname = n.nspname
 AND p.tablename = c.relname
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relname IN (
      'customer', 'sales', 'salesDetail', 'product', 'priceHist',
      'user', 'Module', 'user_module', 'rights', 'UserModule_Rights'
  )
GROUP BY c.relname, c.relrowsecurity
ORDER BY c.relname;

-- 2. Confirm all 4 SECURITY DEFINER functions enforce search_path = ''
SELECT
    p.proname AS function_name,
    p.prosecdef AS is_security_definer,
    p.proconfig AS function_config
FROM pg_proc AS p
JOIN pg_namespace AS n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
      'provision_new_user',
      'get_my_user_type',
      'has_right',
      'is_target_superadmin'
  )
ORDER BY p.proname;

-- 3. Confirm all 3 SQL views run with security_invoker = true
SELECT
    c.relname AS view_name,
    c.reloptions AS view_options
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'v'
  AND c.relname IN (
      'product_current_price',
      'customer_sales_summary',
      'product_revenue'
  )
ORDER BY c.relname;
```

---

## 8. Supabase Backup & Pre-Release Verification Checklist

Complete and sign off each item against the live Supabase project before production cutover:

- [ ] **Migrations Applied in Order (`001`–`010`):** Confirm migrations `001_initial_schema.sql` through `010_rls_admin_module.sql` are applied cleanly with zero SQL errors.
- [ ] **Seed & FK Integrity Verified (`003_verify_seed.sql`):** Confirm `003_verify_seed.sql` reports `PASS` across all 10 tables (`customer=82`, `sales=124`, `product=57`, `"salesDetail"=313`, `"priceHist"=79`, `"user"=2`, `"Module"=4`, `user_module=8`, `rights=9`, `"UserModule_Rights"=18`) and 0 FK violations.
- [ ] **Live Catalog Audit Query Executed:** Run Section 7 SQL query in Supabase SQL Editor and confirm 10/10 tables show `rls_enabled = true`, `delete_policies = 0`, 4/4 functions show `is_security_definer = true` with `search_path=''`, and 3/3 views show `security_invoker=true`.
- [ ] **Role-Based Simulation (`USER` / `ADMIN` / `SUPERADMIN`) Verified:** Run commented transaction-wrapped `ROLLBACK` checks in `005_rls_customer.sql` and `010_rls_admin_module.sql` confirming `USER` sees only `ACTIVE` customers, `ADMIN` cannot modify or escalate `SUPERADMIN`, and `SUPERADMIN` retains full access.
- [ ] **Supabase Automated Backups Verified:** In Supabase Dashboard (`Database -> Backups`), confirm scheduled daily backups (or PITR) are enabled and the latest healthy backup timestamp is recorded post-migration.
- [ ] **Manual Pre-Release Snapshot Exported:** Export a logical pre-release backup (`pg_dump` schema + data) stored securely outside the Git repository prior to production deployment.
- [ ] **Secret & Client Key Hygiene Verified:** Confirm `.env` is gitignored and never committed, frontend uses only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` is absent from all client code and repository files.
