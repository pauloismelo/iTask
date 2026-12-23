# ITask

Ticket and task management for a group of companies.

**Stack:** Next.js, TypeScript, Postgres, Prisma, Better Auth, Vercel.

## Start here

1. Copy the contents of this package, including the hidden `.claude` folder, into an empty folder. Run `git init` and open it in VS Code.
2. Install Node 22.18 or later, pnpm 10 and Docker.
3. Open Claude Code and run `/next-task`.
4. Review the result, then run `/next-task` again. There are 13 tasks.

You need the accounts in `docs/06-setup.md` before task T12. Until then everything runs locally.

## Documents

| File | Contains |
| --- | --- |
| `CLAUDE.md` | Rules and workflow for Claude Code |
| `docs/01-product-scope.md` | The complete MVP, all five stages |
| `docs/02-architecture.md` | How the parts fit together |
| `docs/03-data-model.md` | Tables, database roles and isolation |
| `docs/04-permissions.md` | Who can do what |
| `docs/05-audit-log.md` | What is recorded and how |
| `docs/06-setup.md` | GitHub, Supabase, Vercel and email setup |
| `docs/decisions.md` | Decisions made and still open |
| `docs/stage-1/spec.md` | What stage 1 builds |
| `docs/stage-1/tasks.md` | Ordered tasks |
| `docs/stage-1/test-plan.md` | Tests that prove stage 1 works |
| `docs/stage-1/reference/` | Schema, SQL and code to copy during the tasks |

## About the reference files

The schema, SQL, server code and security tests ran together on plain Postgres 16 with Next.js 16.5.3, Prisma 7.10.1 and Better Auth 1.7.31. All 18 tests passed.

Not yet run: Prisma's own migration command, the GitHub workflow, Docker Compose, and anything on Supabase or Vercel. Tasks T03, T04 and T12 check them.
# iTask
