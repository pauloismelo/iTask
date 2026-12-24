# Stage 2C tasks

Do them in order, one at a time, as in stage 1.

- [x] **C01. Change check** Service and route that say whether what the person can see on a board has changed, and nothing else. Security tests first: internal notes, their files and other people's tickets never change a User's answer, also queried as `itask_app`; another company gets the answer of a board that does not exist. A check writes no activity or audit entry, does not extend the session and records no `access.denied`. Do not continue if any fail.
- [x] **C02. Board table updates by itself** The browser asks at the pace in the spec, behind an ITask interface, and reloads through the server. The reload is not a view and does not extend the session. "Updates paused". Search, filters, scroll, focus, open forms and expanded subitems are kept. Deleted board, lost access and ended session.
- [x] **C03. Panel updates by itself** Ticket and subitem panels: fields, subitems, comments, mentions and files. Typed text and chosen files survive an update. Deleted ticket, subitem or comment being edited.
- [ ] **C04. Highlights and announcement** New and changed rows and comments, not one's own. Screen reader message and reduced motion.
- [ ] **C05. Editing conflicts** The server refuses saving over a value changed since editing began; the warning with **Keep mine** and **Use theirs**, also when the change arrives while typing.
- [ ] **C06. Final verification** Two-person journeys on desktop and phone, the number of queries and the time of a check, evidence, and a check on the live site.
