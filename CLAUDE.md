# ITask

Ticket and task management for a group of companies, modeled on how monday boards work. Each company is a workspace. The interface, emails, code and commits are in English.

@AGENTS.md

## Current stage

**Stage 4C: emails and SLA alerts.** Build only what `docs/stage-4/spec-4c.md` describes. Reports belong to stage 5: do not add tables, screens or placeholder code for them. Stages 1, 2, 3, 4A and 4B are complete and must keep working.

**Now also: the landing page**, asked for by the product owner on 2026-12-29. It is described in `docs/landing/spec.md` and its tasks are in `docs/landing/tasks.md`, which come first; I04 and I05 of stage 4C stay pending.

**And the help center**, asked for by the product owner on 2026-12-29: `docs/help/spec.md`, with its tasks in `docs/help/tasks.md`. A change to what a person sees or can do also updates the articles in `content/help/`.

**Next: the help assistant**, asked for by the product owner on 2026-12-29: `docs/chatbot/spec.md`, with its tasks in `docs/chatbot/tasks.md`, which come before I04 and I05. It is on only when its OpenRouter variables are set.

## Read before working

| When | Read |
| --- | --- |
| Always | `docs/stage-4/spec-4c.md`, `docs/stage-4/tasks-4c.md` |
| Changing anything 2A built | `docs/stage-2/spec.md` |
| Changing anything 2B built | `docs/stage-2/spec-2b.md` |
| Changing anything 2C built | `docs/stage-2/spec-2c.md` |
| Changing anything 3A built | `docs/stage-3/spec-3a.md` |
| Changing anything 3B built | `docs/stage-3/spec-3b.md` |
| Changing anything 3C built | `docs/stage-3/spec-3c.md` |
| Touching the database | `docs/03-data-model.md` |
| Touching access rules | `docs/04-permissions.md` |
| Changing anything 4A built | `docs/stage-4/spec-4a.md` |
| Changing anything 4B built | `docs/stage-4/spec-4b.md` |
| Changing any data | `docs/05-audit-log.md` |
| Choosing a library or pattern | `docs/02-architecture.md`, `docs/decisions.md` |
| Writing tests | "Tests" in `docs/stage-4/spec-4c.md`, `docs/stage-1/test-plan.md` |

## How to work

1. Take the first unchecked task in `docs/stage-4/tasks-4c.md`. Do one task at a time, on its own branch from an up-to-date `main` (for example `i01-switch`).
2. Write its tests first, then the code.
3. Run `pnpm check`. The task is done only when it passes.
4. Check the task off and commit. Push the branch, merge it into `main` and push `main`, so `main` is always up to date and live on Vercel (https://itask-omega.vercel.app).
5. Confirm that the CI run of `main` succeeded, including its `deploy-production` job, which deploys to Vercel. Fix a failure before going on.
6. Report what changed and what to try on the live site, then go on to the next unchecked task without waiting. Stop only when the tasks of the stage are done, a document is wrong or two disagree, a decision or a secret is needed from the product owner, or a step cannot be undone.

Never merge or push to `main` while `pnpm check` fails or a task is unfinished.

If a document is wrong or two documents disagree, stop and ask. Do not resolve it silently. When a decision changes, update the document in the same commit.

## Commands

| Command | Does |
| --- | --- |
| `docker compose up -d` | Local Postgres, Mailpit (http://localhost:8025) and file storage |
| `pnpm dev` | App at http://localhost:3000 |
| `pnpm check` | Lint, types, unit and integration tests |
| `pnpm test:e2e` | Playwright |
| `pnpm db:migrate` | Create and apply a migration locally |
| `pnpm db:roles` | Set local passwords for the two runtime roles |
| `pnpm storage:setup` | Create the local file bucket, once |
| `pnpm db:seed` | Create the first Administrator's invitation |

These scripts are created in tasks T01 to T04.

## Rules that must never break

1. **Every query for a signed-in person runs inside `withActor()`.** It sets the identity that row-level security reads. Never export or import the raw client.
2. **`authDb` is only for Better Auth and invitation acceptance.** It bypasses company isolation.
3. **Every data change calls `recordAudit()` in the same transaction.** If the audit entry fails, the change must fail. Bookkeeping that `docs/05-audit-log.md` lists is not audited.
4. **Write audit entries with `createMany`, not `create`.** `create` reads the row back, which non-Administrators may not do, so it fails.
5. **Check permission on the server in every action and route.** Hiding a button is not a check, and neither is `proxy.ts`.
6. **Derive the person, role and company access from the session and database.** Never trust them from the request.
7. **Stay portable.** No `@supabase/*` packages, `auth.uid()`, Supabase roles or Supabase-only extensions.
8. **Never log or return** passwords, password hashes, session tokens, invitation tokens or reset links.
9. **Never edit a migration that has been merged.** Add a new one.
10. **All interface text lives in `messages/en.json`.** Help articles are documents, in `content/help/`.

## Code conventions

- Server code lives in `src/server` and starts with `import "server-only"`, except modules imported by tests or scripts.
- Pages and actions call services in `src/server/<domain>/`. Business rules, permission checks and audit calls live in the service.
- Validate every input with Zod at the server boundary.
- Server Actions return `{ ok: true, data }` or `{ ok: false, code }`. The interface turns the code into text.
- Send email after the transaction commits, never inside it.
- Next.js 16 uses `proxy.ts`, not `middleware.ts`. Check the installed documentation before using a Next.js API.
- Stay on Prisma 7. Better Auth does not accept Prisma 8 yet, and `pnpm add prisma` without a version installs a pre-release of it.
