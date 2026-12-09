# HOPE, INC. CMS — Entity-Relationship Diagram (ERD) & PK/FK Mapping

## Overview

This document defines the Entity-Relationship Diagram (ERD) and complete Primary Key (PK) / Foreign Key (FK) mapping for the **HOPE, INC. CMS** PostgreSQL database, matching [schema_contract.sql](schema_contract.sql), [GEMINI.md](../GEMINI.md), and [cmsContract.js](../src/constants/cmsContract.js) with zero deviation.

The schema consists of **10 exact tables** grouped into two domains, plus one external Supabase-managed identity table (`auth.users`):

- **Domain Tables (5):** `customer`, `sales`, `product`, `"salesDetail"`, `"priceHist"`
- **Rights & Auth Tables (5):** `"user"`, `"Module"`, `user_module`, `rights`, `"UserModule_Rights"`
- **External Auth Reference (1):** `auth.users` (Supabase Auth; referenced by `"user"."userId"`)

---

## Entity-Relationship Diagram (Mermaid)

```mermaid
erDiagram
    auth_users {
        UUID id PK "External Supabase Auth"
    }

    customer {
        VARCHAR(5) custno PK
        VARCHAR(20) custname
        VARCHAR(50) address
        VARCHAR(3) payterm "CHECK IN ('COD','30D','45D')"
        VARCHAR(10) record_status "NOT NULL DEFAULT 'ACTIVE'"
        VARCHAR(60) stamp
    }

    sales {
        VARCHAR(8) transNo PK
        DATE salesDate
        VARCHAR(5) custNo FK "-> customer.custno"
        VARCHAR(5) empNo "No FK table"
    }

    product {
        VARCHAR(6) prodCode PK
        VARCHAR(30) description
        VARCHAR(3) unit "CHECK IN ('pc','ea','mtr','pkg','ltr')"
    }

    salesDetail {
        VARCHAR(8) transNo PK,FK "-> sales.transNo"
        VARCHAR(6) prodCode PK,FK "-> product.prodCode"
        DECIMAL quantity "DECIMAL(10,2), CHECK >= 0.0"
    }

    priceHist {
        DATE effDate PK
        VARCHAR(6) prodCode PK,FK "-> product.prodCode"
        DECIMAL unitPrice "DECIMAL(10,2), CHECK > 0"
    }

    user {
        UUID userId PK,FK "-> auth.users.id"
        VARCHAR(50) firstName
        VARCHAR(50) lastName
        VARCHAR(50) username UK
        VARCHAR(100) email UK
        VARCHAR(15) user_type "NOT NULL DEFAULT 'USER'"
        VARCHAR(10) record_status "NOT NULL DEFAULT 'INACTIVE'"
        VARCHAR(60) stamp
    }

    Module {
        VARCHAR(15) moduleCode PK
        VARCHAR(50) moduleName "NOT NULL"
    }

    user_module {
        UUID userId PK,FK "-> user.userId"
        VARCHAR(15) moduleCode PK,FK "-> Module.moduleCode"
    }

    rights {
        VARCHAR(15) rightCode PK
        VARCHAR(50) rightName "NOT NULL"
        VARCHAR(15) moduleCode FK "-> Module.moduleCode"
    }

    UserModule_Rights {
        UUID userId PK,FK "-> user.userId"
        VARCHAR(15) moduleCode PK,FK "-> Module.moduleCode"
        VARCHAR(15) rightCode PK,FK "-> rights.rightCode"
        INT hasRight "NOT NULL DEFAULT 0, CHECK IN (0,1)"
    }

    auth_users ||--o| user : "provisions (auth.users.id)"
    customer |o--o{ sales : "places"
    sales ||--o{ salesDetail : "contains"
    product ||--o{ salesDetail : "sold in"
    product ||--o{ priceHist : "has price history"
    user ||--o{ user_module : "assigned"
    Module ||--o{ user_module : "grants access to"
    Module ||--o{ rights : "defines"
    user ||--o{ UserModule_Rights : "holds"
    Module ||--o{ UserModule_Rights : "scopes"
    rights ||--o{ UserModule_Rights : "evaluated in"
```

> **Identifier & Type Notes:**
> - `auth_users` represents the Supabase-managed `auth.users` table (not one of the 10 application tables).
> - In PostgreSQL SQL, mixed-case tables and reserved-word table `"user"` must be double-quoted: `"user"`, `"salesDetail"`, `"priceHist"`, `"Module"`, `"UserModule_Rights"`.
> - `salesDetail.quantity` and `priceHist."unitPrice"` have exact SQL type `DECIMAL(10,2)`.

