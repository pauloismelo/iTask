---
description: Do the next unchecked stage 1 task, test it and stop for review
---

1. Read `docs/stage-1/spec.md` and `docs/stage-1/tasks.md`. Find the first unchecked task.
2. Read the documents that the task names.
3. Tell me in a few lines what you will change and which tests will prove it. If anything is unclear or contradictory, ask before writing code.
4. Write the tests, then the code. Stay inside this task.
5. Run `pnpm check`, or the checks the task lists if that script does not exist yet. Fix failures at their cause. Never weaken or skip a test to make it pass.
6. Check the task off and commit with the task number, for example `T05: add audited workspace service`.
7. Summarize what changed, what I should try by hand, and anything you could not verify. Then stop.
