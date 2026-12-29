# Help assistant

Asked for by the product owner on 2026-12-29. A chat inside ITask that answers, in natural language, questions about how to use it, from the user guide only ([docs/help/spec.md](../help/spec.md)). It uses models through OpenRouter: a cheap paid one, with a free one as backup.

## On only when configured

The assistant is optional. Without its variables ITask works as before: no button, `POST /api/help/chat` answers "not found", the log screen is absent, and the build and tests pass.

| Variable | Holds | Without it |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | The OpenRouter key, on the server only | Off |
| `OPENROUTER_MODELS` | Model ids, best first, separated by commas | Off |

One server function decides: a key and at least one model id. The button, the route and the log screen all ask it.

The models chosen on 2026-12-29 ([model-test.md](model-test.md)) are `google/gemma-4-31b-it,recursive/flint-v1.1:free`. The paid one costs about US$ 0.60 for 1,000 questions.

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
- The call is a plain `fetch` to OpenRouter, with a time limit for each model. No SDK. When one fails, or the credit runs out, the server tries the next. The backup is slow (up to 90 seconds), so C02 checks Vercel's time limit for a function.
- The reply is text, ending in an `Answered:` line and a `Sources:` line with section ids. The interface shows links to the articles, never the ids. Links and images that lead out of the guide are removed.
- `POST /api/help/chat` takes `question` (up to 500 characters) and `history` (up to 6 messages). It answers `answer`, `answered` and `sources`, or a `code`: `LIMIT_PERSON`, `LIMIT_TOTAL` (429) or `UNAVAILABLE` (503).
- A failure or a spent quota shows a clear message and a link to Help.

## Screens

- A floating button on every screen, for a signed-in person. It opens the chat, on desktop and phone, and works by keyboard.
- The chat keeps the conversation until it is closed, and sends the last three exchanges, so follow-up questions work. On a phone, following one of its links puts the chat away without ending it.
- An open ticket covers the button.
- A short notice: do not write personal or company data; questions are kept without your name (the second half arrives with the log, C04).
- Each answer can be marked useful or not useful.
- No streaming at first: a "thinking" indicator.
- Text is in `messages/en.json`.

## Limits

- 10 questions per person per day (UTC), counted apart from the log.
- 200 questions a day (UTC) for everyone together, so a fault or misuse cannot spend without end.
- The product owner also sets a spending limit on the OpenRouter key.
- The free backup is limited by OpenRouter to 20 requests a minute, and 50 or 1,000 a day according to the account's credits.

## Privacy

Only providers that do not train on the data: every request sends `provider.data_collection: "deny"`, and the account's privacy settings say the same. A model with no provider that passes is refused, and the next one is tried.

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

With a fake provider, so no quota is spent: off without either variable, role filtering, daily limit, invalid sources, failures, access to the log, expiry. A journey on desktop and phone: ask, mark, and see the log as Administrator. The quality questions run by hand against real models (`tests/unit/assistant-eval.test.ts`).

## Not included

Answers from tickets or other data, saved conversations per person, streaming, a chat for visitors.
