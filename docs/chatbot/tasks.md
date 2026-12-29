# Help assistant tasks

- [x] **C00. The documents** This spec, these tasks, the decisions and the README.
- [ ] **C01. The model test** Needs from the product owner: an OpenRouter account with training on data turned off, and its key in the local `.env`. A script outside the app sends one request to each free model with `data_collection: "deny"`, then the quality questions to those that answer. Stop: show the results and decide together.
- [ ] **C02. The service** Prompt, OpenRouter call, `POST /api/help/chat`, daily limit, the two variables.
- [ ] **C03. The chat** Floating button and window.
- [ ] **C04. The log** Table with row-level security, marks, expiry, the Administrator screen. Update `docs/03-data-model.md`, `docs/04-permissions.md` and `docs/05-audit-log.md`.
- [ ] **C05. Closing** A guide article about the assistant, `docs/help/spec.md`, the README, the production key in Vercel (product owner) and a check on the live site.
