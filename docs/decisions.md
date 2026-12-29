# Decisions

## Made

| Topic | Decision | Why |
| --- | --- | --- |
| Hosting | Vercel, with Postgres on Supabase | Automatic deploys, and the database can move later |
| Supabase features | Database only in stage 1 | Avoids lock-in |
| Sign-in | Better Auth instead of Supabase Auth | Accounts live in our own database |
| Isolation | Server checks plus standard row-level security | A forgotten filter must not leak another company's data |
| Database roles | Separate app and sign-in roles | Neither can do the other's job |
| Roles | One per person, in every company | Product decision |
| Invitations | Own table and flow, public sign-up disabled | Account, access and audit entry are created together |
| Email | SMTP behind an interface | Works with any provider |
| Production deploy | GitHub Actions runs tests, migrations, then deploys | The app never starts before its database is ready |
| Delivery of tasks | Each task is pushed and merged into `main` before review | The live site always shows the current state |
| Review between tasks | None required; the next task starts when the last one is live | Product decision (2026-12-24) |
| Preview environment | None. Vercel's Git deploys are off for every branch | Product decision; a preview without its own database could reach production data |
| Connection pooler | Isolation is checked through a local transaction-mode pooler, not through Supabase's | Without a preview, a check there would leave permanent test entries in production |
| Sign-in forms | Call `/api/auth` from the browser, not Server Actions | Better Auth limits attempts only over HTTP |
| Next.js Cache Components | Off, with `experimental.authInterrupts` on | With it on, refused pages answered 200; the spec and test plan need real 403 and 404 |
| Prisma | Stay on 7 | Better Auth 1.7 does not accept 8 |
| User reply in Waiting on User | The ticket returns to In Progress | Product decision; it is not forgotten while the SLA is paused |
| Internal notes | Comments can be hidden from Users | Product decision; delivered in 2B |
| Reference monday board | None. The layout follows monday's general table view | Product decision |
| Returning a taken ticket | Not possible; an Administrator reassigns | Product decision |
| Closing and deleting tickets | Technical or Administrator closes; Administrator deletes | Product decision |
| Search and filters | Run in the browser over the tickets the board already holds | Nothing a person cannot see can appear, and typing needs no request |
| Person column | Anyone with access to the company; Technicals may therefore name Administrators | Product decision |
| Where subitems show | Under their ticket in the table, and in its panel | Product decision, as monday does |
| Stage 2 delivery | Three parts: boards and tickets, comments and files, live updates | Each part is used before the next |
| File storage | Cloudflare R2, through the S3 API | Free egress, and the provider can change |
| File transfer | Browser to storage with short-lived links, up to 25 MB | Vercel Functions accept only 4.5 MB per request |
| File types | A list of allowed types; content is checked, not scanned for viruses | Product decision |
| Where files attach | New tickets, comments and File columns | Product decision |
| Editing comments | The author edits the text; only Administrators delete and restore | Product decision |
| User comment on a Closed ticket | Refused | Product decision |
| Subitem comments and files | Yes, in a panel of their own | Product decision |
| Comment text | Plain text with mentions; a User mentions only people already in the ticket, and on a subitem also those in its ticket | Product decision; Users learn no new names |
| Live updates | The browser asks every few seconds; no push service | Nothing new to hire or secure, and a push service can replace it later |
| Screens that update by themselves | The board table and the open panel | Product decision |
| How a change appears | The screen updates and highlights it | Product decision |
| Two people editing a typed field | Warn before overwriting; the server refuses too | Product decision |
| Reading what a screen shows | One snapshot (repeatable read) | A removal between two queries of one read made the screen fail |
| Row being typed in | It stays in place until left, even if moved or filtered out | Drawing it elsewhere would lose the typed text |
| Update checks and sessions | A check neither counts as a view nor extends the session | A forgotten open tab must not stay signed in |
| What extends a session | Opening a page (reported by the browser) and actions; drawing a page does not | A screen is also drawn again on its own, after other people's changes |
| Stage 3 delivery | Three parts: Kanban, Calendar, Timeline | Each part is used before the next |
| Views | For everyone who sees the board; a User only reads | Product decision |
| Moving a card | Drag and drop, and a status list on the card | Product decision; the list serves keyboard and phone |
| Dates for Calendar and Timeline | A Date or Timeline column chosen by the viewer; no due date field | Product decision |
| Calendar period | Month only, weeks from Monday | Product decision |
| Changing a date on the Calendar | Drag and drop, and date fields on the ticket | Product decision |
| Timeline on the Calendar | On each of its days; dragging moves it whole | Product decision, as monday does |
| Creating from a day | Not in 3B | Product decision |
| Timeline scales | Weeks and months | Product decision |
| Timeline rows | Under the board's groups | Product decision, as monday does |
| Editing on the Timeline | Move a bar and stretch its ends, on Weeks only | Product decision; a day is too narrow on Months |
| Timeline on a phone | The same bars, scrolling sideways, no dragging | Product decision |
| Stage 4 delivery | Three parts: the clock, notifications, emails and alerts | Each part is used before the next |
| Scheduled SLA check (4C) | GitHub Actions, every few minutes | Free; Vercel Hobby runs cron jobs only once a day |
| Notifications (4B) | Created by database triggers, one per person for each action | No path of change can skip them |
| Notifications and the audit log | Creating and reading them are not audited | Bookkeeping; the action is already audited |
| Notification emails (4C) | Only if unread after 10 minutes, one per person and ticket; a switch per person that does not stop SLA alerts | Fewer emails; the staff still hears of targets |
| Turning the schedule on | 2026-12-29: silent start. Waiting notifications are not emailed, and what was already at risk or breached is not warned of | A backlog sent at once would be noise, and an email cannot be taken back |
| Holidays | A list for each company | Product decision |
| First response | The first public comment by the staff, or resolving the ticket | Product decision |
| Who sees SLA | Technicals and Administrators | Targets are internal |
| Business hours or 24/7 | Chosen for each priority of each company | Product decision |
| A day of a target | One working day, or 24 hours in 24/7; hours are working hours | Product decision |
| Tickets older than the SLA | They get none | They would start already breached |
| Look of the interface | After monday: blue, Figtree, filled status and priority cells, lucide icons | Familiar to people who work in monday; easier to scan |
| Light and dark | Follows the system until the person chooses; the choice is kept in the browser | No database change; each device is set as it is used |

