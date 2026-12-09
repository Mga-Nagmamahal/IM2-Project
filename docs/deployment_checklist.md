# HOPE, Inc. CMS — Production Deployment Checklist

This checklist documents the end-to-end production deployment workflow for **HOPE, Inc. CMS** (Vite + React 18 + Tailwind CSS v4 + Supabase + Vercel).

---

## 1. Pre-Deployment Verification

Run these checks locally inside `IM2-Project/` before promoting to `main` or deploying to production:

1. **Test Suite & Production Build**
   - `npx vitest run` — all Vitest test suites must pass with exit code `0`.
   - `npm run build` — Vite production bundle must succeed with exit code `0` and emit `dist/`.
2. **Code & Security Hygiene**
   - Confirm zero `console.log` statements exist in `src/`.
   - Confirm zero `DELETE FROM` or `TRUNCATE` statements exist in `db/migrations/`.
   - Confirm `.env` is ignored by `.gitignore` and is never staged or committed.
   - Confirm `.env.example` contains only placeholder values for `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (never `SUPABASE_SERVICE_ROLE_KEY`).
   - Confirm all RLS audit requirements in `docs/final_rls_audit.md` are verified.

---

## 2. Supabase Database Migrations (`001`–`010`)

Verify and execute all migrations in `db/migrations/` in exact sequential order in the production Supabase project:

| Order | Migration File | Purpose |
| --- | --- | --- |
| 1 | `001_initial_schema.sql` | Creates the 5 HopeDB domain tables (`customer`, `sales`, `"salesDetail"`, `product`, `"priceHist"`) and seeds exact baseline data (82 customers, 124 sales, 52 products, `salesDetail`, 79 `priceHist`). |
| 2 | `002_rights_seed.sql` | Creates the 5 rights/auth tables (`"user"`, `"Module"`, `user_module`, `rights`, `"UserModule_Rights"`), seeds 4 modules (`Cust_Mod`, `Sales_Mod`, `Prod_Mod`, `Adm_Mod`), 9 rights, and initial `SUPERADMIN` account(s). |
| 3 | `003_verify_seed.sql` | Runs `SELECT count(*)` and foreign-key integrity checks confirming exact seeded row counts. |
| 4 | `004_provision_new_user.sql` | Creates `SECURITY DEFINER` trigger on `auth.users` to provision new signups (`USER`, `INACTIVE`, 4 `user_module` rows, and 9 `"UserModule_Rights"` rows with read-only defaults). |
| 5 | `005_rls_customer.sql` | Creates `SECURITY DEFINER SET search_path = ''` helpers (`get_my_user_type()`, `has_right(text)`) and 5 RLS policies on `customer`. |
| 6 | `006_rls_view_only.sql` | Enables `SELECT`-only RLS for `authenticated` on `sales`, `"salesDetail"`, `product`, and `"priceHist"` (zero write policies). |
| 7 | `007_view_product_current_price.sql` | Creates the `product_current_price` view using `DISTINCT ON ("prodCode") ... ORDER BY "prodCode", "effDate" DESC`. |
| 8 | `008_view_customer_sales_summary.sql` | Creates the `customer_sales_summary` view joining `customer`, `sales`, `"salesDetail"`, `product`, and latest `"priceHist"`. |
| 9 | `009_view_product_revenue.sql` | Creates the `product_revenue` view aggregating `SUM(quantity * current_unitPrice)` via `product_current_price`. |
| 10 | `010_rls_admin_module.sql` | Enables RLS on `"user"` and `"UserModule_Rights"` allowing `ADMIN` to read/update non-`SUPERADMIN` rows while strictly rejecting any write targeting `user_type = 'SUPERADMIN'`. |

- **Backups:** Confirm Supabase automated daily backups (or a manual pre-launch snapshot) are enabled before go-live.

---

## 3. Google Cloud Console & Supabase OAuth Configuration

`src/services/authService.js` initiates Google OAuth via:
```js
supabase.auth.signInWithOAuth({
  provider: 'google',
  options: { redirectTo: `${origin}/auth/callback` },
});
```

Configure both Google Cloud Console and Supabase Auth before testing production OAuth:

1. **Google Cloud Console** (`APIs & Services` -> `Credentials` -> OAuth 2.0 Client ID):
   - **Authorized JavaScript origins:**
     - `https://<your-vercel-domain>.vercel.app`
     - `http://localhost:5173` *(local development)*
   - **Authorized redirect URIs:**
     - `https://<your-project-ref>.supabase.co/auth/v1/callback`
