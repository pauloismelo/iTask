# Stage 4C verification

Date: 2026-12-26. Task I05, open: the product owner has not checked the live site, and the schedule (I04) is a pending deploy item.

## Automated

| What | Result |
| --- | --- |
| `pnpm check` | 705 tests pass |
| `pnpm test:e2e` | 37 journeys pass on desktop and on phone, on a local build |
| CI and deploy of `main` for I01 to I03 | Succeeded |

Emails that the journeys sent to the local mail server were read: a notification's and an SLA alert's.

## What the spec asks, and where it is proved

| Spec | Evidence |
| --- | --- |
| At risk and Breached, to whom, once each; none when paused, stopped or off; one alert from two checks at once | `sla-alerts.test.ts` |
| An email waits 10 minutes, is not sent if read, groups by ticket, is sent once, three tries | `notification-emails.test.ts` |
| Alerts go at once, also to who turned notification emails off, without saying how to stop them | `notification-emails.test.ts` |
| Nothing to who cannot see the ticket; no comment text; the check refuses anyone without the secret | `notification-emails.test.ts` |
| Each person changes only their own switch; audited | `email-setting.test.ts` |
| Emails and alerts against a mail server; the switch off and on | Journeys "what stays unread is emailed", "warned of a missed target", "turns notification emails off and on" |

## To check on the live site

Now: **Account** → **Email me notifications**, off and on, reload.

After the schedule (I04):

1. As a User, open a ticket and leave the staff's notification unread: about 15 minutes later the email arrives.
2. Open its link.
3. With a short target on a test company, wait for an At risk and a Breached alert, in the bell and by email.

## Pending

- I04, the schedule and its secret. Without it the live site sends no notification email and no SLA alert.

## Not verified

- The live site, and delivery through the real email provider.
- The provider's daily limit: every new ticket emails all of the staff.
- How long the check takes with many thousands of running clocks.
