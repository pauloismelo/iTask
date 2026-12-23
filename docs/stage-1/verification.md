# Stage 1 verification

Evidence for each item of "Done when" in `spec.md`. Test files are in `tests/`. CI runs all of them on each push to `main`, before the deployment.

| Done when | Status | Evidence |
| --- | --- | --- |
| A person without an invitation cannot create an account | Verified | `integration/security.test.ts`: "blocks public sign-up", "rejects an expired invitation". `integration/invitations.test.ts`: "gives one answer for an expired, used, revoked or invented link" |
| A User or Technical cannot reach another company's data, even by calling the server directly | Verified | `integration/security.test.ts`, "company isolation" (row-level security, including concurrent requests). `integration/company-access.test.ts`. "Refuses … on every operation" in the company, people and invitation tests, which call the services without the interface. `e2e/journeys.spec.ts`: the other company answers 404 and the people page 403 |
| A data change is rolled back when its audit entry cannot be written | Verified | "Rolls the change back when the audit entry fails" in `security.test.ts`, and the matching test for companies, people and invitations |
| The application's database roles cannot edit or delete audit entries | Verified | `integration/security.test.ts`: "cannot be edited or deleted, even by an Administrator" |
| Every action in `docs/05-audit-log.md` has a test that finds its entry | Verified | All 20 actions appear in `tests/integration`. `unit/audit-actions.test.ts` keeps the catalog and the code equal. Views: `integration/activity.test.ts` |
| The full test suite passes on plain Postgres | Verified | Unit and integration tests, and the five journeys on desktop and phone sizes, on Postgres 16. CI uses the same plain image |
| Merging to `main` runs tests and migrations, then deploys to production | Verified | `deploy-production` in `.github/workflows/ci.yml` needs the `test` job and migrates before it deploys. First run: https://github.com/pauloismelo/iTask/actions/runs/51373183416 |
| The first Administrator can sign in to production and invite someone who receives the email | **Waiting** | Needs the Administrator's account and a real mailbox. The product owner checks it on the live site |

## Limits of this verification

- Isolation through a connection pooler was checked with a local PgBouncer in transaction mode, not with Supabase's pooler.
- The end-to-end journeys run locally and in CI against Mailpit, not against production or a real mail provider.

## Before launch

Not part of stage 1's "Done when":

- Approved privacy notice text in place of the placeholder.
- Production domain and sending address.
- Backups enabled on production and a restore tested.
- Verify the database server's certificate: the connection is encrypted, but the server's identity is not checked.
