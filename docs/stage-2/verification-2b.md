# Stage 2B verification

Evidence for each behavior in `spec-2b.md`. Test files are in `tests/`. CI runs all of them on each push to `main`, before the deployment.

"Journeys" means `e2e/journeys.spec.ts`, run on a desktop and a phone size against a production build.

## What the spec asks of the tests

| Spec | Status | Evidence |
| --- | --- | --- |
| Every service: works for the allowed role, fails for each other role, writes the right entry, changes nothing if the entry fails | Verified | `integration/comments`, `files`, `file-columns`, `file-trash` tests. Each has cases that turn the audit log off |
| A User cannot read an internal note, its mentions or files, by page, address or server call, even querying the database as `itask_app` | Verified | `comments-isolation.test.ts` (notes and mentions, in the database), `files.test.ts`: "hides the files of an internal note and of a deleted comment". Journeys: the note is not on the User's page, and its file's address answers 404 |
| A User cannot get an upload or download link for another person's ticket | Verified | `files.test.ts`: "is refused for another person's ticket and another company", the download case, and "shows another User nothing of an attached file". `file-columns.test.ts`, `comments.test.ts` for subitems |
| A file of the wrong size or content is never attached | Verified | `files.test.ts`, "what arrives" and "files in a comment". `unit/file-content.test.ts` |
| Each row of the status table | Verified | `comments-isolation.test.ts`, "a comment and the status" (the database), `comments.test.ts`, "the status" (the service) |
| Journeys: a ticket with a file; an internal note, a reply and Waiting on User; the User sees only the reply and answers, and the ticket returns to In Progress; an Administrator deletes and restores a comment | Verified | Journeys, desktop and phone |

## Behavior

| Area | Status | Evidence |
| --- | --- | --- |
| Comments on tickets and subitems: text limit, links, order, "edited" | Verified | `comments.test.ts`, `comments-isolation.test.ts`, `unit/links.test.ts`, journeys |
| Internal notes: who reads them, fixed once published | Verified | `comments-isolation.test.ts`, journeys |
| Editing by the author only; delete and restore by Administrators | Verified | `comments.test.ts`, journeys |
| Mentions: who may be mentioned, also from a subitem's ticket | Verified | `comments.test.ts` and `comments-isolation.test.ts`, "mentions"; `unit/mentions.test.ts`; journeys, by keyboard |
| Subitem panel | Verified | Journeys: "the Technical breaks a ticket into subitems" |
| Files: 25 MB, allowed types, 10 per comment, per new ticket and per column value | Verified | `files.test.ts`, `file-columns.test.ts` |
| Links for one file, random storage keys, downloads under the file's name | Verified | `files.test.ts` against a real S3-compatible server |
| Signed links never logged or audited | Verified | `files.test.ts`: "never writes a signed link into the audit or activity logs". Application logs were not searched |
| File column: staff add and remove, others read; a removed column hides its files | Verified | `file-columns.test.ts`, journeys |
| Deleted files hidden, never erased; restore | Verified | `file-trash.test.ts`, journeys |
| Uploads never attached are removed after 24 hours | Verified | `file-trash.test.ts`, "uploads nobody attached", which runs the daily job |
| Downloads written to the activity log | Verified | `files.test.ts`. Kept 12 months by the same purge as other views |
| Archived companies are read-only: only Administrators see them, and they can still download | Verified | A case in each service's tests |
| Every new audit action has a test that finds its entry | Verified | `comment.*` and `file.*` appear in `integration` tests. `unit/audit-actions.test.ts` keeps the catalog and the code equal |
| Cloudflare R2: upload, download and browser access from the live address | Verified 2026-12-24 | `pnpm storage:check` against the production bucket, run by the product owner |
| Keyboard | Partly | Journeys use it for mentions and for leaving an edit. Not every control was walked through, and no screen reader was tried |

## Measured

On a local database, in rolled-back transactions:

| Query | Time |
| --- | --- |
| Listing 4,000 comments of a ticket, out of 50,000 (B02) | 4 ms |
| The File column of a board with 5,000 tickets and files, for a Technical and for a User (B10) | 41 ms, 31 ms (first run, with a cold cache, 114 ms) |

## Live site

Checked on 2026-12-24.

- By the product owner, signed in, who reported everything working: a ticket opened with files and their download; an internal note with a file, hidden from the User; a reply with a mention, Waiting on User, and the return to In Progress; deleting and restoring a comment and a file; adding and removing in a File column; sending from a phone.
- Without signing in: the sign-in page answers 200, a file address 401 and the daily job's address 401.

## Limits of this verification

- Journeys run locally and in CI, not against production, and use SeaweedFS in place of R2.
- No record of a real HEIC photo or a file close to 25 MB being tried.
- The daily job was not seen removing an expired upload in production.
- Files are not scanned for viruses.
- If an Administrator deletes the only file of a comment with no text, the empty comment stays.
- Others' changes appear after a reload. Live updates are part 2C.

## Still open before launch

As listed in `../stage-1/verification.md`: privacy notice text, production domain and sending address, backups with a tested restore, and verifying the database server's certificate. A new domain also needs the bucket's CORS rule updated.
