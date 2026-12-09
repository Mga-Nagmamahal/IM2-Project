# HOPE, Inc. CMS

Customer Management System built with Vite 6, React 18, React Router v6, Tailwind CSS v4 (`@tailwindcss/vite`), and Supabase (Auth + PostgreSQL with Row Level Security).

## Click the link to access the website
https://mga-nagmamahal.github.io/IM2-Project/

## Key Features & Engineering Guarantees

- **Canonical 10-Table Schema:** 5 Domain tables (`customer`, `sales`, `product`, `"salesDetail"`, `"priceHist"`) + 5 Rights & Auth tables (`"user"`, `"Module"`, `user_module`, `rights`, `"UserModule_Rights"`), plus 3 read-only PostgreSQL views (`product_current_price`, `customer_sales_summary`, `product_revenue`).
- **3-Tier RBAC & 9 Granular Rights:** Supports `USER`, `ADMIN`, and `SUPERADMIN` across 4 modules (`Cust_Mod`, `Sales_Mod`, `Prod_Mod`, `Adm_Mod`) and 9 toggleable permissions (`CUST_VIEW`, `CUST_ADD`, `CUST_EDIT`, `CUST_DEL`, `SALES_VIEW`, `SD_VIEW`, `PROD_VIEW`, `PRICE_VIEW`, `ADM_USER`).
- **Authentication & Approval Guard:** Email/Password and Google OAuth (`/auth/callback`) with automatic `INACTIVE` provisioning via `on_auth_user_created` (`public.provision_new_user()`) and admin activation before sign-in is permitted.
- **Soft-Delete Lifecycle & Audit Stamps:** Zero `DELETE FROM` or `TRUNCATE` operations anywhere in migrations or client services; customer and user deactivations use `record_status = 'INACTIVE'` with `Asia/Manila` audit stamps and admin recovery on `/deleted-customers`.
- **View-Only Financial Integrity & `SUPERADMIN` Protection:** `sales`, `"salesDetail"`, `product`, `"priceHist"`, and `/reports/*` are strictly read-only across all roles (`SELECT`-only RLS + zero mutation UI controls), and `SUPERADMIN` accounts cannot be modified by `ADMIN` users at UI, service, or PostgreSQL RLS layers.

## Team Role Mapping

| Role | Module Ownership | Scope |
| :--- | :--- | :--- |
| **P1 — Project Lead + DB Engineer** | **M1 + M3** | Scaffold, 10-table schema & migrations (`001`–`010`), SQL views, RLS policies, service APIs, Vercel deployment |
| **P2 — Frontend Developer** | **M2** | AppShell/Sidebar/Navbar, Auth UI, Customer CRUD modals, Read-Only Sales & Products, Reports + CSV export, Admin UI |
| **P3 — Rights & Auth Specialist** | **M4** | `AuthContext`, Email & Google OAuth services, `UserRightsContext`, `RightGate`, Sidebar/Route/Action rights gating, `SUPERADMIN` guard |
| **P4 — QA / Documentation Specialist** | **M5** | Vitest/RTL test suites (27-case matrix, soft-delete, E2E acceptance), Sprint logs, User Manual, 12-Slide Defense Deck |

