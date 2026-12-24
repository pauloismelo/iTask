# Stage 2A tasks

Do them in order, one at a time, as in stage 1.

- [x] **A01. Data model and isolation** Tables, migration and row-level security for folders, boards, groups, statuses, columns and tickets. Security tests first: company isolation and Users seeing only their own tickets. Do not continue if any fail.
- [x] **A02. Folders and boards** Services, audit actions, company page.
- [x] **A03. Groups and statuses** Services and the board settings screen.
- [x] **A04. Tickets** Create and read services, numbering, visibility by role. Users must be able to read the name of an Administrator who requested or holds a ticket they see.
- [x] **A04b. Faster access rules**
  - Rewrite the row-level security policies so their checks run once per query, not once per row. A new migration; no access rule changes.
  - Today, listing a board of 5,000 tickets takes about 0.7 s in the database, for a Technical and for a User. Companies (233 ms with 9,000 of them) and people (1 s with 16,000) behave the same way.
  - Check: every isolation and security test passes unchanged, and the time is measured before and after on the same data.
- [x] **A05. Board table** Groups, rows, phone cards, new ticket form.
- [x] **A06. Working a ticket** Ticket panel, inline editing, moving between groups, take and assign, including two at the same moment.
- [x] **A07. Search and filters** On the board, within what the person can see.
- [x] **A08. Custom columns** Definitions, values and cells.
- [ ] **A09. Subitems**
- [ ] **A10. Delete and restore** Trash screen.
- [ ] **A11. Views and final verification** `board.viewed`, `ticket.viewed`, journeys, evidence.
