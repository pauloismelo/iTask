# Stage 1 test plan

Integration tests run against real Postgres, never a mock, because isolation and audit guarantees live in the database.

| Level | Tool | Covers |
| --- | --- | --- |
| Unit | Vitest | Validation, time zones, permission rules, path cleaning |
| Integration | Vitest and Postgres | Services, isolation, audit, sign-in |
| End to end | Playwright and Mailpit | Main journeys on desktop and phone sizes |

## Already written

`reference/security.test.ts` has 18 tests: company isolation, 40 concurrent requests without mixed identities, blocked role escalation, protected passwords and sessions, audit rollback and immutability, view retention, blocked sign-up, single-use invitations, password reset, sign-in limits and deactivation.

## To write with each task

**Every service that changes data**

1. It works for the allowed role.
2. It fails for each other role, even when called directly.
3. It writes the expected audit entry, with correct before and after values.
4. If the audit entry fails, nothing changes.

**Invitations:** expired, used, revoked and invented tokens give the same answer. Resending kills the old link. A failed email leaves an invitation that can be resent. Emails differing only in case count as the same.

**People:** last Administrator protected, including at the same moment. No self-deactivation. Sessions end after a role change or deactivation.

**Activity:** another person's ID or an inaccessible company in the request is ignored. Tokens and query strings are never stored.

**Maintenance:** 401 without the correct secret. Running twice is harmless.

## End-to-end journeys

1. First Administrator accepts the seed invitation, creates two companies, and invites a User to one.
2. The User opens the emailed link, sets a password, and sees only that company. Opening the other company's address gives a 404.
3. The User signs out, recovers the password by email and signs in again.
4. The Administrator deactivates the User, whose open page stops working on the next action.
5. A User opening `/admin/people` directly gets a 403.
