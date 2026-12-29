# Setup

These steps need your own accounts. Do them before task T12. Never commit or paste a secret into a chat.

## 1. GitHub

1. Create a private repository and push the project.
2. Protect `main` against force pushes and deletion. Do not require a pull request: finished tasks are merged and pushed directly.
3. Create an environment named `production`. Add these secrets to it:

| Secret | Value |
| --- | --- |
| `MIGRATION_DATABASE_URL` | Production owner connection |
| `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | From Vercel |


## 2. Supabase

Create the production project. There is no preview environment.

In it:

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
2. Add the variables from `.env.example` for Production. **Do not add `MIGRATION_DATABASE_URL`**: the running app must not hold the owner credentials.
3. Vercel's own Git deploys are off in `vercel.json`. GitHub Actions deploys each push to `main`, after tests and migrations pass.

Vercel runs one daily maintenance job. The check of SLA targets and notification emails runs from GitHub Actions: see below.

## Scheduled check of SLA alerts and emails

`.github/workflows/notify.yml` asks the live app every 5 minutes. It needs one value in two places:

1. In your own terminal, generate a secret: `openssl rand -hex 32`.
2. In Vercel, set `CRON_SECRET` to it for Production. It takes effect on the next deploy.
3. In GitHub, set a secret named `CRON_SECRET` to the same value in the `production` environment: **Settings → Environments → production**, or `gh secret set CRON_SECRET --env production`, which asks for it without showing it.

Until the GitHub secret exists, the job does nothing. A failed run means the two values differ or the app did not answer. GitHub turns schedules off after 60 days without activity in a public repository: turn it on again in the **Actions** tab.

## Help assistant (optional)

Without this, ITask runs with no chat button (docs/chatbot/spec.md).

1. Create an account at https://openrouter.ai, add a little credit and, in the privacy settings, turn off providers that train on your data.
2. Create an API key for production, and give it a spending limit.
3. In the Vercel project, under Settings, Environment Variables, add for Production: `OPENROUTER_API_KEY` (mark it Sensitive) and `OPENROUTER_MODELS` = `google/gemma-4-31b-it,recursive/flint-v1.1:free`.
4. Deploy again: rerun the `deploy-production` job of the last CI run of `main`, or push.

## 5. First Administrator

Run once, from your computer, with the production owner URL set only for this command:

```sh
MIGRATION_DATABASE_URL='<production owner URL>?uselibpqcompat=true&sslmode=require' BETTER_AUTH_URL='https://<your domain>' \
  FIRST_ADMIN_EMAIL='<email>' pnpm db:seed
```

It prints a single-use link. Open it to create the account.

## File storage (Cloudflare R2)

1. Turn on R2 in the Cloudflare account. It may ask for a card, also for the free tier.
2. Create the bucket `itask-files`. Leave public access off.
3. In the bucket's settings, add this CORS policy:

```json
[{ "AllowedOrigins": ["https://itask-omega.vercel.app"], "AllowedMethods": ["PUT"], "AllowedHeaders": ["Content-Type"], "MaxAgeSeconds": 3600 }]
```

4. Create an R2 API token with **Object Read & Write**, limited to that bucket. It shows the access key, the secret and the endpoint once.
5. In Vercel, add for Production only, as sensitive: `S3_ENDPOINT`, `S3_REGION` (`auto`), `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`. GitHub does not need them.
6. To check the configuration, put the same five lines in `.env.r2` (ignored by Git) and run `pnpm storage:check`. Delete the file afterwards.

Locally, `docker compose up -d` starts a server with the same API; run `pnpm storage:setup` once. A change of production domain changes the CORS policy.