---

## Master PK / FK Mapping (All 10 Tables)

| # | PostgreSQL Table | `cmsContract.js` Key | Category | Primary Key (PK) | Foreign Keys (FK -> Target) | Unique / Check / Default Constraints |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `customer` | `TABLES.CUSTOMER` | Domain | `custno` | — | `payterm` `pay_ck` `CHECK IN ('COD', '30D', '45D')`; `record_status` `NOT NULL DEFAULT 'ACTIVE' CHECK IN ('ACTIVE', 'INACTIVE')` |
| 2 | `sales` | `TABLES.SALES` | Domain (View-Only) | `"transNo"` | `"custNo"` -> `customer(custno)` | `"empNo"` has no FK table; no `record_status` or `stamp` |
| 3 | `product` | `TABLES.PRODUCT` | Domain (View-Only) | `"prodCode"` | — | `unit` `unit_ck` `CHECK IN ('pc', 'ea', 'mtr', 'pkg', 'ltr')`; no `record_status` or `stamp` |
| 4 | `"salesDetail"` | `TABLES.SALES_DETAIL` | Domain (View-Only) | `("transNo", "prodCode")` | `"transNo"` -> `sales("transNo")`; `"prodCode"` -> `product("prodCode")` | `quantity` `quantity_ck` `CHECK (quantity >= 0.0)`; no `record_status` or `stamp` |
| 5 | `"priceHist"` | `TABLES.PRICE_HIST` | Domain (View-Only) | `("effDate", "prodCode")` | `"prodCode"` -> `product("prodCode")` | `"unitPrice"` `unitP_ck` `CHECK ("unitPrice" > 0)`; no `record_status` or `stamp` |
| 6 | `"user"` | `TABLES.USER` | Rights & Auth | `"userId"` | `"userId"` -> `auth.users(id)` | `username` `UNIQUE`; `email` `UNIQUE`; `user_type` `NOT NULL DEFAULT 'USER' CHECK IN ('USER', 'ADMIN', 'SUPERADMIN')`; `record_status` `NOT NULL DEFAULT 'INACTIVE' CHECK IN ('ACTIVE', 'INACTIVE')` |
| 7 | `"Module"` | `TABLES.MODULE` | Rights & Auth | `"moduleCode"` | — | `"moduleName"` `NOT NULL` |
| 8 | `user_module` | `TABLES.USER_MODULE` | Rights & Auth | `("userId", "moduleCode")` | `"userId"` -> `"user"("userId")`; `"moduleCode"` -> `"Module"("moduleCode")` | Composite junction table linking users to modules |
| 9 | `rights` | `TABLES.RIGHTS` | Rights & Auth | `"rightCode"` | `"moduleCode"` -> `"Module"("moduleCode")` | `"rightName"` `NOT NULL`; `"moduleCode"` `NOT NULL` |
| 10 | `"UserModule_Rights"` | `TABLES.USER_MODULE_RIGHTS` | Rights & Auth | `("userId", "moduleCode", "rightCode")` | `"userId"` -> `"user"("userId")`; `"moduleCode"` -> `"Module"("moduleCode")`; `"rightCode"` -> `rights("rightCode")` | `"hasRight"` `INT NOT NULL DEFAULT 0 CHECK ("hasRight" IN (0, 1))` |

---

## Foreign Key Relationship Matrix (All 11 FKs)

