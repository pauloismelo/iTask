# Stage 4C tasks

Do them in order, one at a time, as in stage 1.

- [x] **I01. The switch** **Email me notifications** on the Account screen, audited.
- [x] **I02. Notification emails** The check that only the holder of the secret can ask for, and the emails of what stayed unread, grouped by ticket and sent once.
- [x] **I03. SLA alerts** At risk and Breached, in the bell and by email, each once.
- [ ] **I04. The schedule** The GitHub Actions job every 5 minutes, and the secret the product owner sets in GitHub and Vercel. **Pending deploy item**, put off by the product owner on 2026-12-26: until it is done, the live site sends no notification email and no SLA alert. Notifications pile up unsent meanwhile: the same task adds a migration that marks them as not to be emailed, so that turning the schedule on does not send them all at once. It also removes the two "not turned on for this site yet" notes in `content/help/` (`notification-emails.md` and `sla-on-tickets.md`).
- [ ] **I05. Final verification** Journeys on desktop and phone, emails looked at, evidence, and a check on the live site.