2. **Supabase Dashboard** (`Authentication` -> `Providers` -> `Google`):
   - Enable the **Google** provider.
   - Paste the **Client ID** and **Client Secret** from Google Cloud Console and save.
3. **Supabase Dashboard** (`Authentication` -> `URL Configuration`):
   - **Site URL:** `https://<your-vercel-domain>.vercel.app`
   - **Additional Redirect URLs:**
     - `https://<your-vercel-domain>.vercel.app/auth/callback`
     - `http://localhost:5173/auth/callback` *(local development)*

---

## 4. Vercel Project & Environment Variables

1. **Import & Build Settings**
   - Connect repository `Mga-Nagmamahal/IM2-Project` in Vercel.
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
2. **SPA Routing (`vercel.json`)**
   - Confirm `vercel.json` is present at the repository root with:
     ```json
     {
       "rewrites": [
         {
           "source": "/(.*)",
           "destination": "/index.html"
         }
       ]
     }
     ```
   - This prevents HTTP 404 errors on direct page loads or browser refreshes across deep links (`/login`, `/register`, `/auth/callback`, `/customers`, `/customers/:custno`, `/sales`, `/products`, `/deleted-customers`, `/admin`, `/reports/customer-sales`, `/reports/top-customers`, `/reports/product-revenue`).
3. **Environment Variables (Production & Preview)**
   - `VITE_SUPABASE_URL` = your production Supabase project URL (`https://<your-project-ref>.supabase.co`)
   - `VITE_SUPABASE_ANON_KEY` = your production Supabase `anon` public key
   - **Security Warning:** NEVER add `SUPABASE_SERVICE_ROLE_KEY` to Vercel frontend environment variables or client code.

---

## 5. `dev` -> `main` Release Procedure

Follow the branch protection workflow documented in `README.md`:

1. Confirm all Sprint topic branches are reviewed, tested, and merged into `dev`.
2. Verify `npx vitest run` and `npm run build` pass cleanly on `dev`.
3. Open a Release Pull Request from `dev` into `main`:
   - URL: `https://github.com/Mga-Nagmamahal/IM2-Project/compare/main...dev?expand=1`
   - Confirm `base: main <- compare: dev`.
   - Complete `.github/pull_request_template.md`, wait for required peer approval, and confirm status checks + Vercel Preview deployment pass.
4. Merge the Release PR into `main` to trigger the Vercel Production deployment.
5. Once Vercel assigns the live production URL, record it in `README.md` and verify OAuth redirect URLs match the exact production domain.

---

## 6. Post-Deployment Smoke Test Checklist

- [ ] Direct navigation / browser refresh (`F5`) on `/customers`, `/sales`, `/products`, `/admin`, `/reports/customer-sales`, `/reports/top-customers`, and `/reports/product-revenue` returns HTTP 200 without 404.
- [ ] Email/password login succeeds for `ACTIVE` users and blocks `INACTIVE` users (`/login?error=inactive`).
- [ ] Google OAuth sign-in redirects cleanly through `/auth/callback` and enforces the `ACTIVE` status guard.
- [ ] `USER`, `ADMIN`, and `SUPERADMIN` role/rights gating matches `docs/rights_matrix_27.md`.
- [ ] View-only pages (`Sales`, `Product Catalogue`, `Product Revenue`) render zero add/edit/delete controls.
- [ ] `/admin` disables Activate/Deactivate controls on `SUPERADMIN` rows (`'SUPERADMIN accounts cannot be modified'`) and RLS rejects any `SUPERADMIN` update attempt by `ADMIN`.
