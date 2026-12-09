# HOPE, Inc. CMS

Customer Management System built with Vite, React 18, React Router v6, Tailwind CSS v4, and Supabase.

## Live Deployment

- **Production URL:** https://im-2-project-omega.vercel.app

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
   - Ensure `npm run build` and `npm test` pass with zero `console.log` statements in `src/`.
3. **Open a Pull Request into `dev`:**
   - Target `dev` (never `main` directly from a feature branch).
   - Fill out all sections of `.github/pull_request_template.md`: **What changed**, **Why**, **How to test**, and **Checklist**.
4. **Review and merge to `dev`:**
   - Wait for peer review approval and passing checks, then merge into `dev` and delete the merged topic branch.
5. **Promote `dev` to `main` via Release PR:**
   - Once a sprint or milestone on `dev` is verified, open a **Release PR** from `dev` into `main`, complete final review and checks, and merge into `main`.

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
