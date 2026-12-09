## What changed
- 

## Why
- 

## How to test
- `npx vitest run`
- `npm run build`

## Checklist
- [ ] PR targets `dev` (or is a Release PR from `dev` to `main`).
- [ ] `npm run build` passes with zero errors.
- [ ] `npx vitest run` passes with zero failures.
- [ ] Zero `console.log` statements exist in `src/`.
- [ ] No `.env` file or secret keys are committed.
- [ ] No hard deletes (`DELETE FROM` / `TRUNCATE`); soft deletes only (`record_status = 'INACTIVE'`).
- [ ] View-only tables/pages contain zero add/edit/delete policies or button markup.