## Local Setup & Verification

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env` and populate your Supabase project credentials (never commit `.env` and never use `SUPABASE_SERVICE_ROLE_KEY` in client code):
   ```env
   VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<your-supabase-anon-key>
   ```
3. **Run local development server:**
   ```bash
   npm run dev
   ```
4. **Run automated tests & production build:**
   ```bash
   npx vitest run
   npm run build
   ```

## Final Documentation & Audit Index

- [User Manual](docs/user_manual.md) — System overview, login/registration & `INACTIVE` approval flow, role-by-role walkthrough (`USER`, `ADMIN`, `SUPERADMIN`), and troubleshooting FAQ.
- [12-Slide Defense Presentation Deck](docs/presentation_slides.md) — Complete defense-ready slide outline with architecture, ERD, 27-case RBAC, RLS, live demo script, verification metrics, and speaker notes.
- [Final RLS & Database Security Audit](docs/final_rls_audit.md) — Complete 10-table RLS audit (20 policies, 0 `DELETE` policies), `SECURITY DEFINER SET search_path = ''` check, migration hygiene (`001`–`010`), and backup checklist.
- [Entity-Relationship Diagram (ERD)](docs/erd.md) — Mermaid ERD and PK/FK mapping for all 10 tables.
- [27-Case RBAC Rights Matrix](docs/rights_matrix_27.md) — Verification matrix covering `3` roles × `9` rights.
- [Production Deployment Checklist](docs/deployment_checklist.md) — Ordered Supabase migrations, Google Cloud Console & Supabase OAuth redirect setup, and Vercel SPA deployment guide.
- Sprint Logs: [Sprint 1](docs/sprint1_log.md) | [Sprint 2](docs/sprint2_log.md) | [Sprint 3](docs/sprint3_log.md)

## Branch Protection & Git Workflow

All code changes follow the guarded promotion pipeline:

```text
feature/* -> dev -> release PR -> main
```

### Branch Roles

- **`main`** — Production-ready release branch. Accepts merges **only** from `dev` via a Release PR.
- **`dev`** — Active integration branch. Accepts merges **only** from topic branches via Pull Request.
- **`feature/*`** *(and sprint prefixes such as `feat/*`, `fix/*`, `chore/*`, `db/*`, `test/*`, `docs/*`)* — Short-lived working branches created from `dev` for a single PR in `SPEC.md`.

### Pull Request Workflow

1. **Sync `dev` and create a topic branch:**
   ```bash
   git checkout dev
   git pull origin dev
   git checkout -b feature/<short-name>
   ```
2. **Implement and verify locally:**
   - Keep changes scoped to a single PR.
   - Ensure `npm run build` and `npx vitest run` pass with zero `console.log` statements in `src/`.
3. **Open a Pull Request into `dev`:**
   - Target `dev` (never `main` directly from a feature branch).
   - Fill out all sections of `.github/pull_request_template.md`: **What changed**, **Why**, **How to test**, and **Checklist**.
4. **Review and merge to `dev`:**
   - Wait for peer review approval and passing checks, then merge into `dev` and delete the merged topic branch.

### `dev` -> `main` Release Instructions

Once all Sprint PRs are merged and verified on `dev`:

1. **Verify `dev` locally:**
   ```bash
   git checkout dev
   git pull origin dev
   npx vitest run
   npm run build
   ```
2. **Confirm pre-release security & deployment checklist:**
   - Review [docs/final_rls_audit.md](docs/final_rls_audit.md) and [docs/deployment_checklist.md](docs/deployment_checklist.md).
   - Confirm Supabase migrations `001`–`010` are applied, automated/manual database backups are verified, and `vercel.json` SPA rewrites (`/(.*) -> /index.html`) are present.
3. **Open the Release Pull Request (`dev -> main`):**
   - Open `https://github.com/Mga-Nagmamahal/IM2-Project/compare/main...dev?expand=1`.
   - Confirm `base: main <- compare: dev`, complete `.github/pull_request_template.md`, wait for required approving review and passing checks, and merge into `main`.
4. **Post-Merge Production Smoke Check:**
   - Confirm Vercel Production deploys from `main` using `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
   - Verify Google Cloud Console and Supabase Auth redirect URLs include `https://<your-vercel-domain>.vercel.app/auth/callback` and refresh deep links (`/customers`, `/reports/top-customers`, `/admin`) return HTTP 200.

### Recommended GitHub Branch Protection Rules

Apply the following protections on both `main` and `dev` in GitHub Repository Settings:

| Rule | `dev` | `main` |
| --- | --- | --- |
| Require a pull request before merging | Enabled (no direct pushes) | Enabled (Release PRs from `dev` only) |
| Require approving reviews | At least 1 approval | At least 1 approval |
| Dismiss stale pull request approvals when new commits are pushed | Enabled | Enabled |
| Require status checks to pass before merging | Enabled (`npm test`, `npm run build`) | Enabled (`npm test`, `npm run build`) |
| Require branches to be up to date before merging | Enabled | Enabled |
| Allow force pushes | Disabled | Disabled |
| Allow branch deletions | Disabled | Disabled |
