import "dotenv/config";
import { expect, type Page } from "@playwright/test";
import { Client } from "pg";
import { BASE_URL, DATABASE, MAILPIT_URL } from "./settings";

/** How many boards and tickets this person was recorded as opening. */
export async function opened(email: string, ticketId?: string) {
  const url = new URL(process.env.MIGRATION_DATABASE_URL!);
  url.pathname = `/${DATABASE}`;
  const client = new Client({ connectionString: url.toString() });
  await client.connect();
  const { rows } = await client.query<{ board: number; ticket: number }>(
    `SELECT count(*) FILTER (WHERE a.action = 'board.viewed')::int AS board,
            count(*) FILTER (WHERE a.action = 'ticket.viewed')::int AS ticket
     FROM activity_event a JOIN "user" u ON u.id = a.actor_id
     WHERE u.email = $1 AND ($2::text IS NULL OR a.entity_id = $2)`,
    [email, ticketId ?? null],
  );
  await client.end();
  return rows[0];
}

/** Stands in for a question the assistant answered: a journey has no model to ask. */
export async function keptQuestion(question: string) {
  const url = new URL(process.env.MIGRATION_DATABASE_URL!);
  url.pathname = `/${DATABASE}`;
  const client = new Client({ connectionString: url.toString() });
  await client.connect();
  await client.query(
    `INSERT INTO assistant_question (id, day, role, question, answer, model, answered, useful)
     VALUES (gen_random_uuid()::text, (now() AT TIME ZONE 'UTC')::date, 'USER', $1, 'No.', 'e2e/none', false, false)`,
    [question],
  );
  await client.end();
}

/** Waits for the scripts too: a form sent before them does nothing. */
export async function open(page: Page, address: string) {
  const response = await page.goto(address);
  await page.waitForLoadState("networkidle");
  return response;
}

/** The sidebar, behind the menu button on a phone. */
export async function navigation(page: Page) {
  const menu = page.getByRole("button", { name: "Menu" });
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  if ((await menu.isVisible()) && !(await nav.isVisible())) await menu.click();
  await expect(nav).toBeVisible();
  return nav;
}

async function json(address: string) {
  const response = await fetch(address);
  if (!response.ok) throw new Error(`Mailpit answered ${response.status}`);
  return response.json();
}

/** The link in the newest email with this subject sent to this address. */
export async function emailedLink(to: string, subject: string) {
  const query = encodeURIComponent(`to:"${to}" subject:"${subject}"`);
  let id = "";
  await expect
    .poll(async () => {
      id = (await json(`${MAILPIT_URL}/api/v1/search?query=${query}`)).messages[0]?.ID ?? "";
      return id;
      // Reset emails go out after the answer, and the server gives the mail server ten seconds.
    }, { timeout: 15_000 })
    .not.toBe("");
  const { Text } = await json(`${MAILPIT_URL}/api/v1/message/${id}`);
  const link = (Text as string).split(/\s+/).find((word) => word.startsWith(BASE_URL));
  if (!link) throw new Error(`No link in "${subject}"`);
  return link;
}

/** Makes a ticket's notifications old enough to be emailed, then runs the check as the schedule would. */
export async function sendDue(title: string) {
  const url = new URL(process.env.MIGRATION_DATABASE_URL!);
  url.pathname = `/${DATABASE}`;
  const client = new Client({ connectionString: url.toString() });
  await client.connect();
  await client.query(
    `UPDATE notification n SET created_at = now() - interval '11 minutes'
     FROM ticket t WHERE t.id = n.ticket_id AND t.title = $1`,
    [title],
  );
  await client.end();
  const response = await fetch(`${BASE_URL}/api/cron/notify`, {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  });
  if (!response.ok) throw new Error(`The check answered ${response.status}`);
}

/** Opens a ticket a month earlier than it was, so that its targets are missed, then runs the check. */
export async function missTargets(title: string) {
  const url = new URL(process.env.MIGRATION_DATABASE_URL!);
  url.pathname = `/${DATABASE}`;
  const client = new Client({ connectionString: url.toString() });
  await client.connect();
  // The database keeps a ticket's creation from changing: its triggers are off for this session.
  await client.query("SET session_replication_role = replica");
  await client.query("UPDATE ticket SET created_at = now() - interval '30 days' WHERE title = $1", [title]);
  await client.end();
  const response = await fetch(`${BASE_URL}/api/cron/notify`, {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  });
  if (!response.ok) throw new Error(`The check answered ${response.status}`);
}
