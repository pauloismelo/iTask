# ITask

**Tickets and tasks for a group of companies, on boards that work the way monday boards do.**

[![CI](https://github.com/pauloismelo/iTask/actions/workflows/ci.yml/badge.svg)](https://github.com/pauloismelo/iTask/actions/workflows/ci.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs)
![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Postgres](https://img.shields.io/badge/Postgres-row--level%20security-4169E1?logo=postgresql&logoColor=white)

[Live app](https://itask-omega.vercel.app) (invite only) · [Quick start](#quick-start) · [Architecture](#architecture) · [Documentation](#documentation)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/board-dark.png">
  <img alt="An ITask board in the table view, with tickets grouped and marked by status, priority, SLA and assignee" src="docs/images/board-light.png">
</picture>

Visitors see a landing page at `/`, described in [docs/landing/spec.md](docs/landing/spec.md).

Each company is a workspace with its own people, boards and service targets. The same Administrators run all of them, and no company can see another's data.

## Features

**Boards**
- Folders, boards, groups, tickets and one level of subitems.
- Custom columns: Status, Person, Date, Priority, Text, Number, File and Timeline.
- Table, Kanban, Calendar and Timeline views of the same tickets, with search and filters kept in the address.
- Open boards and tickets update by themselves, and warn before you save over someone else's change.

**Collaboration**
- Comments, internal notes that requesters never see, and mentions.
- File attachments, uploaded straight to storage through short-lived links.
- In-app notifications and email for what stays unread.

**Service levels**
- First response and resolution targets per priority, set for each company.
- Business hours, holidays and time zone, or a 24/7 clock. The clock pauses while waiting on the requester.
- "At risk" and "Breached" alerts.

**Control**
- Invite-only accounts with three roles.
- Every data change is written to an audit log in the same transaction.
- Deleted content is hidden, and an Administrator can restore it.
- Light and dark themes, on desktop and phone.
- A searchable user guide inside the app, showing each role what applies to it.
- An optional help assistant that answers questions from that guide, in the language asked.

## A closer look

| Ticket panel | Kanban |
| --- | --- |
| ![A ticket with subitems, files and comments](docs/images/ticket.png) | ![The board as a Kanban, one column per status](docs/images/kanban.png) |

![The board as a Timeline, with a bar for each ticket's dates](docs/images/timeline.png)

The screenshots use made-up companies and people.

## Roles

| | User | Technical | Administrator |
| --- | :---: | :---: | :---: |
| Open tickets | ✓ | ✓ | ✓ |
| See tickets | Their own | Their companies' | All |
| Edit tickets, take unassigned ones | | ✓ | ✓ |
| Assign or reassign | | | ✓ |
| Manage boards, people, companies and SLA | | | ✓ |

The full rules are in [docs/04-permissions.md](docs/04-permissions.md).

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|pages, Server Actions, /api| N[Next.js server]
  N -->|withActor: role itask_app| P[(Postgres<br>row-level security)]
  N -->|sign-in only: role itask_auth| P
  N -->|SMTP| E[Email provider]
  N -->|issues short-lived links| S[(S3-compatible storage)]
  B <-->|file bytes| S
  G[GitHub Actions schedule] -->|SLA and email check| N
```

- **Two layers of isolation.** Services check permission and return clear errors. Row-level security in Postgres applies company isolation again, so a forgotten filter returns nothing.
- **The browser never talks to the database.** The one direct connection to an outside service is for the bytes of a file.
- **Portable.** Plain Postgres, SMTP and the S3 API. No vendor SDK for data or sign-in.

More in [docs/02-architecture.md](docs/02-architecture.md) and [docs/decisions.md](docs/decisions.md).

| Part | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| Database | Postgres 16, Prisma 7 |
| Sign-in | Better Auth, email and password |
| Interface | Tailwind CSS 4, shadcn/ui, next-intl |
| Validation | Zod |
| Files | Cloudflare R2 through the S3 API |
| Tests | Vitest, Playwright |
| Hosting | Vercel, deployed by GitHub Actions |

## Quick start

You need Node 22.18 or later, pnpm 10 and Docker.

```sh
git clone https://github.com/pauloismelo/iTask.git
cd iTask
pnpm install
cp .env.example .env          # local values, ready to use

docker compose up -d          # Postgres, Mailpit and file storage
pnpm prisma migrate deploy    # create the schema
pnpm db:roles                 # passwords for the two runtime roles
pnpm storage:setup            # create the file bucket
pnpm db:seed                  # print the first Administrator's invitation link
pnpm dev                      # http://localhost:3000
```

Open the link that `pnpm db:seed` printed to create your account. Every email the app sends locally lands in Mailpit, at http://localhost:8025.

If port 5432 is taken, set `POSTGRES_PORT` in `.env` and use the same port in the three database URLs.

## Commands

| Command | Does |
| --- | --- |
| `pnpm dev` | Run the app |
| `pnpm check` | Lint, types, unit and integration tests |
| `pnpm test:e2e` | Build, then run the journeys on desktop and phone sizes |
| `pnpm db:migrate` | Create and apply a migration |
| `pnpm format` | Format with Prettier |

Integration tests need the Docker services. Before the first `pnpm test:e2e`, run `pnpm exec playwright install chromium`.

## Project layout

```
messages/en.json    all interface text
prisma/             schema, migrations, seed
src/app/            routes: (auth), (app), api
src/components/     interface
src/server/         services: business rules, permissions, audit
src/lib/            code shared by browser and server
tests/              unit, integration and end-to-end
video/              the landing page's video, made with Remotion
docs/               specs, decisions and verification records
```

## Help assistant (optional)

A chat, behind a button on every screen, that answers questions about how to use ITask, from the user guide only, with models through [OpenRouter](https://openrouter.ai). The plan is in [docs/chatbot/spec.md](docs/chatbot/spec.md).

It appears and works only when both variables below are set. Without them ITask runs as usual, with no chat button.

1. Create an OpenRouter account and an API key.
2. In the account's privacy settings, turn off providers that may train on your data, for paid and free models.
3. Add a little credit, and set a spending limit on the key.
4. Set the variables in `.env` for local development, and in the Vercel project for production (then deploy again).

| Variable | Value |
| --- | --- |
| `OPENROUTER_API_KEY` | Your key. A secret: never commit it |
| `OPENROUTER_MODELS` | Model ids, best first, separated by commas. Recommended: `google/gemma-4-31b-it,recursive/flint-v1.1:free` |

The first model is paid, about US$ 0.60 for 1,000 questions. The second is free and slow, and answers only if the first fails. Models change often, so check the ids if the assistant stops answering.

## Deployment

A push to `main` runs the tests, applies migrations to the production database and deploys to Vercel. Setting up Postgres, email, storage and the scheduled check is covered step by step in [docs/06-setup.md](docs/06-setup.md).

## Status and roadmap

| Stage | Delivers | State |
| --- | --- | --- |
| 1 | Sign-in, invitations, companies, roles, audit log | Done |
| 2 | Boards, tickets, subitems, comments, files, live updates | Done |
| 3 | Kanban, Calendar and Timeline | Done |
| 4 | SLA, in-app and email notifications | Built; the 5-minute schedule that sends alerts and emails is not yet live |
| 5 | Dashboard and audit panel | Planned |

Out of scope for now: automations, WhatsApp, Slack, social sign-in and languages other than English.

## Documentation

| Document | Contains |
| --- | --- |
| [Product scope](docs/01-product-scope.md) | The complete MVP |
| [Architecture](docs/02-architecture.md) | How the parts fit together |
| [Data model](docs/03-data-model.md) | Tables, database roles and isolation |
| [Permissions](docs/04-permissions.md) | Who can do what |
| [Audit log](docs/05-audit-log.md) | What is recorded and how |
| [Setup](docs/06-setup.md) | Production services |
| [Decisions](docs/decisions.md) | Choices made and still open |

Each stage has its spec, tasks and verification record under `docs/stage-1` to `docs/stage-4`. ITask is built with Claude Code, following the rules in [CLAUDE.md](CLAUDE.md).

## License

No license has been granted: all rights reserved.
