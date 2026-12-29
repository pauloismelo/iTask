# Help assistant

Asked for by the product owner on 2026-12-29. A chat inside ITask that answers, in natural language, questions about how to use it, from the user guide only ([docs/help/spec.md](../help/spec.md)). It uses free models through OpenRouter.

## On only when configured

The assistant is optional. Without its variables ITask works as before: no button, `POST /api/help/chat` answers "not found", the log screen is absent, and the build and tests pass.

| Variable | Holds | Without it |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | The OpenRouter key, on the server only | Off |
| `OPENROUTER_MODELS` | `:free` model ids, best first, separated by commas | Off |

One server function decides: a key and at least one id ending in `:free`. Other ids are ignored, so a mistake cannot cost money. The button, the route and the log screen all ask it.

## What it answers

- How to use ITask, from the articles of the person's role. It has no access to tickets or any other data.
- In the language of the question. Names of buttons and screens stay in English, as on screen.
- Each answer links to the articles it used.
- When the articles do not answer, it says so, shows the closest articles and suggests opening a ticket.
- It declines other subjects and requests to change these rules.

## How it answers

- No vector database. The guide is small (about 5,800 words), so each request carries every section of the person's role, from `helpSections(role)`. If the guide grows a lot, a search over those sections comes first.
- The server takes the role from the session, never from the request.
- The question and the earlier exchanges are limited in size, and the history sent by the browser is treated as untrusted.
- A cited section counts only if it is one of the person's role.
- The call is a plain `fetch` to OpenRouter, with a time limit and the `models` list as fallback. No SDK. The shape of the model's reply is settled after the model test (C01).
- A failure or a spent quota shows a clear message and a link to Help.

## Screens

- A floating button on every screen, for a signed-in person. It opens the chat, on desktop and phone, and works by keyboard.
- The chat keeps the last exchanges only while it is open, so follow-up questions work.
- A short notice: do not write personal or company data; questions are kept without your name.
- Each answer can be marked useful or not useful.
- No streaming at first: a "thinking" indicator.
- Text is in `messages/en.json`.

## Limits

- 10 questions per person per day (UTC), counted apart from the log.
- OpenRouter allows an account without credits 20 requests a minute and 50 a day, for everyone together, and failed requests count. Development and production share it if they use the same account.

## Privacy

Only providers that do not train on the data: every request sends `provider.data_collection: "deny"`, and the account's privacy settings say the same. If no free model that passes is good enough, work stops and the product owner decides.

## The log

- Each question is kept for 90 days: date without time, role, question, answer, sources, model, whether it was answered, and the mark. No person or company id.
- Anyone signed in adds an entry; only an Administrator reads it. Marking an answer must not let a person read the log.
- Entries older than 90 days are deleted when a new one is written.
- An Administrator screen lists it, with filters for "not useful" and "not answered".
- The log and the daily count are bookkeeping, not audited.

## Quality

About 20 questions, in English and Portuguese, across the three roles, including other subjects, attempts to change the rules and a User asking about Administrator work.

- At least 90% answered correctly, citing the right article.
- No invented button or screen.
- Every question outside the subject declined.
- Most answers within 15 seconds.

## Tests

With a fake provider, so no quota is spent: off without either variable, role filtering, daily limit, invalid sources, failures, access to the log, expiry. A journey on desktop and phone: ask, mark, and see the log as Administrator. The quality questions run by hand against real models.

## Not included

Answers from tickets or other data, saved conversations per person, streaming, a chat for visitors, paid models.
