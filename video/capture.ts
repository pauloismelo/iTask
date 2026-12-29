// Fills a demo database through the interface and captures what the video shows. See capture.sh.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium, expect, type Locator, type Page } from "@playwright/test";

const BASE = "http://localhost:3100";
const MAIL = "http://localhost:8025/api/v1";
const VIEW = { width: 1440, height: 900 };
type Box = { x: number; y: number; width: number; height: number };
const shots: Record<string, Box | null> = {};

const go = async (page: Page, address: string) => {
  await page.goto(address.startsWith("http") ? address : BASE + address);
  await page.waitForLoadState("networkidle");
};
const settle = (page: Page) => page.waitForLoadState("networkidle");

/** Captures the screen, and where the thing the video points at is. */
async function shot(page: Page, name: string, target?: Locator) {
  await page.mouse.move(0, 0);
  await page.waitForTimeout(600);
  shots[name] = target ? await target.boundingBox() : null;
  await page.screenshot({ path: `video/public/${name}.png` });
}

async function invitationLink(email: string) {
  let link = "";
  await expect
    .poll(
      async () => {
        const query = encodeURIComponent(`to:"${email}"`);
        const found = await (await fetch(`${MAIL}/search?query=${query}`)).json();
        if (!found.messages[0]) return "";
        const { Text } = await (await fetch(`${MAIL}/message/${found.messages[0].ID}`)).json();
        return (link = (Text as string).split(/\s+/).find((word) => word.startsWith(`${BASE}/invite/`)) ?? "");
      },
      { timeout: 20_000 },
    )
    .not.toBe("");
  return link;
}

async function accept(page: Page, link: string, name: string) {
  await go(page, link);
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: `Welcome, ${name}` })).toBeVisible();
}

// title, priority, group, status, assignee, due, start, end (days from today)
const TICKETS = [
  ["VPN drops every few minutes", "High", "This week", "New", "Jordan Lee", 1, -1, 2],
  ["New laptop for the finance hire", "Medium", "This week", "New", "Sam Rivera", 4, 2, 5],
  ["Email server rejects attachments", "Critical", "This week", "In Progress", "Alex Morgan", 0, -2, 1],
  ["Meeting room screen stays black", "Low", "This week", "Waiting on User", "Sam Rivera", 3, 0, 3],
  ["Reset access to the payroll folder", "Medium", "This week", "Resolved", "Jordan Lee", -1, -3, -1],
  ["Renew the design software licences", "Medium", "Backlog", "New", "Alex Morgan", 9, 6, 10],
  ["Move the file server to new storage", "High", "Backlog", "In Progress", "Jordan Lee", 12, 3, 12],
  ["Write the onboarding checklist", "Low", "Backlog", "Closed", "Sam Rivera", -4, -7, -4],
] as const;
const NEW_TICKET = "Printer on floor 3 is out of toner";

