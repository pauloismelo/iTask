# Architecture

The browser never talks to the database. Every read and write goes through the Next.js server, so each outside service can be replaced on its own. The one exception, from stage 2B, is the bytes of a file: the browser sends them to and receives them from storage directly, through a short-lived link that the server issues after checking permission.

```
Browser
   |  pages, Server Actions, /api routes
Next.js server on Vercel
   |-- withActor() --> role itask_app  --+
   |-- authDb -------> role itask_auth --+--> Postgres (on Supabase today)
   |-- EmailSender --> any SMTP provider
```

## Stack

| Part | Choice | Version tested |
| --- | --- | --- |
| Framework | Next.js, App Router, React 19 | 16.5.3 |
| Database access | Prisma with `@prisma/adapter-pg` | 7.10.1 |
| Sign-in | Better Auth, email and password | 1.7.31 |
| Interface | Tailwind 4, shadcn/ui | Tailwind 4.3.3 |
| Text | next-intl, English only, no language in the URL | 4.17.5 |
| Validation | Zod | 4.6.7 |
| Email | nodemailer over SMTP | 11.1.0 |
| Tests | Vitest, Playwright | Vitest 5.1.2 |

## Folders

```
messages/en.json
content/help/             user guide, one Markdown file per article
video/                   the landing page's video (Remotion), a package of its own
prisma/                  schema, migrations, seed
src/app/(auth)/          sign-in, forgot-password, reset-password, invite/[token]
src/app/welcome/         public landing page, served at / to visitors
src/app/(app)/           signed-in area
src/app/(app)/admin/     companies, people, invitations
src/app/api/             auth, activity, cron
src/components/
src/lib/                 code shared by browser and server
src/proxy.ts             redirect to sign-in
src/i18n/                next-intl setup
src/server/db.ts         withActor, authDb, recordAudit
src/server/auth.ts
src/server/actor.ts      requireActor, requireAdmin
src/server/errors.ts     AccessDeniedError
src/server/audit-actions.ts  the actions recordAudit accepts
src/server/email.ts
src/server/<domain>/     services
tests/unit  tests/integration  tests/e2e
```

## Path of a request

1. `proxy.ts` sends people without a session cookie to sign-in. This is convenience, not security.
2. The page or action calls `requireActor()`, which validates the session and loads the person. It rejects deactivated people.
3. It validates the input with Zod and calls a service.
4. The service opens `withActor()`, checks permission, makes the change and calls `recordAudit()`.
5. The transaction commits. Emails go out afterwards.

The help assistant adds one outside call: the server sends the question, and the guide's sections for the person's role, to OpenRouter (docs/chatbot/spec.md).

## Two layers of protection

The service checks permission and gives clear errors. Row-level security in Postgres then applies company isolation again, so a forgotten filter returns nothing instead of another company's data.

`app.user_id` is set with `set_config(..., true)`, which limits it to one transaction. That makes it safe with a transaction-mode connection pooler.

## Portability

To leave Supabase: dump, restore, set the two role passwords, and change three connection URLs. Sign-in data moves with the database because Better Auth stores it there. CI runs on plain Postgres to keep this true.

File storage (stage 2B) is Cloudflare R2, used only through its S3-compatible API. Live updates (stage 2C) use no outside service: the browser asks the server, behind an ITask interface, whether what the person can see has changed, and the answer carries no content. The browser then reloads through the server.
