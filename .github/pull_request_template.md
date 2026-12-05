## What changed
<!-- Summarize the files added, modified, or removed and the behavior changed. -->
- 

## Why
<!-- Reference the PR # in SPEC.md and explain the problem solved or requirement fulfilled. -->
- 

## How to test
<!-- List the exact commands and manual verification steps run to confirm this PR works. -->
- `npm test`
- `npm run build`

## Checklist
- [ ] PR is scoped to a single task/PR in `SPEC.md` and targets `dev` (or is a Release PR from `dev` to `main`).
- [ ] `npm run build` passes with zero errors.
- [ ] `npm test` passes with zero failures.
- [ ] Zero `console.log` statements exist in `src/`.
- [ ] No `.env` file or `SUPABASE_SERVICE_ROLE_KEY` is included or committed.
- [ ] Table names, routes, and rights keys are imported from `src/constants/cmsContract.js` (when applicable).
- [ ] No `DELETE FROM` or `TRUNCATE` statements exist; all deletes are soft deletes (`record_status = 'INACTIVE'`) (when applicable).
- [ ] View-only tables/pages contain zero add/edit/delete policies or button markup (when applicable).