| # | Child Table | FK Column | Nullability | Parent Table | Referenced Column | Cardinality | Notes |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `sales` | `"custNo"` | Nullable | `customer` | `custno` | `customer \|o--o{ sales` | Optional FK reference to customer (`"empNo"` has **no** FK table) |
| 2 | `"salesDetail"` | `"transNo"` | `NOT NULL` | `sales` | `"transNo"` | `sales \|\|--o{ salesDetail` | Identifying FK; part of composite PK `("transNo", "prodCode")` |
| 3 | `"salesDetail"` | `"prodCode"` | `NOT NULL` | `product` | `"prodCode"` | `product \|\|--o{ salesDetail` | Identifying FK; part of composite PK `("transNo", "prodCode")` |
| 4 | `"priceHist"` | `"prodCode"` | `NOT NULL` | `product` | `"prodCode"` | `product \|\|--o{ priceHist` | Identifying FK; part of composite PK `("effDate", "prodCode")` |
| 5 | `"user"` | `"userId"` | `NOT NULL` | `auth.users` | `id` | `auth.users \|\|--o\| "user"` | External Supabase Auth link; PK + FK (`1:0..1`) |
| 6 | `user_module` | `"userId"` | `NOT NULL` | `"user"` | `"userId"` | `"user" \|\|--o{ user_module` | Identifying FK; part of composite PK `("userId", "moduleCode")` |
| 7 | `user_module` | `"moduleCode"` | `NOT NULL` | `"Module"` | `"moduleCode"` | `"Module" \|\|--o{ user_module` | Identifying FK; part of composite PK `("userId", "moduleCode")` |
| 8 | `rights` | `"moduleCode"` | `NOT NULL` | `"Module"` | `"moduleCode"` | `"Module" \|\|--o{ rights` | Scopes each granular right to its parent module |
| 9 | `"UserModule_Rights"` | `"userId"` | `NOT NULL` | `"user"` | `"userId"` | `"user" \|\|--o{ UserModule_Rights` | Identifying FK; part of 3-column composite PK |
| 10 | `"UserModule_Rights"` | `"moduleCode"` | `NOT NULL` | `"Module"` | `"moduleCode"` | `"Module" \|\|--o{ UserModule_Rights` | Identifying FK; part of 3-column composite PK |
| 11 | `"UserModule_Rights"` | `"rightCode"` | `NOT NULL` | `rights` | `"rightCode"` | `rights \|\|--o{ UserModule_Rights` | Identifying FK; part of 3-column composite PK |

---

## Detailed Column & Seed Reference

### Domain Tables (5)

1. **`customer`** (`TABLES.CUSTOMER`)
   - `custno` — `VARCHAR(5) NOT NULL PRIMARY KEY`
   - `custname` — `VARCHAR(20)`
   - `address` — `VARCHAR(50)`
   - `payterm` — `VARCHAR(3)` with `CONSTRAINT pay_ck CHECK (payterm IN ('COD', '30D', '45D'))`
   - `record_status` — `VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (record_status IN ('ACTIVE', 'INACTIVE'))`
   - `stamp` — `VARCHAR(60)`

2. **`sales`** (`TABLES.SALES`) — *View-only; no `record_status`, no `stamp`*
   - `"transNo"` — `VARCHAR(8) NOT NULL PRIMARY KEY`
   - `"salesDate"` — `DATE`
   - `"custNo"` — `VARCHAR(5) REFERENCES customer(custno)`
   - `"empNo"` — `VARCHAR(5)` *(no employee FK table exists)*

3. **`product`** (`TABLES.PRODUCT`) — *View-only; no `record_status`, no `stamp`*
   - `"prodCode"` — `VARCHAR(6) NOT NULL PRIMARY KEY`
   - `description` — `VARCHAR(30)`
   - `unit` — `VARCHAR(3)` with `CONSTRAINT unit_ck CHECK (unit IN ('pc', 'ea', 'mtr', 'pkg', 'ltr'))`

4. **`"salesDetail"`** (`TABLES.SALES_DETAIL`) — *View-only; no `record_status`, no `stamp`*
   - `"transNo"` — `VARCHAR(8) NOT NULL REFERENCES sales("transNo")`
   - `"prodCode"` — `VARCHAR(6) NOT NULL REFERENCES product("prodCode")`
   - `quantity` — `DECIMAL(10,2)` with `CONSTRAINT quantity_ck CHECK (quantity >= 0.0)`
   - Composite PK: `PRIMARY KEY ("transNo", "prodCode")`

5. **`"priceHist"`** (`TABLES.PRICE_HIST`) — *View-only; no `record_status`, no `stamp`*
   - `"effDate"` — `DATE NOT NULL`
   - `"prodCode"` — `VARCHAR(6) NOT NULL REFERENCES product("prodCode")`
   - `"unitPrice"` — `DECIMAL(10,2)` with `CONSTRAINT unitP_ck CHECK ("unitPrice" > 0)`
   - Composite PK: `PRIMARY KEY ("effDate", "prodCode")`

### Rights & Auth Tables (5)