async function main() {
  mkdirSync("video/public", { recursive: true });
  await fetch(`${MAIL}/messages`, { method: "DELETE" });
  // Native date fields follow the browser's language, not the page's.
  const browser = await chromium.launch({ args: ["--lang=en-US"], env: { ...process.env, LANG: "en_US.UTF-8" } });
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2, locale: "en-US", colorScheme: "dark" });
  const page = await context.newPage();
  await accept(page, readFileSync("video/.demo/invite", "utf8").trim(), "Alex Morgan");

  await go(page, "/admin/companies");
  for (const name of ["Northwind Labs", "Harbor Logistics"]) {
    await page.getByLabel("Name").fill(name);
    await page.getByLabel("Time zone").selectOption("America/Sao_Paulo");
    await page.getByRole("button", { name: "Create company" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: name })).toBeVisible();
  }
  await page.getByRole("link", { name: "SLA of Northwind Labs" }).click();
  await page.getByLabel("SLA is on: new tickets are counted").check();
  for (const priority of ["Critical", "High"]) {
    await page.getByLabel(`Clock of ${priority}`).selectOption({ label: "24/7" });
  }
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.reload();
  await settle(page);
  await shot(page, "sla");

  for (const [email, name] of [["jordan@example.com", "Jordan Lee"], ["sam@example.com", "Sam Rivera"]]) {
    await go(page, "/admin/invitations");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Role").selectOption({ label: "Technical" });
    await page.getByLabel("Northwind Labs").check();
    await page.getByRole("button", { name: "Send invitation" }).click();
    await expect(page.getByRole("status")).toHaveText("Invitation sent.");
    const other = await (await browser.newContext()).newPage();
    await accept(other, await invitationLink(email), name);
    await other.context().close();
  }

  await go(page, "/");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Northwind Labs" }).click();
  await page.waitForURL(/\/w\//);
  await settle(page);
  await page.getByLabel("Folder name").fill("Help desk");
  await page.getByRole("button", { name: "Create folder" }).click();
  await expect(page.getByRole("heading", { name: "Help desk" })).toBeVisible();
  await page.getByLabel("Board name").fill("IT Support");
  await page.getByLabel("Folder", { exact: true }).selectOption({ label: "Help desk" });
  await page.getByRole("button", { name: "Create board" }).click();
  await page.getByRole("link", { name: "Settings: IT Support" }).click();
  await expect(page.getByRole("heading", { name: "IT Support settings" })).toBeVisible();
  for (const group of ["This week", "Backlog"]) {
    await page.getByLabel("Group name").fill(group);
    await page.getByRole("button", { name: "Add group" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: group })).toBeVisible();
  }
  // The group a board starts with stays empty: without it the views are tidier.
  const first = page.getByRole("listitem").filter({ hasText: "Group 1" });
  page.once("dialog", (dialog) => dialog.accept());
  await first.getByRole("button", { name: "Delete" }).click();
  await expect(first).toHaveCount(0);
  const columns = page.getByRole("main").locator("section").filter({ hasText: "New column" });
  for (const [name, type] of [["Due", "Date"], ["Schedule", "Timeline"]]) {
    await columns.getByLabel("Column name").fill(name);
    await columns.getByLabel("Type").selectOption({ label: type });
    await columns.getByRole("button", { name: "Add column" }).click();
    await expect(columns.getByRole("listitem").filter({ hasText: name })).toBeVisible();
  }

  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Northwind Labs" }).click();
  await page.getByRole("main").getByRole("link", { name: "IT Support", exact: true }).click();
  await page.waitForURL(/\/b\//);
  await settle(page);
  const board = new URL(page.url()).pathname;

  const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
  const choose = async (label: string, value: string) => {
    const field = page.getByLabel(label);
    await field.selectOption({ label: value });
    await expect(field).toHaveAttribute("aria-busy", "false");
    await settle(page);
  };
  const type = async (label: string, value: string) => {
    await page.getByLabel(label).fill(value);
    await page.getByLabel(label).press("Enter");
    await settle(page);
  };
  const create = async (title: string, priority: string, group: string) => {
    await page.getByRole("button", { name: "New ticket" }).click();
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByLabel("Priority", { exact: true }).selectOption({ label: priority });
    await page.getByLabel("Group", { exact: true }).selectOption({ label: group });
  };
  let number = 0;
  for (const [title, priority, group, status, assignee, due, start, end] of TICKETS) {
    number++;
    await create(title, priority, group);
    await page.getByRole("button", { name: "Create ticket" }).click();
    await expect(page.getByRole("link", { name: title })).toBeVisible();
    await choose(`Assignee of ticket #${number}`, assignee);
    if (status !== "New") await choose(`Status of ticket #${number}`, status);
    await type(`Due of ticket #${number}`, day(due));
    await page.getByLabel(`Start of Schedule of ticket #${number}`).fill(day(start));
    await type(`End of Schedule of ticket #${number}`, day(end));
  }

  // The story: open a ticket, work it, talk about it, then look at the same board four ways.
  await go(page, board);
  await shot(page, "board", page.getByRole("button", { name: "New ticket" }));
  await create(NEW_TICKET, "Medium", "This week");
  await shot(page, "form", page.getByRole("button", { name: "Create ticket" }));
  await page.getByRole("button", { name: "Create ticket" }).click();
  await expect(page.getByRole("link", { name: NEW_TICKET })).toBeVisible();
  await go(page, board);
  await shot(page, "created", page.getByRole("row").filter({ hasText: NEW_TICKET }));
  await shot(page, "status-before", page.getByLabel("Status of ticket #1"));
  await choose("Status of ticket #1", "In Progress");
  await shot(page, "status-after", page.getByLabel("Status of ticket #1"));

  await page.getByRole("link", { name: TICKETS[0][0] }).click();
  const panel = page.getByRole("dialog");
  for (const comment of [
    "I can reproduce it. Looking at the gateway logs now.",
    "Found a timeout that changed last night. Rolling it back.",
  ]) {
    await panel.getByLabel("New comment").fill(comment);
    await panel.getByRole("button", { name: "Comment", exact: true }).click();
    await expect(panel).toContainText(comment);
  }
  await settle(page);
  await panel.getByLabel("New comment").scrollIntoViewIfNeeded();
  await shot(page, "ticket", panel.getByLabel("New comment"));

  for (const view of ["Kanban", "Timeline"]) {
    await go(page, board);
    await page.getByRole("button", { name: view, exact: true }).click();
    await settle(page);
    await shot(page, view.toLowerCase(), page.getByRole("button", { name: view, exact: true }));
  }

  writeFileSync("video/src/shots.json", JSON.stringify(shots, null, 2));
  await browser.close();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message.slice(0, 1500) : error);
  process.exit(1);
});
