# Stage 1 tasks

Do them in order, one at a time. Each ends with passing checks, a commit, a merge into `main` and a review.

## Foundation

- [x] **T01. Scaffold the app**
  - Run `create-next-app@16.5.3` in a temporary `.scaffold` folder: TypeScript, Tailwind, ESLint, App Router, `src`, alias `@/*`, pnpm, no git. It refuses to run in this folder because it already has files.
  - Move the result here without overwriting `README.md`, `CLAUDE.md`, `.env.example` or `docs`. Remove `.scaffold`. Name the package `itask`.
  - Add to `.gitignore`: `.env*` except `.env.example`, `src/generated`, Playwright output.
  - Add Prettier and scripts `typecheck`, `format` and `check`. Exclude `docs/**/reference` from TypeScript and ESLint.
  - Check: `pnpm lint`, `pnpm typecheck` and `pnpm build` pass.

- [x] **T02. Interface base and text**
  - Set up shadcn/ui and next-intl without language in the URL. Create `messages/en.json`.
  - Validate environment variables with Zod in `src/server/env.ts`, with clear errors. The build must work without database URLs.
  - Check: a sample page shows text from `messages/en.json`.

- [x] **T03. Database**
  - Read `docs/03-data-model.md`. Start `docker compose up -d` and copy `.env.example` to `.env`.
  - Install `prisma@7.10.1`, `@prisma/client@7.10.1`, `@prisma/adapter-pg@7.10.1`, `pg`, `dotenv`, `tsx` and `@types/pg`. Allow the build scripts of `prisma`, `@prisma/engines` and `esbuild` in `pnpm-workspace.yaml`.
  - Copy `schema.prisma` and `prisma.config.ts` from `reference/`.
  - Run `prisma migrate dev --name init --create-only`. Append all of `reference/security.sql` to the generated file, then run `prisma migrate dev`.
  - Add scripts: `db:migrate`, `db:roles` (sets the two local passwords from `.env.example`, and refuses any host other than localhost), and `postinstall` with `prisma generate`.
  - Check: a second `prisma migrate dev` reports nothing to change. If it proposes changes to the log tables, stop and report them.

- [x] **T04. Access layer and security tests**
  - Copy `db.ts`, `auth.ts`, `accept-invitation.ts`, `vitest.config.mts` and `security.test.ts` to the paths in their first lines. Install `better-auth@1.7.31` and `vitest`.
  - Create `src/server/email.ts` with an `EmailSender` interface over SMTP and `sendPasswordResetEmail`.
  - Add the Better Auth route at `src/app/api/auth/[...all]/route.ts`.
  - Copy `reference/ci.yml` to `.github/workflows/ci.yml`. Leave its two deploy jobs disabled until T12.
  - Check: all 18 security tests pass. **Do not continue if any fail.**

## Access

- [x] **T05. Actor, permissions and audit helpers**
  - `requireActor()` and `requireAdmin()`, loading the person on each request and rejecting deactivated ones.
  - `AuditAction` type from the catalog. Change `recordAudit()` to accept only those actions; let the tests use a real action.
  - One error type for denied access that also records `access.denied` in a new transaction.
  - An ESLint rule that blocks importing `authDb` outside `auth.ts`, `accept-invitation.ts` and `db.ts`.

- [x] **T06. Sign-in screens**
  - Sign-in, sign-out, forgot and reset password, change password, `proxy.ts`.
  - Same message for every kind of failed sign-in. Return addresses must be internal paths only.

- [x] **T07. Invitations**
  - Services: create, resend, revoke. Email template. Acceptance page that signs the person in.
  - `/admin/invitations`: list, create, resend, revoke.
  - `prisma/seed.ts` creates the first Administrator's invitation from `FIRST_ADMIN_EMAIL` and prints the link. It writes a `SYSTEM` audit entry and refuses to run if an active Administrator exists.
  - `/privacy` page with clearly marked placeholder text, and a version constant stored on acceptance.

## Administration

- [x] **T08. Companies**
  - Services and `/admin/companies`. Add a unique index on `lower(name)` in a new migration.

- [x] **T09. People**
  - Services and `/admin/people`: role, access, deactivate, reactivate, with every guard rail in `docs/04-permissions.md`.
  - Test two simultaneous attempts to remove the last two Administrators.

- [x] **T10. App shell**
  - Sidebar, company list, company home, account page, 403 and 404 pages, phone layout.

## Activity and delivery

- [x] **T11. Activity and maintenance**
  - Path tracker, `POST /api/activity`, `GET /api/cron/maintenance`, and a daily schedule in `vercel.json`.
  - Check: prefetched pages are not recorded.

- [ ] **T12. Deployment**
  - Requires `docs/06-setup.md`. Remove the temporary `migrate-production` job and the `MIGRATE_ENABLED` variable. Enable the production deploy job and turn off Vercel's own deploys in `vercel.json`. There is no preview environment.
  - Check: run the isolation checks through a transaction-mode pooler on a local database, and confirm the production Data API returns no data.

- [ ] **T13. Final verification**
  - Complete the end-to-end tests in `test-plan.md`.
  - Go through "Done when" in `spec.md`, with evidence for each item.
  - Update `CLAUDE.md` for stage 2 only after the product owner approves.
