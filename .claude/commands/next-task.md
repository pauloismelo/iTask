---
description: Do the unchecked tasks of the current stage one at a time, testing each and merging it into main
---

1. Read `docs/stage-4/spec-4a.md` and `docs/stage-4/tasks-4a.md`. Find the first unchecked task.
2. Read the documents that the task names.
3. Tell me in a few lines what you will change and which tests will prove it. If anything is unclear or contradictory, ask before writing code.
4. Create the task branch from an up-to-date `main`. Write the tests, then the code. Stay inside this task.
5. Run `pnpm check`, or the checks the task lists if that script does not exist yet. Fix failures at their cause. Never weaken or skip a test to make it pass.
6. Check the task off and commit with the task number, for example `G02: set a company's SLA`.
7. Push the branch, merge it into `main` and push `main`. Confirm that the Vercel deployment succeeded, and the CI run once it exists.
8. Summarize what changed, what I should try by hand on the live site, and anything you could not verify. Then go on to the next unchecked task without waiting for me, as `CLAUDE.md` says.