6. **`"user"`** (`TABLES.USER`)
   - `"userId"` — `UUID NOT NULL PRIMARY KEY REFERENCES auth.users(id)`
   - `"firstName"` — `VARCHAR(50)`
   - `"lastName"` — `VARCHAR(50)`
   - `username` — `VARCHAR(50) UNIQUE`
   - `email` — `VARCHAR(100) UNIQUE`
   - `user_type` — `VARCHAR(15) NOT NULL DEFAULT 'USER' CHECK (user_type IN ('USER', 'ADMIN', 'SUPERADMIN'))`
   - `record_status` — `VARCHAR(10) NOT NULL DEFAULT 'INACTIVE' CHECK (record_status IN ('ACTIVE', 'INACTIVE'))`
   - `stamp` — `VARCHAR(60)`

7. **`"Module"`** (`TABLES.MODULE`)
   - `"moduleCode"` — `VARCHAR(15) NOT NULL PRIMARY KEY`
   - `"moduleName"` — `VARCHAR(50) NOT NULL`

8. **`user_module`** (`TABLES.USER_MODULE`)
   - `"userId"` — `UUID NOT NULL REFERENCES "user"("userId")`
   - `"moduleCode"` — `VARCHAR(15) NOT NULL REFERENCES "Module"("moduleCode")`
   - Composite PK: `PRIMARY KEY ("userId", "moduleCode")`

9. **`rights`** (`TABLES.RIGHTS`)
   - `"rightCode"` — `VARCHAR(15) NOT NULL PRIMARY KEY`
   - `"rightName"` — `VARCHAR(50) NOT NULL`
   - `"moduleCode"` — `VARCHAR(15) NOT NULL REFERENCES "Module"("moduleCode")`

10. **`"UserModule_Rights"`** (`TABLES.USER_MODULE_RIGHTS`)
    - `"userId"` — `UUID NOT NULL REFERENCES "user"("userId")`
    - `"moduleCode"` — `VARCHAR(15) NOT NULL REFERENCES "Module"("moduleCode")`
    - `"rightCode"` — `VARCHAR(15) NOT NULL REFERENCES rights("rightCode")`
    - `"hasRight"` — `INT NOT NULL DEFAULT 0 CHECK ("hasRight" IN (0, 1))`
    - Composite PK: `PRIMARY KEY ("userId", "moduleCode", "rightCode")`

### Seeded Lookup Values (`Module` & `rights`)

| `MODULES` Key | `moduleCode` | `moduleName` | Seeded `rights` (`RIGHTS` Key -> `rightCode` / `rightName`) |
| :--- | :--- | :--- | :--- |
| `MODULES.CUST` | `Cust_Mod` | `Customer Module` | `CUST_VIEW` (`View Customers`), `CUST_ADD` (`Add Customer`), `CUST_EDIT` (`Edit Customer`), `CUST_DEL` (`Soft Delete Customer`) |
| `MODULES.SALES` | `Sales_Mod` | `Sales Module` | `SALES_VIEW` (`View Sales`), `SD_VIEW` (`View Sales Detail`) |
| `MODULES.PROD` | `Prod_Mod` | `Product Module` | `PROD_VIEW` (`View Products`), `PRICE_VIEW` (`View Price History`) |
| `MODULES.ADM` | `Adm_Mod` | `Admin Module` | `ADM_USER` (`Manage Users & Rights`) |

---

## Non-Negotiable Schema & Security Invariants

- **Exact 10-Table Contract:** Zero deviation from the 10 base tables above. Derived reporting objects (`product_current_price`, `customer_sales_summary`, `product_revenue` in `VIEWS`) are read-only PostgreSQL views, not base tables.
- **Soft-Delete Only:** Hard row removal (`DELETE` / `TRUNCATE`) is strictly prohibited across all migrations, triggers, functions, and services. Deletions on `customer` and `"user"` are soft deletes setting `record_status = 'INACTIVE'` with an updated `stamp`.
- **View-Only Domain Tables:** `sales`, `"salesDetail"`, `product`, and `"priceHist"` have no `record_status` or `stamp` columns, allow `SELECT` only for authenticated users via RLS, and must have zero write (`INSERT`, `UPDATE`, or `DELETE`) policies.
- **Identifier Quoting:** Always double-quote `"user"` (and mixed-case identifiers `"salesDetail"`, `"priceHist"`, `"Module"`, `"UserModule_Rights"`, plus mixed-case column names) in PostgreSQL SQL.
- **RLS & SUPERADMIN Protection:** Helper functions querying `"user"` or `"UserModule_Rights"` must use `SECURITY DEFINER SET search_path = ''` to avoid infinite recursion (`42P17`), and rows in `"user"` with `user_type = 'SUPERADMIN'` cannot be modified or deactivated by `ADMIN` users in either RLS or UI.