| Public landing page | At `/` for visitors without a session, in English, asked for on 2026-12-29 | To present ITask commercially; accounts stay invite-only |
| Help center | Markdown files in `content/help/`, listed and searched by role | Versioned with the code they describe; a chatbot can index the same files later |
| Help assistant | Chat over the user guide, through OpenRouter, only with providers that do not train on the data; before I04 and I05 | Product decision |
| Assistant models | Paid Gemma 4 31B, with the free Recursive Flint as backup; 200 questions a day | Free models were refused by the privacy filter, congested or slow; Gemma answers in seconds for about US$ 0.60 per 1,000 questions |
| Assistant retrieval | The whole guide for the person's role goes in each request; no vector database | The guide is about 5,800 words |
| Assistant configuration | Off unless `OPENROUTER_API_KEY` and `OPENROUTER_MODELS` are set | ITask must run without it |
| Help text | In the article files, not in `messages/en.json` | They are documents, not interface strings |
| Markdown | `react-markdown` with `remark-gfm`, raw HTML off | Renders on the server, with tables |

## Open: not needed for stage 1

These use the default until the product owner decides.

| Topic | Default | Needed by |
| --- | --- | --- |
| Default business hours | Monday to Friday, 9:00 to 18:00 | Stage 4 |

## Open: needed before launch

- Privacy notice text
- Address that receives demo requests (`CONTACT_EMAIL`)
- Production domain and sending email address
- Visual identity: logo and final colors (today: a blue after monday, and a plain icon as the mark)
