# Stage 4C tasks

Do them in order, one at a time, as in stage 1.

- [x] **I01. The switch** **Email me notifications** on the Account screen, audited.
- [x] **I02. Notification emails** The check that only the holder of the secret can ask for, and the emails of what stayed unread, grouped by ticket and sent once.
- [x] **I03. SLA alerts** At risk and Breached, in the bell and by email, each once.
- [x] **I04. The schedule** The GitHub Actions job every 5 minutes, with the secret the product owner sets in GitHub and Vercel. A migration starts it silently: notifications that piled up are not emailed, and SLA clocks already at risk or breached are not warned of. The two "not turned on for this site yet" notes in `content/help/` are gone.
- [ ] **I05. Final verification** Journeys on desktop and phone, emails looked at, evidence, and a check on the live site.
