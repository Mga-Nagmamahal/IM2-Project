# HOPE, INC. CMS — STRICT AI ENGINEERING CONTRACT

## 1. Tech Stack & Environment
- Framework: Vite + React 18 + React Router v6 + Tailwind CSS v4 (`@tailwindcss/vite` + `@import "tailwindcss";` in `src/index.css`).
- Backend: Supabase JS (`@supabase/supabase-js`) + PostgreSQL.
- Testing: Vitest + React Testing Library (`jsdom`).
- Environment variables: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` only. Never read, create, or commit `.env`. Never use `SUPABASE_SERVICE_ROLE_KEY`.

## 2. Exact Database Schema (10 Tables Total — Zero Deviation)
- Domain Tables (5):
  1. `customer` (`custno` VARCHAR(5) PK, `custname` VARCHAR(20), `address` VARCHAR(50), `payterm` VARCHAR(3) CHECK IN ('COD','30D','45D'), `record_status` VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK IN ('ACTIVE','INACTIVE'), `stamp` VARCHAR(60))
  2. `sales` (`transNo` VARCHAR(8) PK, `salesDate` DATE, `custNo` VARCHAR(5) FK -> customer, `empNo` VARCHAR(5)) — NO `record_status`, NO `stamp`, NO `empNo` FK table.
  3. `salesDetail` (`transNo` VARCHAR(8) FK -> sales, `prodCode` VARCHAR(6) FK -> product, `quantity` DECIMAL(10,2), PK (`transNo`, `prodCode`)) — NO `record_status`, NO `stamp`.
  4. `product` (`prodCode` VARCHAR(6) PK, `description` VARCHAR(30), `unit` VARCHAR(3) CHECK IN ('pc','ea','mtr','pkg','ltr')) — NO `record_status`, NO `stamp`.
  5. `priceHist` (`effDate` DATE, `prodCode` VARCHAR(6) FK -> product, `unitPrice` DECIMAL(10,2), PK (`effDate`, `prodCode`)) — NO `record_status`, NO `stamp`.
- Rights & Auth Tables (5):
  6. `"user"` (`userId` UUID PK REFERENCES auth.users(id), `firstName` VARCHAR(50), `lastName` VARCHAR(50), `username` VARCHAR(50) UNIQUE, `email` VARCHAR(100) UNIQUE, `user_type` VARCHAR(15) NOT NULL DEFAULT 'USER' CHECK IN ('USER','ADMIN','SUPERADMIN'), `record_status` VARCHAR(10) NOT NULL DEFAULT 'INACTIVE' CHECK IN ('ACTIVE','INACTIVE'), `stamp` VARCHAR(60))
  7. `Module` (`moduleCode` VARCHAR(15) PK, `moduleName` VARCHAR(50)) — Seeded: `Cust_Mod`, `Sales_Mod`, `Prod_Mod`, `Adm_Mod`.
  8. `user_module` (`userId` UUID FK -> "user", `moduleCode` VARCHAR(15) FK -> Module, PK (`userId`, `moduleCode`))
  9. `rights` (`rightCode` VARCHAR(15) PK, `rightName` VARCHAR(50), `moduleCode` VARCHAR(15) FK -> Module) — Seeded: `CUST_VIEW`, `CUST_ADD`, `CUST_EDIT`, `CUST_DEL`, `SALES_VIEW`, `SD_VIEW`, `PROD_VIEW`, `PRICE_VIEW`, `ADM_USER`.
  10. `UserModule_Rights` (`userId` UUID FK -> "user", `moduleCode` VARCHAR(15) FK -> Module, `rightCode` VARCHAR(15) FK -> rights, `hasRight` INT NOT NULL DEFAULT 0 CHECK IN (0,1), PK (`userId`, `moduleCode`, `rightCode`))

## 3. Non-Negotiable Security & Business Rules
- NEVER write `DELETE FROM` or `TRUNCATE` in any SQL migration, trigger, function, or JS service. All deletes are soft deletes (`record_status = 'INACTIVE'`).
- PostgreSQL `"user"` table MUST always be double-quoted `"user"`.
- All RLS helper functions querying `"user"` or `UserModule_Rights` MUST use `SECURITY DEFINER SET search_path = ''` to prevent infinite recursion (`42P17`).
- View-Only Tables (`sales`, `salesDetail`, `product`, `priceHist`): RLS allows `SELECT` only for authenticated users. ZERO `INSERT`, `UPDATE`, or `DELETE` policies may exist on them.
- View-Only UI Pages (`Sales`, `SalesDetail`, `ProductCataloguePage`, `PriceHistory`, `ProductRevenuePage`): Must contain ZERO add/edit/delete button markup in JSX—not even hidden conditional buttons.
- SUPERADMIN Protection: `"user"` rows with `user_type = 'SUPERADMIN'` cannot be updated/deactivated by `ADMIN` in UI (buttons disabled + tooltip `'SUPERADMIN accounts cannot be modified'`) OR in DB (RLS rejects `UPDATE` where target `user_type = 'SUPERADMIN'`).
- Code Hygiene: Zero `console.log` statements in production code. Always import table names, routes, and rights keys from `src/constants/cmsContract.js`.