# Landing page

Asked for by the product owner on 2026-12-29. A public commercial page, in English, shown before sign-in.

## Address and access

| Visitor | `/` shows |
| --- | --- |
| No session cookie | The landing page, without changing the address |
| With a session cookie | The signed-in home, as before |

- `proxy.ts` rewrites `/` to `/welcome` for a visitor without a session cookie. This is convenience only: the signed-in pages still check the session.
- Other pages keep sending that visitor to sign-in.
- Files under `public/landing/` are public.
- The page reads no data and no session.

## Content

1. Header: the name, links to the sections, **Log in** and **Request a demo**.
2. Hero with a three.js scene: tickets drifting in space that settle into board columns as the page scrolls.
3. Features.
4. A tour: a video made with Remotion from the real platform, with made-up companies and people.
5. Several companies: isolation, roles and audit.
6. A closing call to action and a footer with the privacy page.

It is always dark. It claims only what ITask does, shows no prices or testimonials, and names no other product.

## Request a demo

A `mailto:` link to `CONTACT_EMAIL`. The address is visible to anyone. Without the variable, or if it is not an email address, the button is not shown.

## Motion and performance

- With "reduce motion", the scene is one still picture and the video does not start by itself.
- Without WebGL, the page is complete with a plain background.
- three.js is loaded only by this page, after it is shown, and stops drawing when out of view.

## The video

- Source in `video/`, a package of its own: the app does not depend on Remotion.
- The rendered file and its poster are committed to `public/landing/`, at most 8 MB, without sound.
- To make it again: `docker compose up -d`, `pnpm build`, then in `video/`: `pnpm install`, `pnpm capture`, `pnpm render`. Capturing uses a local database of its own.
- Remotion is free for individuals and companies of up to 3 people; larger ones need a paid license.

## Tests

- Unit: the proxy's table above; the contact address.
- Journey: a visitor sees the page on desktop and phone without sideways scrolling, and **Log in** opens sign-in.
