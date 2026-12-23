# Setup

These steps need your own accounts. Do them before task T12. The production database is already needed before T06; CI migrates it once the repository variable `MIGRATE_ENABLED` is `true`. Never commit or paste a secret into a chat.

## 1. GitHub

1. Create a private repository and push the project.
2. Protect `main` against force pushes and deletion. Do not require a pull request: finished tasks are merged and pushed directly.
3. Create an environment named `production`. Add these secrets to it:

| Secret | Value |
| --- | --- |
| `MIGRATION_DATABASE_URL` | Production owner connection |
| `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | From Vercel |

4. Create an environment named `preview` with its own `MIGRATION_DATABASE_URL`.

## 2. Supabase

Create two projects, `itask-production` and `itask-preview`. Preview must never use production data.

In each project:

1. Turn off the Data API in the project settings. ITask does not use it.
2. After the first migration has run, open the SQL editor and set strong, different passwords:

```sql
ALTER ROLE itask_app LOGIN PASSWORD '<generated>';
ALTER ROLE itask_auth LOGIN PASSWORD '<generated>';
```

3. Build the connection URLs. Copy host names from the project's **Connect** panel.

| Variable | Role | Connection |
| --- | --- | --- |
| `DATABASE_URL` | `itask_app.<project-ref>` | Shared pooler, transaction mode, port 6543 |
| `AUTH_DATABASE_URL` | `itask_auth.<project-ref>` | Shared pooler, transaction mode, port 6543 |
| `MIGRATION_DATABASE_URL` | `postgres.<project-ref>` | Shared pooler, session mode, port 5432 |

Percent-encode special characters in passwords. Follow Supabase's current instructions for SSL.

4. Check that backups are enabled on production, and test a restore before launch.

## 3. Email

Choose any provider that offers SMTP. Verify your sending domain, then set `SMTP_URL` and `EMAIL_FROM`.

## 4. Vercel

1. Import the repository and choose a region close to the database.
2. Add the variables from `.env.example` for Production and Preview, with different values. **Do not add `MIGRATION_DATABASE_URL`**: the running app must not hold the owner credentials.
3. Pull requests get previews from Vercel automatically. Production is deployed by GitHub Actions, after tests and migrations pass.

Stage 1 needs one daily scheduled job. Stage 4 checks SLA deadlines every few minutes, which requires a paid Vercel plan.

## 5. First Administrator

Run once, from your computer, with the production owner URL set only for this command:

```sh
MIGRATION_DATABASE_URL='<production owner URL>?uselibpqcompat=true&sslmode=require' BETTER_AUTH_URL='https://<your domain>' \
  FIRST_ADMIN_EMAIL='<email>' pnpm db:seed
```

It prints a single-use link. Open it to create the account.
