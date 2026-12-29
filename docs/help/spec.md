# Help center

Asked for by the product owner on 2026-12-29. A user guide inside ITask, in English, to search for how things work. It is also the knowledge base of the help assistant ([docs/chatbot/spec.md](../chatbot/spec.md)).

## Screens

| Path | Shows |
| --- | --- |
| `/help` | A search field and the articles, by topic |
| `/help/[slug]` | One article |

- A **Help** link with a help icon is in the sidebar, just below **Account**.
- Both need a signed-in person.
- Search runs in the browser, over titles, keywords and text. Every word typed must be found. The search stays in the address.

## Who sees which article

Each article names the roles it is for. A person is listed, finds and opens only the articles for their role; any other address answers "not found". This keeps each person to what they can do. It is not a secret store: the files are in the repository, and no article holds company data.

## Content

- One Markdown file for each article in `content/help/`, named after its address.
- A header gives: `title`, `summary`, `category`, `order`, `roles`, `keywords`.
- The text describes only what ITask does. **Bold** is kept for the names of buttons, fields and screens, written exactly as on screen.
- A change to the product updates the articles it affects, in the same commit.

## For the assistant

`helpSections()` returns every article cut at its `##` headings, each with a stable id (`slug#heading`), its roles, its plain text and its Markdown. The assistant is given the sections of the person's role and links to their articles. A change to an article changes what it answers.

## Tests

- Unit: every article has a valid header; links between articles lead to an article the same readers can open; each name in bold exists in `messages/en.json`; search; sections.
- Unit: the sidebar shows **Help** below **Account**.
- Journey, on desktop and phone: a User opens Help, searches, opens an article, and cannot open one for Administrators.

## Not included

Editing articles inside ITask, other languages, screenshots, feedback on articles.
