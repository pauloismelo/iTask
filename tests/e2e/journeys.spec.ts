// The journeys in docs/stage-1/test-plan.md. They build on each other, so they run in order.
import { readFileSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { emailedLink, keptQuestion, missTargets, navigation, open, opened, sendDue } from "./helpers";
import { SEED_LINK_FILE } from "./settings";

test.describe.configure({ mode: "serial" });

const userEmail = `user-${Date.now()}@e2e.example.com`;
const technicalEmail = `tech-${Date.now()}@e2e.example.com`;
const otherEmail = `other-${Date.now()}@e2e.example.com`;
const password = "correct horse battery";
const newPassword = "another long password";

let admin: Page;
let user: Page;
let technical: Page;
let otherCompany = "";
let acmeId = "";

test.beforeAll(async ({ browser }) => {
  // Three people, each with their own cookies.
  admin = await (await browser.newContext()).newPage();
  user = await (await browser.newContext()).newPage();
  technical = await (await browser.newContext()).newPage();
});

test.afterAll(async () => {
  await admin.context().close();
  await user.context().close();
  await technical.context().close();
});

async function acceptInvitation(page: Page, link: string, name: string) {
  await open(page, link);
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: `Welcome, ${name}` })).toBeVisible();
}

/** A choice is busy while the server saves it. */
const saved = (choice: Locator) => expect(choice).toHaveAttribute("aria-busy", "false");

async function signIn(page: Page, secret: string) {
  await page.getByLabel("Email").fill(userEmail);
  await page.getByLabel("Password").fill(secret);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("the first Administrator creates two companies and invites a User to one", async () => {
  await acceptInvitation(admin, readFileSync(SEED_LINK_FILE, "utf8"), "Ada Admin");

  await open(admin, "/admin/companies");
  for (const name of ["Acme", "Beta"]) {
    await admin.getByLabel("Name").fill(name);
    await admin.getByLabel("Time zone").selectOption("America/Sao_Paulo");
    await admin.getByRole("button", { name: "Create company" }).click();
    await expect(admin.getByRole("listitem").filter({ hasText: name })).toBeVisible();
  }
  const beta = (await navigation(admin)).getByRole("link", { name: "Beta" });
  otherCompany = (await beta.getAttribute("href"))!;
  const acme = (await navigation(admin)).getByRole("link", { name: "Acme" });
  acmeId = (await acme.getAttribute("href"))!.split("/").pop()!;

  await open(admin, "/admin/invitations");
  await admin.getByLabel("Email").fill(userEmail);
  await admin.getByLabel("Acme").check();
  await admin.getByRole("button", { name: "Send invitation" }).click();
  await expect(admin.getByRole("status")).toHaveText("Invitation sent.");
});

test("the User opens the emailed link and sees only that company", async () => {
  await acceptInvitation(user, await emailedLink(userEmail, "You are invited to ITask"), "Uma User");

  const nav = await navigation(user);
  await expect(nav.getByRole("link", { name: "Acme" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Beta" })).toHaveCount(0);
  await expect(user.getByRole("main")).not.toContainText("Beta");

  const refused = await open(user, otherCompany);
  expect(refused?.status()).toBe(404);
  await expect(user.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(user.locator("body")).not.toContainText("Beta");
});

test("the Administrator sets up a folder and a board, which the User can see but not change", async () => {
  await open(admin, otherCompany.replace(/[^/]+$/, acmeId));
  await admin.getByLabel("Folder name").fill("Help desk");
  await admin.getByRole("button", { name: "Create folder" }).click();
  await expect(admin.getByRole("heading", { name: "Help desk" })).toBeVisible();

  await admin.getByLabel("Board name").fill("Support");
  await admin.getByLabel("Folder", { exact: true }).selectOption({ label: "Help desk" });
  await admin.getByRole("button", { name: "Create board" }).click();
  await expect(admin.getByRole("listitem").filter({ hasText: "Support" })).toBeVisible();

  await admin.getByRole("link", { name: "Settings: Support" }).click();
  await expect(admin.getByRole("heading", { name: "Support settings" })).toBeVisible();
  await admin.getByLabel("Group name").fill("Urgent");
  await admin.getByRole("button", { name: "Add group" }).click();
  await expect(admin.getByRole("listitem").filter({ hasText: "Urgent" })).toBeVisible();
  await admin.getByLabel("Status name").fill("Triage");
  await admin.getByRole("button", { name: "Add status" }).click();
  await expect(admin.getByRole("listitem").filter({ hasText: "Triage" })).toBeVisible();
  const settingsPath = new URL(admin.url()).pathname;

  expect((await open(user, settingsPath))?.status()).toBe(403);

  await open(user, `/w/${acmeId}`);
  const main = user.getByRole("main");
  await expect(main.getByRole("heading", { name: "Help desk" })).toBeVisible();
  await expect(main.getByRole("listitem").filter({ hasText: "Support" })).toBeVisible();
  await expect(main.getByRole("button")).toHaveCount(0);
  await expect(main.getByRole("textbox")).toHaveCount(0);
});

test("the User opens a ticket, and sees neither another person's ticket nor its group", async () => {
  await open(admin, `/w/${acmeId}`);
  await admin.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await expect(admin.getByRole("heading", { name: "Support", level: 1 })).toBeVisible();
  await admin.getByRole("button", { name: "New ticket" }).click();
  await admin.getByLabel("Title").fill("Server room is hot");
  await admin.getByLabel("Priority").selectOption({ label: "Critical" });
  await admin.getByLabel("Group").selectOption({ label: "Urgent" });
  await admin.getByRole("button", { name: "Create ticket" }).click();
  await expect(admin.getByLabel("Priority of ticket #1")).toHaveValue("CRITICAL");

  await open(user, `/w/${acmeId}`);
  await user.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await expect(user.getByText("You have no tickets on this board yet.")).toBeVisible();
  await user.getByRole("button", { name: "New ticket" }).click();
  await expect(user.getByLabel("Group")).toHaveCount(0);
  await user.getByLabel("Title").fill("Printer is broken");
  await user.getByLabel("Description").fill("It has no paper.");
  await user.getByRole("button", { name: "Create ticket" }).click();

  const mine = user.getByRole("row").filter({ hasText: "Printer is broken" });
  await expect(mine).toContainText("#2");
  await expect(mine).toContainText("New");
  await expect(mine).toContainText("Medium");
  await expect(mine).toContainText("Unassigned");
  await expect(user.getByRole("heading", { name: "Group 1" })).toBeVisible();
  await expect(user.getByRole("heading", { name: "Urgent" })).toHaveCount(0);
  await expect(user.getByRole("main")).not.toContainText("Server room is hot");

  // On a narrow window the table scrolls sideways; the title is never squeezed to nothing.
  const size = user.viewportSize()!;
  if (size.width > 1000) {
    await user.setViewportSize({ width: 1024, height: 700 });
    const title = await mine.getByRole("cell").filter({ hasText: "Printer is broken" }).boundingBox();
    expect(title!.width).toBeGreaterThan(200);
    await user.setViewportSize(size);
  }

  // A group closes and opens again by keyboard.
  await user.locator("summary").filter({ hasText: "Group 1" }).press("Enter");
  await expect(mine).toBeHidden();
  await user.locator("summary").filter({ hasText: "Group 1" }).press("Enter");
  await expect(mine).toBeVisible();
});

test("a Technical takes, works and resolves the ticket, and the User follows it", async () => {
  await open(admin, "/admin/invitations");
  await admin.getByLabel("Email").fill(technicalEmail);
  await admin.getByLabel("Role").selectOption({ label: "Technical" });
  await admin.getByLabel("Acme").check();
  await admin.getByRole("button", { name: "Send invitation" }).click();
  await expect(admin.getByRole("status")).toHaveText("Invitation sent.");
  await acceptInvitation(technical, await emailedLink(technicalEmail, "You are invited to ITask"), "Tess Technical");

  await open(technical, `/w/${acmeId}`);
  await technical.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  const row = (page: Page, title: string) => page.getByRole("row").filter({ hasText: title });
  await expect(row(technical, "Server room is hot")).toBeVisible();

  // The Administrator gets to the first ticket before the Technical presses Take.
  await open(admin, `/w/${acmeId}`);
  await admin.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await admin.getByLabel("Assignee of ticket #1").selectOption({ label: "Ada Admin" });
  await saved(admin.getByLabel("Assignee of ticket #1"));
  await technical.getByRole("button", { name: "Take ticket #1" }).click();
  await expect(row(technical, "Server room is hot").getByRole("alert")).toHaveText(
    "Someone else has already taken this ticket.",
  );
  await expect(row(technical, "Server room is hot")).toContainText("Ada Admin");

  await technical.getByRole("button", { name: "Take ticket #2" }).click();
  await expect(row(technical, "Printer is broken")).toContainText("Tess Technical");

  // In place, by keyboard: rename, then leave with Escape without saving.
  await technical.getByRole("button", { name: "Rename ticket #2" }).click();
  await technical.getByLabel("Title of ticket #2").fill("Printer has no paper");
  await technical.getByLabel("Title of ticket #2").press("Enter");
  await expect(technical.getByRole("link", { name: "Printer has no paper" })).toBeVisible();
  await technical.getByRole("button", { name: "Rename ticket #2" }).click();
  await technical.getByLabel("Title of ticket #2").fill("Not this");
  await technical.getByLabel("Title of ticket #2").press("Escape");
  await expect(technical.getByRole("link", { name: "Printer has no paper" })).toBeVisible();
  // The keyboard stays where it was.
  await expect(technical.getByRole("button", { name: "Rename ticket #2" })).toBeFocused();

  await technical.getByRole("link", { name: "Printer has no paper" }).click();
  const panel = technical.getByRole("dialog", { name: "#2 Printer has no paper" });
  await expect(panel).toBeVisible();
  await expect(technical).toHaveURL(/\/t\//);
  await panel.getByLabel("Status").focus();
  await panel.getByLabel("Status").selectOption({ label: "Resolved" });
  await saved(panel.getByLabel("Status"));
  await expect(panel.getByLabel("Status")).toBeFocused();
  await panel.getByLabel("Group").selectOption({ label: "Urgent" });
  await saved(panel.getByLabel("Group"));
  await panel.getByLabel("Description").fill("It has no paper. Refilled.");
  await panel.getByRole("button", { name: "Save description" }).click();
  await expect(panel.getByRole("button", { name: "Save description" })).toHaveCount(0);
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toHaveCount(0);
  await expect(technical).not.toHaveURL(/\/t\//);

  // What was chosen was saved.
  await technical.reload();
  await expect(technical.getByLabel("Status of ticket #2").locator("option:checked")).toHaveText("Resolved");

  const adminTicket = (await technical.getByRole("link", { name: "Server room is hot" }).getAttribute("href"))!;

  await open(user, `/w/${acmeId}`);
  await user.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  const mine = row(user, "Printer has no paper");
  await expect(mine).toContainText("Resolved");
  await expect(mine).toContainText("Tess Technical");
  await expect(user.getByRole("heading", { name: "Urgent" })).toBeVisible();
  await expect(user.getByRole("main").getByRole("combobox")).toHaveCount(0);
  await expect(user.getByRole("button", { name: /Rename|Take/ })).toHaveCount(0);
  await user.getByRole("link", { name: "Printer has no paper" }).click();
  const theirs = user.getByRole("dialog");
  await expect(theirs).toContainText("It has no paper. Refilled.");
  await expect(theirs.getByRole("combobox")).toHaveCount(0);
  // The only thing a User writes on a ticket is a comment.
  await expect(theirs.getByRole("textbox")).toHaveCount(1);
  await expect(theirs.getByRole("textbox")).toHaveAccessibleName("New comment");
  await user.keyboard.press("Escape");
  await expect(theirs).toHaveCount(0);

  // Another person's ticket, asked for by its address.
  expect((await open(user, adminTicket))?.status()).toBe(404);
  await expect(user.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(user.locator("body")).not.toContainText("Server room is hot");
});

test("search and filters narrow the board, stay in the address and never show more", async () => {
  await open(technical, `/w/${acmeId}`);
  await technical.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  const hot = technical.getByRole("link", { name: "Server room is hot" });
  const paper = technical.getByRole("link", { name: "Printer has no paper" });
  const search = technical.getByLabel("Search by title or number");

  await search.fill("PRINTER");
  await expect(hot).toHaveCount(0);
  await expect(paper).toBeVisible();
  // A group with no match is hidden.
  await expect(technical.getByRole("heading", { name: "Group 1" })).toHaveCount(0);
  await search.fill("#1");
  await expect(hot).toBeVisible();
  await expect(paper).toHaveCount(0);
  await search.fill("nothing like it");
  await expect(technical.getByRole("status")).toHaveText("No tickets match your search and filters.");
  await technical.getByRole("button", { name: "Clear" }).click();
  await expect(search).toHaveValue("");
  await expect(paper).toBeVisible();
  await expect(hot).toBeVisible();

  // Several values widen one filter; another filter narrows. All by keyboard.
  await technical.getByRole("button", { name: "Priority" }).press("Enter");
  await technical.getByRole("menuitemcheckbox", { name: "Critical" }).press("Enter");
  await expect(paper).toHaveCount(0);
  await technical.getByRole("menuitemcheckbox", { name: "Medium" }).press("Enter");
  await expect(paper).toBeVisible();
  await technical.keyboard.press("Escape");
  await technical.getByRole("button", { name: "Assignee" }).click();
  await technical.getByRole("menuitemcheckbox", { name: "Me", exact: true }).click();
  await technical.keyboard.press("Escape");
  await expect(hot).toHaveCount(0);
  await expect(paper).toBeVisible();

  // The address keeps the choice, through a reload and through a ticket.
  await technical.reload();
  await technical.waitForLoadState("networkidle");
  await expect(technical.getByRole("status")).toHaveText("1 ticket");
  await paper.click();
  await technical.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(technical.getByRole("dialog")).toHaveCount(0);
  await expect(technical).toHaveURL(/assignee=me/);
  await expect(hot).toHaveCount(0);
  // Back returns to the ticket and then the board, with the field still matching the address.
  await search.fill("printer");
  await technical.getByRole("button", { name: "Priority" }).focus();
  await technical.goBack();
  await expect(search).toHaveValue("");
  await technical.getByRole("dialog").getByRole("button", { name: "Close" }).click();

  // Looking at free tickets when another person gets there first: the row leaves, the message stays.
  await technical.getByRole("button", { name: "Clear" }).click();
  await technical.getByRole("button", { name: "New ticket" }).click();
  await technical.getByLabel("Title", { exact: true }).fill("Screen is dark");
  await technical.getByRole("button", { name: "Create ticket" }).click();
  await technical.getByRole("button", { name: "Assignee" }).click();
  await technical.getByRole("menuitemcheckbox", { name: "Unassigned" }).click();
  await technical.keyboard.press("Escape");
  await expect(technical.getByRole("status")).toHaveText("1 ticket");
  await open(admin, `/w/${acmeId}`);
  await admin.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await admin.getByLabel("Assignee of ticket #3").selectOption({ label: "Ada Admin" });
  await saved(admin.getByLabel("Assignee of ticket #3"));
  await technical.getByRole("button", { name: "Take ticket #3" }).click();
  await expect(technical.getByRole("main").getByRole("alert")).toHaveText(
    "#3: Someone else has already taken this ticket.",
  );
  await expect(technical.getByRole("link", { name: "Screen is dark" })).toHaveCount(0);

  // The User searches for another person's ticket and finds nothing.
  await open(user, `/w/${acmeId}`);
  await user.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await user.getByLabel("Search by title or number").fill("Server room");
  await expect(user.getByRole("status")).toHaveText("No tickets match your search and filters.");
  await expect(user.getByRole("main")).not.toContainText("Server room is hot");
});

test("the Administrator adds columns, the Technical fills them and the User reads them", async () => {
  await open(admin, `/w/${acmeId}`);
  await admin.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await admin.getByRole("main").getByRole("link", { name: "Settings" }).click();
  const form = admin.getByRole("main").locator("section").filter({ hasText: "New column" });
  for (const [name, type] of [
    ["Serial", "Text"],
    ["Cost", "Number"],
    ["Due", "Date"],
    ["Contact", "Person"],
    ["Visit", "Timeline"],
    ["Evidence", "File"],
  ]) {
    await form.getByLabel("Column name").fill(name);
    await form.getByLabel("Type").selectOption({ label: type });
    await form.getByRole("button", { name: "Add column" }).click();
    await expect(form.getByRole("listitem").filter({ hasText: name })).toBeVisible();
  }

  await open(technical, `/w/${acmeId}`);
  await technical.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  const serial = technical.getByLabel("Serial of ticket #2");
  await serial.fill("SN-42");
  await serial.press("Enter");
  await saved(serial);
  // Escape takes back what was not saved yet.
  await serial.fill("oops");
  await serial.press("Escape");
  await expect(serial).toHaveValue("SN-42");
  const cost = technical.getByLabel("Cost of ticket #2");
  await cost.fill("12.50");
  await cost.press("Tab");
  await saved(cost);
  const due = technical.getByLabel("Due of ticket #2");
  await due.fill("2026-03-10");
  await due.press("Enter");
  await saved(due);
  const contact = technical.getByLabel("Contact of ticket #2");
  await contact.selectOption({ label: "Ada Admin" });
  await saved(contact);

  // In the panel, a timeline with its end before its start is refused.
  await technical.getByRole("link", { name: "Printer has no paper" }).click();
  const panel = technical.getByRole("dialog");
  await expect(panel.getByLabel("Serial")).toHaveValue("SN-42");
  await panel.getByLabel("Start of Visit").fill("2026-03-12");
  await panel.getByLabel("End of Visit").fill("2026-03-11");
  await panel.getByLabel("End of Visit").press("Enter");
  await expect(panel.getByRole("alert")).toContainText("A timeline needs both dates");
  await panel.getByLabel("End of Visit").fill("2026-03-14");
  await panel.getByLabel("End of Visit").press("Enter");
  await saved(panel.getByRole("group", { name: "Visit" }));
  await expect(panel.getByRole("alert")).toHaveCount(0);
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toHaveCount(0);
  await expect(technical).not.toHaveURL(/\/t\//);

  await technical.reload();
  await expect(technical.getByLabel("Cost of ticket #2")).toHaveValue("12.5");
  await expect(technical.getByLabel("End of Visit of ticket #2")).toHaveValue("2026-03-14");

  // Files of a File column are sent as they are chosen, and can be removed.
  const evidence = technical.getByLabel("Add files to Evidence of ticket #2");
  const holder = technical.getByRole("row").filter({ hasText: "Printer has no paper" });
  for (const name of ["photo-note.txt", "wrong.txt"]) {
    await evidence.setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(`about ${name}`) });
    await expect(holder.getByRole("link", { name })).toBeVisible();
  }
  await holder.getByRole("button", { name: "Remove wrong.txt" }).click();
  await expect(holder.getByRole("link", { name: "wrong.txt" })).toHaveCount(0);
  await evidence.setInputFiles({ name: "fake.pdf", mimeType: "application/pdf", buffer: Buffer.from("not one") });
  await expect(holder.getByRole("alert")).toContainText("is not the type its name says");

  await open(user, `/w/${acmeId}`);
  await user.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  const mine = user.getByRole("row").filter({ hasText: "Printer has no paper" });
  for (const text of ["SN-42", "12.5", "Mar 10, 2026", "Ada Admin", "Mar 12, 2026 – Mar 14, 2026"]) {
    await expect(mine).toContainText(text);
  }
  await expect(user.getByRole("main").locator("table input, table select")).toHaveCount(0);
  // The User downloads it, and cannot remove it.
  const received = user.waitForEvent("download");
  await mine.getByRole("link", { name: "photo-note.txt" }).click();
  expect(readFileSync(await (await received).path(), "utf8")).toBe("about photo-note.txt");
  await expect(mine.getByRole("button", { name: /^Remove/ })).toHaveCount(0);
  await expect(mine).not.toContainText("wrong.txt");

  // Removing a column hides it from everyone.
  await open(admin, admin.url());
  const listed = form.getByRole("listitem").filter({ hasText: "Serial" });
  admin.once("dialog", (dialog) => dialog.accept());
  await listed.getByRole("button", { name: "Delete" }).click();
  await expect(listed).toHaveCount(0);
  await user.reload();
  await expect(mine).toContainText("12.5");
  await expect(mine).not.toContainText("SN-42");
});

test("the Technical breaks a ticket into subitems, which the User only reads", async () => {
  await open(technical, `/w/${acmeId}`);
  await technical.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await technical.getByRole("link", { name: "Printer has no paper" }).click();
  const panel = technical.getByRole("dialog");
  await expect(panel).toContainText("No subitems.");
  const field = panel.getByLabel("New subitem");
  for (const title of ["Order paper", "Check the tray"]) {
    await field.fill(title);
    await field.press("Enter");
    await expect(panel.getByRole("listitem").filter({ hasText: title })).toBeVisible();
    await expect(field).toHaveValue("");
    await expect(field).toBeFocused();
  }
  const first = panel.getByRole("listitem").filter({ hasText: "Order paper" });
  await first.getByRole("button", { name: /^Take/ }).click();
  await expect(first).toContainText("Tess Technical");
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toHaveCount(0);

  // Under their ticket in the table, opened by keyboard, and worked there.
  const toggle = technical.getByRole("button", { name: "2 subitems of ticket #2" });
  await expect(technical.getByRole("row").filter({ hasText: "Order paper" })).toHaveCount(0);
  await toggle.press("Enter");
  const item = technical.getByRole("row").filter({ hasText: "Order paper" });
  const status = item.getByRole("combobox", { name: /^Status/ });
  await status.selectOption({ label: "Resolved" });
  await saved(status);
  await technical.reload();
  await technical.waitForLoadState("networkidle");
  await technical.getByRole("button", { name: "2 subitems of ticket #2" }).click();
  await expect(status.locator("option:checked")).toHaveText("Resolved");

  await open(user, `/w/${acmeId}`);
  await user.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await user.getByRole("button", { name: "2 subitems of ticket #2" }).click();
  const theirs = user.getByRole("row").filter({ hasText: "Order paper" });
  await expect(theirs).toContainText("Resolved");
  await expect(theirs).toContainText("Tess Technical");
  await expect(theirs.locator("input, select")).toHaveCount(0);
  await user.getByRole("link", { name: "Printer has no paper" }).click();
  const read = user.getByRole("dialog");
  await expect(read.getByRole("listitem").filter({ hasText: "Check the tray" })).toContainText("New");
  await expect(read.getByRole("textbox")).toHaveCount(1);
  await expect(read.getByRole("textbox")).toHaveAccessibleName("New comment");
  await expect(read.getByRole("button", { name: /Rename|Take|Add/ })).toHaveCount(0);

  // A subitem has a panel of its own, with its conversation.
  await read.getByRole("link", { name: "Check the tray" }).click();
  const sub = user.getByRole("dialog", { name: "#5 Check the tray" });
  await expect(sub).toContainText("No comments yet.");
  await expect(sub).not.toContainText("Description");
  await expect(sub.getByRole("combobox")).toHaveCount(0);
  const address = new URL(user.url()).pathname;

  await open(technical, `/w/${acmeId}`);
  await technical.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await technical.getByRole("button", { name: "2 subitems of ticket #2" }).click();
  await technical.getByRole("link", { name: "Check the tray" }).click();
  const tray = technical.getByRole("dialog", { name: "#5 Check the tray" });
  await tray.getByLabel("Internal note").check();
  await tray.getByLabel("New comment").fill("The tray is cracked.");
  await tray.getByRole("button", { name: "Add internal note" }).click();
  await expect(tray.getByRole("listitem").filter({ hasText: "cracked" })).toBeVisible();
  await tray.getByLabel("Status").selectOption({ label: "Waiting on User" });
  await saved(tray.getByLabel("Status"));

  await open(user, address);
  await expect(sub).not.toContainText("cracked");
  await sub.getByLabel("New comment").fill("The tray is in place.");
  await sub.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(sub).toContainText("The tray is in place.");
  await expect(sub).toContainText("In Progress");
  // Up to its ticket, and closing goes to the board.
  await sub.getByRole("link", { name: "#2 Printer has no paper" }).click();
  await expect(read).toContainText("Refilled.");
  await read.getByRole("button", { name: "Close" }).click();
  await expect(read).toHaveCount(0);
  await expect(user).not.toHaveURL(/\/t\//);
});

test("the Administrator deletes and restores a ticket, a subitem, a group and a board", async () => {
  const toBoard = async (page: Page) => {
    await open(page, `/w/${acmeId}`);
    await page.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Support", level: 1 })).toBeVisible();
  };
  const toTrash = async () => {
    await open(admin, `/w/${acmeId}`);
    await admin.getByRole("main").getByRole("link", { name: "Trash" }).click();
    await expect(admin.getByRole("heading", { name: "Acme trash" })).toBeVisible();
  };
  const restore = async (name: string) => {
    await admin.getByRole("button", { name: `Restore ${name}` }).click();
    await expect(admin.getByRole("button", { name: `Restore ${name}` })).toHaveCount(0);
  };
  const confirmNext = () => admin.once("dialog", (dialog) => dialog.accept());

  // The file the Technical took out of a column is there, and goes back.
  await toTrash();
  await restore("wrong.txt");
  await expect(admin.getByText("Nothing was deleted.")).toBeVisible();

  await toBoard(admin);
  await admin.getByRole("link", { name: "Printer has no paper" }).click();
  const panel = admin.getByRole("dialog");
  confirmNext();
  await panel.getByRole("button", { name: "Delete ticket #5" }).click();
  await expect(panel.getByRole("listitem").filter({ hasText: "Check the tray" })).toHaveCount(0);
  confirmNext();
  await panel.getByRole("button", { name: "Delete ticket #2" }).click();
  // Back on the board, without it.
  await expect(panel).toHaveCount(0);
  await expect(admin).not.toHaveURL(/\/t\//);
  await expect(admin.getByRole("heading", { name: "Page not found" })).toHaveCount(0);
  await expect(admin.getByRole("link", { name: "Printer has no paper" })).toHaveCount(0);

  await toBoard(user);
  await expect(user.getByRole("main")).not.toContainText("Printer has no paper");

  await toTrash();
  // The subitem would come back with its ticket, so only the ticket is listed.
  await expect(admin.getByRole("button", { name: /Restore #5/ })).toHaveCount(0);
  await restore("#2 Printer has no paper");
  await restore("#5 Check the tray");
  await toBoard(user);
  await user.getByRole("button", { name: "2 subitems of ticket #2" }).click();
  await expect(user.getByRole("row").filter({ hasText: "Check the tray" })).toBeVisible();

  // A subitem is deleted from its own panel too, which leaves for the board.
  await toBoard(admin);
  await admin.getByRole("button", { name: "2 subitems of ticket #2" }).click();
  await admin.getByRole("link", { name: "Check the tray" }).click();
  confirmNext();
  await panel.getByRole("button", { name: "Delete ticket #5" }).click();
  await expect(panel).toHaveCount(0);
  await expect(admin).not.toHaveURL(/\/t\//);
  await toTrash();
  await restore("#5 Check the tray");

  // A group, whose tickets move to another first.
  await open(admin, `/w/${acmeId}`);
  await admin.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await admin.getByRole("main").getByRole("link", { name: "Settings" }).click();
  const urgent = admin.getByRole("listitem").filter({ hasText: "Urgent" });
  await urgent.getByRole("button", { name: "Delete" }).click();
  await urgent.getByLabel("Move its tickets to").selectOption({ label: "Group 1" });
  await urgent.getByRole("button", { name: "Delete" }).last().click();
  await expect(urgent).toHaveCount(0);
  await toTrash();
  await restore("Urgent");

  // A board, from the company page.
  await open(admin, `/w/${acmeId}`);
  const board = admin.getByRole("main").getByRole("listitem").filter({ hasText: "Support" });
  confirmNext();
  await board.getByRole("button", { name: "Delete" }).click();
  await expect(board).toHaveCount(0);
  await toTrash();
  await restore("Support");
  await toBoard(user);
  await expect(user.getByRole("link", { name: "Printer has no paper" })).toBeVisible();

  expect((await open(user, `/w/${acmeId}/trash`))?.status()).toBe(403);
});

test("opening a board or a ticket is recorded, and nothing else is", async () => {
  const before = await opened(technicalEmail);
  const since = async () => {
    const now = await opened(technicalEmail);
    return { board: now.board - before.board, ticket: now.ticket - before.ticket };
  };

  // A page with a link to the board does not count: the link may be fetched ahead.
  await open(technical, `/w/${acmeId}`);
  await technical.getByRole("main").getByRole("link", { name: "Support", exact: true }).hover();
  await technical.waitForLoadState("networkidle");
  await technical.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await expect(technical.getByRole("heading", { name: "Support", level: 1 })).toBeVisible();
  await expect.poll(since).toEqual({ board: 1, ticket: 0 });

  const link = technical.getByRole("link", { name: "Server room is hot" });
  await link.hover();
  await link.click();
  const panel = technical.getByRole("dialog");
  await expect(panel).toBeVisible();
  await expect.poll(since).toEqual({ board: 1, ticket: 1 });

  // Saving redraws the page, and closing and filtering stay on the board: none of them opens anything.
  await panel.getByLabel("Priority").selectOption({ label: "High" });
  await saved(panel.getByLabel("Priority"));
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toHaveCount(0);
  await technical.getByLabel("Search by title or number").fill("Server");
  const priority = technical.getByLabel("Priority of ticket #1");
  await priority.selectOption({ label: "Critical" });
  await saved(priority);
  await link.click();
  await expect(panel).toBeVisible();
  await expect.poll(since).toEqual({ board: 1, ticket: 2 });

  // Loading the ticket's address brings the board as well.
  const address = technical.url();
  await open(technical, address);
  await expect.poll(since).toEqual({ board: 2, ticket: 3 });
});

test("another User does not see the first one's ticket", async () => {
  await open(admin, "/admin/invitations");
  await admin.getByLabel("Email").fill(otherEmail);
  await admin.getByLabel("Acme").check();
  await admin.getByRole("button", { name: "Send invitation" }).click();
  await expect(admin.getByRole("status")).toHaveText("Invitation sent.");

  await open(technical, `/w/${acmeId}`);
  await technical.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  const address = (await technical.getByRole("link", { name: "Printer has no paper" }).getAttribute("href"))!;

  const other = await (await admin.context().browser()!.newContext()).newPage();
  await acceptInvitation(other, await emailedLink(otherEmail, "You are invited to ITask"), "Olga Other");
  await open(other, `/w/${acmeId}`);
  await other.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await expect(other.getByText("You have no tickets on this board yet.")).toBeVisible();
  await expect(other.getByRole("main")).not.toContainText("Printer has no paper");
  expect((await open(other, address))?.status()).toBe(404);
  await expect(other.locator("body")).not.toContainText("Printer has no paper");
  // Refused, so nothing was opened.
  expect((await opened(otherEmail, address.split("/").pop())).ticket).toBe(0);
  await other.context().close();
});

test("a link says that it is loading while the server answers", async () => {
  await open(technical, `/w/${acmeId}`);
  await technical.route(/\/b\//, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
  const loading = technical.getByRole("img", { name: "Loading…" });

  await technical.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await expect(loading).toBeVisible();
  await expect(technical.getByRole("heading", { name: "Support", level: 1 })).toBeVisible();
  await technical.getByRole("link", { name: "Printer has no paper" }).click();
  await expect(loading).toBeVisible();
  await expect(technical.getByRole("dialog")).toBeVisible();
  // Waits for the requests still held back, which would otherwise fail during the next journey.
  await technical.unrouteAll({ behavior: "wait" });
});

test("the Technical and the User talk in the ticket, and internal notes stay inside", async () => {
  await open(user, `/w/${acmeId}`);
  await user.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await user.getByRole("button", { name: "New ticket" }).click();
  await user.getByLabel("Title", { exact: true }).fill("Mouse does not move");
  await user.getByRole("button", { name: "Create ticket" }).click();
  await user.getByRole("link", { name: "Mouse does not move" }).click();
  await expect(user.getByRole("dialog")).toContainText("No comments yet.");
  await expect(user.getByRole("dialog").getByLabel("Internal note")).toHaveCount(0);
  const address = new URL(user.url()).pathname;

  await open(technical, address);
  const panel = technical.getByRole("dialog");
  const comment = panel.getByLabel("New comment");
  await panel.getByLabel("Internal note").check();
  await comment.fill("The cable is probably loose.");
  await panel.getByRole("button", { name: "Add internal note" }).click();
  await expect(comment).toHaveValue("");
  await expect(panel.getByRole("listitem").filter({ hasText: "cable is probably" })).toContainText("Internal note");
  // It stays chosen, so a second note is not published by mistake.
  await expect(panel.getByLabel("Internal note")).toBeChecked();
  await panel.getByLabel("Internal note").uncheck();
  await comment.fill("Which computer is it? See https://example.com/help.");
  await panel.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(comment).toHaveValue("");
  await expect(panel.getByRole("link", { name: "https://example.com/help" })).toBeVisible();
  // A mention, by keyboard. Escape closes the list and not the panel.
  await comment.pressSequentially("@um");
  await expect(panel.getByRole("listbox").getByRole("option")).toHaveText(["Uma User"]);
  await comment.press("Escape");
  await expect(panel.getByRole("listbox")).toHaveCount(0);
  await expect(panel).toBeVisible();
  await comment.fill("");
  await comment.pressSequentially("@um");
  await comment.press("Enter");
  await expect(comment).toHaveValue("@Uma User ");
  await comment.pressSequentially("please check.");
  await panel.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(panel.locator("mark")).toHaveText("@Uma User");
  await panel.getByLabel("Status", { exact: true }).selectOption({ label: "Waiting on User" });
  await saved(panel.getByLabel("Status", { exact: true }));

  await open(user, address);
  const mine = user.getByRole("dialog");
  await expect(mine).toContainText("Which computer is it?");
  await expect(mine).toContainText("Tess Technical");
  await expect(mine).not.toContainText("cable is probably");
  await expect(mine).toContainText("Waiting on User");
  // The User is offered only who is already in the ticket.
  await mine.getByLabel("New comment").pressSequentially("The one at the front desk, @");
  await expect(mine.getByRole("listbox").getByRole("option")).toHaveText(["Tess Technical"]);
  await mine.getByRole("option", { name: "Tess Technical" }).click();
  await mine.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(mine).toContainText("The one at the front desk, @Tess Technical");
  await expect(mine.locator("mark").filter({ hasText: "Tess" })).toHaveText("@Tess Technical");
  await expect(mine).toContainText("In Progress");

  // The author corrects the reply, by keyboard; Escape leaves the editing and not the panel.
  await open(technical, address);
  const reply = panel.getByRole("listitem").filter({ hasText: "Which computer" });
  await reply.getByRole("button", { name: "Edit comment" }).click();
  await panel.getByLabel("Comment text").fill("Not this");
  await panel.getByLabel("Comment text").press("Escape");
  await expect(reply).toContainText("Which computer is it?");
  await expect(panel).toBeVisible();
  await reply.getByRole("button", { name: "Edit comment" }).click();
  await panel.getByLabel("Comment text").fill("Which computer is it exactly? See https://example.com/help.");
  await panel.getByRole("button", { name: "Save", exact: true }).click();
  const corrected = panel.getByRole("listitem").filter({ hasText: "Which computer is it exactly?" });
  await expect(corrected).toContainText("edited");
  await expect(panel.getByRole("button", { name: /Delete comment/ })).toHaveCount(0);

  // The Administrator deletes it, and restores it from the trash.
  await open(admin, address);
  admin.once("dialog", (dialog) => dialog.accept());
  await admin
    .getByRole("dialog")
    .getByRole("listitem")
    .filter({ hasText: "exactly" })
    .getByRole("button", { name: "Delete comment" })
    .click();
  await expect(admin.getByRole("dialog")).not.toContainText("Which computer is it exactly?");
  await open(user, address);
  await expect(mine).not.toContainText("Which computer");
  await open(admin, `/w/${acmeId}/trash`);
  const restore = admin.getByRole("button", {
    name: "Restore Which computer is it exactly? See https://example.com/help.",
  });
  await restore.click();
  await expect(restore).toHaveCount(0);
  await open(user, address);
  await expect(mine).toContainText("Which computer is it exactly?");

  await open(technical, address);
  await panel.getByLabel("Status", { exact: true }).selectOption({ label: "Closed" });
  await saved(panel.getByLabel("Status", { exact: true }));
  await open(user, address);
  await expect(mine).toContainText("This ticket is closed.");
  await expect(mine.getByLabel("New comment")).toHaveCount(0);
});

test("a User opens a ticket with a file, and files follow who may see them", async () => {
  const pdf = (name: string, text: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from(text) });

  await open(user, `/w/${acmeId}`);
  await user.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await user.getByRole("button", { name: "New ticket" }).click();
  await user.getByLabel("Title", { exact: true }).fill("Invoice does not print");
  // A type that is not accepted is said before anything is sent.
  await user.getByLabel("Attach files").setInputFiles({ name: "tool.exe", mimeType: "x", buffer: Buffer.from("MZ") });
  await expect(user.getByRole("main").getByRole("alert")).toContainText("This type of file is not accepted");
  await user.getByLabel("Attach files").setInputFiles(pdf("invoice.pdf", "%PDF-1.7 the invoice"));
  await user.getByRole("button", { name: "Create ticket" }).click();

  await user.getByRole("link", { name: "Invoice does not print" }).click();
  const mine = user.getByRole("dialog");
  const files = mine.getByRole("region", { name: "Files" });
  const received = user.waitForEvent("download");
  await files.getByRole("link", { name: "invoice.pdf" }).click();
  const download = await received;
  expect(download.suggestedFilename()).toBe("invoice.pdf");
  expect(readFileSync(await download.path(), "utf8")).toBe("%PDF-1.7 the invoice");
  const address = new URL(user.url()).pathname;
  const fileAddress = (await files.getByRole("link", { name: "invoice.pdf" }).getAttribute("href"))!;

  // The Technical attaches one to an internal note, and one to a comment with no text.
  await open(technical, address);
  const panel = technical.getByRole("dialog");
  await panel.getByLabel("Internal note").check();
  await panel.getByLabel("Attach files").setInputFiles(pdf("diagnosis.pdf", "%PDF-1.7 internal"));
  await panel.getByRole("button", { name: "Add internal note" }).click();
  await expect(panel.getByRole("region", { name: "Files" })).toContainText("diagnosis.pdf");
  await panel.getByLabel("Internal note").uncheck();
  await panel.getByLabel("Attach files").setInputFiles(pdf("manual.pdf", "%PDF-1.7 manual"));
  await panel.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(panel.getByRole("region", { name: "Files" })).toContainText("manual.pdf");

  // A file that is not what its name says is refused.
  await panel.getByLabel("Attach files").setInputFiles(pdf("fake.pdf", "this is not a PDF"));
  await panel.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText("is not the type its name says");

  const noteFile = panel.getByRole("region", { name: "Files" }).getByRole("link", { name: "diagnosis.pdf" });
  const noteAddress = (await noteFile.getAttribute("href"))!;

  await open(user, address);
  await expect(mine.getByRole("region", { name: "Files" })).toContainText("manual.pdf");
  await expect(mine).not.toContainText("diagnosis.pdf");
  // Nor by asking for the internal note's file by its address.
  expect((await user.request.get(new URL(noteAddress, user.url()).href, { maxRedirects: 0 })).status()).toBe(404);

  // The Administrator deletes a file, which leaves every list, and restores it from the trash.
  await open(admin, address);
  const list = admin.getByRole("dialog").getByRole("region", { name: "Files" });
  admin.once("dialog", (dialog) => dialog.accept());
  await list.getByRole("button", { name: "Delete manual.pdf" }).click();
  await expect(list).not.toContainText("manual.pdf");
  await user.reload();
  await expect(mine.getByRole("region", { name: "Files" })).toContainText("invoice.pdf");
  await expect(mine).not.toContainText("manual.pdf");
  await expect(mine.getByRole("button", { name: /^Delete/ })).toHaveCount(0);
  await open(admin, `/w/${acmeId}/trash`);
  const restore = admin.getByRole("button", { name: "Restore manual.pdf" });
  await restore.click();
  await expect(restore).toHaveCount(0);
  await user.reload();
  await expect(mine.getByRole("region", { name: "Files" })).toContainText("manual.pdf");

  // Without signing in there is no file.
  const stranger = await user.context().browser()!.newContext();
  expect((await stranger.request.get(new URL(fileAddress, user.url()).href)).status()).toBe(401);
  await stranger.close();
});

test("an open board follows what others change, without reloading", async () => {
  // Several rounds of waiting for the next check.
  test.setTimeout(120_000);
  const toBoard = async (page: Page, name = "Support") => {
    await open(page, `/w/${acmeId}`);
    await page.getByRole("main").getByRole("link", { name, exact: true }).click();
    await expect(page.getByRole("heading", { name, level: 1 })).toBeVisible();
  };
  // The screens ask every ten seconds.
  const soon = { timeout: 30_000 };

  await toBoard(technical);
  await toBoard(user);
  // What the Technical is doing stays through the updates.
  await technical.getByRole("searchbox").fill("Live");
  await expect(technical.getByRole("status").filter({ hasText: "No tickets match" })).toBeVisible();
  const before = await opened(technicalEmail);

  await user.getByRole("button", { name: "New ticket" }).click();
  await user.getByLabel("Title", { exact: true }).fill("Live ticket");
  await user.getByRole("button", { name: "Create ticket" }).click();
  const row = (page: Page) => page.getByRole("row").filter({ hasText: "Live ticket" });
  await expect(row(user)).toBeVisible();
  await expect(row(technical)).toBeVisible(soon);
  // What arrived from someone else is highlighted and announced; one's own is not.
  await expect(row(technical)).toHaveAttribute("data-fresh", "true");
  await expect(technical.getByRole("status").filter({ hasText: "Updated with other people" })).toBeVisible();
  await expect(row(user)).not.toHaveAttribute("data-fresh");
  await expect(technical.getByRole("searchbox")).toHaveValue("Live");
  await expect(technical.getByRole("searchbox")).toBeFocused();

  const status = row(technical).getByRole("combobox", { name: /^Status of/ });
  await status.selectOption({ label: "Resolved" });
  await saved(status);
  await expect(row(user)).toContainText("Resolved", soon);
  await expect(row(user)).toHaveAttribute("data-fresh", "true");
  await expect(row(technical)).not.toHaveAttribute("data-fresh");
  // Drawing the board again is not opening it.
  expect(await opened(technicalEmail)).toEqual(before);

  // A board deleted under someone's eyes.
  await open(admin, `/w/${acmeId}`);
  await admin.getByLabel("Board name").fill("Short lived");
  await admin.getByRole("button", { name: "Create board" }).click();
  const listed = admin.getByRole("main").getByRole("listitem").filter({ hasText: "Short lived" });
  await expect(listed).toBeVisible();
  await toBoard(user, "Short lived");
  admin.once("dialog", (dialog) => dialog.accept());
  await listed.getByRole("button", { name: "Delete" }).click();
  await expect(listed).toHaveCount(0);
  await expect(user.getByRole("main").getByRole("alert")).toHaveText("This board is no longer available.", soon);

  // A session that ended: the next check goes to sign-in.
  const elsewhere = await (await user.context().browser()!.newContext()).newPage();
  await open(elsewhere, "/sign-in");
  await signIn(elsewhere, password);
  await expect(elsewhere.getByRole("heading", { name: "Welcome, Uma User" })).toBeVisible();
  await toBoard(elsewhere);
  await elsewhere.context().clearCookies();
  await elsewhere.waitForURL("**/sign-in**", soon);
  await elsewhere.context().close();
});

test("an open ticket follows what others change, keeping what is being typed", async () => {
  test.setTimeout(150_000);
  const soon = { timeout: 30_000 };
  const toTicket = async (page: Page) => {
    await open(page, `/w/${acmeId}`);
    await page.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
    await page.getByRole("link", { name: "Live ticket" }).click();
    const panel = page.getByRole("dialog");
    await expect(panel).toBeVisible();
    return panel;
  };
  const say = async (panel: Locator, text: string) => {
    await panel.getByLabel("New comment").fill(text);
    await panel.getByRole("button", { name: "Comment", exact: true }).click();
    await expect(panel.getByLabel("New comment")).toHaveValue("");
  };
  const mine = await toTicket(technical);
  const theirs = await toTicket(user);
  const before = await opened(technicalEmail);

  // Half written: a comment and a title.
  await mine.getByLabel("New comment").fill("Half a sentence");
  await mine.getByLabel("Title").fill("Renaming this");
  await say(theirs, "Any news?");
  const asked = mine.getByRole("listitem").filter({ hasText: "Any news?" });
  await expect(asked).toBeVisible(soon);
  await expect(asked).toHaveAttribute("data-fresh", "true");
  await expect(theirs.getByRole("listitem").filter({ hasText: "Any news?" })).not.toHaveAttribute("data-fresh");
  await expect(mine.getByLabel("New comment")).toHaveValue("Half a sentence");
  await expect(mine.getByLabel("Title")).toHaveValue("Renaming this");

  // The User sees the reply and the status without reloading.
  await mine.getByLabel("Status").selectOption({ label: "In Progress" });
  await saved(mine.getByLabel("Status"));
  await say(mine, "Looking now");
  await expect(theirs.getByRole("listitem").filter({ hasText: "Looking now" })).toBeVisible(soon);
  await expect(theirs).toContainText("In Progress");

  // A comment deleted while its author edits it.
  const written = mine.getByRole("listitem").filter({ hasText: "Looking now" });
  await written.getByRole("button", { name: "Edit comment" }).click();
  const theOther = await toTicket(admin);
  admin.once("dialog", (dialog) => dialog.accept());
  await theOther
    .getByRole("listitem")
    .filter({ hasText: "Looking now" })
    .getByRole("button", { name: "Delete comment" })
    .click();
  await expect(mine.getByRole("alert")).toHaveText("The comment you were editing was deleted.", soon);

  // And the ticket deleted while it is open: the panel closes, and the row goes.
  admin.once("dialog", (dialog) => dialog.accept());
  await theOther.getByRole("button", { name: /^Delete ticket #/ }).click();
  await expect(technical.getByRole("main").getByRole("alert")).toHaveText(
    "The ticket you had open is no longer available.",
    soon,
  );
  await expect(technical.getByRole("dialog")).toHaveCount(0);
  await expect(technical).not.toHaveURL(/\/t\//);
  await expect(technical.getByRole("link", { name: "Live ticket" })).toHaveCount(0, soon);
  // None of this was the Technical opening anything.
  expect(await opened(technicalEmail)).toEqual(before);
});

test("two people type in the same field, and the second is warned", async () => {
  test.setTimeout(150_000);
  const soon = { timeout: 30_000 };
  const toBoard = async (page: Page) => {
    await open(page, `/w/${acmeId}`);
    await page.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Support", level: 1 })).toBeVisible();
  };
  const toTicket = async (page: Page) => {
    await toBoard(page);
    await page.getByRole("link", { name: "Printer has no paper" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    return page.getByRole("dialog");
  };
  const mine = await toTicket(technical);
  const theirs = await toTicket(admin);

  // Their change arrives while mine is half typed.
  await mine.getByLabel("Description").fill("My account of it");
  await theirs.getByLabel("Description").fill("Their account of it");
  await theirs.getByRole("button", { name: "Save description" }).click();
  await expect(mine.getByRole("alert")).toContainText("Their account of it", soon);
  await expect(mine.getByLabel("Description")).toHaveValue("My account of it");
  await mine.getByRole("button", { name: "Keep mine" }).click();
  await expect(mine.getByRole("alert")).toHaveCount(0);
  await expect(theirs.getByLabel("Description")).toHaveValue("My account of it", soon);

  // And one that is saved before the next check: the server refuses, and shows theirs.
  await mine.getByLabel("Description").fill("Mine again");
  await theirs.getByLabel("Description").fill("Theirs again");
  await theirs.getByRole("button", { name: "Save description" }).click();
  await expect(theirs.getByRole("button", { name: "Save description" })).toHaveCount(0);
  const save = mine.getByRole("button", { name: "Save description" });
  // The update may get there first, and the warning take the button's place.
  if (await save.isVisible()) await save.click().catch(() => {});
  await expect(mine.getByRole("alert")).toContainText("Theirs again", soon);
  await mine.getByRole("button", { name: "Use theirs" }).click();
  await expect(mine.getByLabel("Description")).toHaveValue("Theirs again");

  // A typed cell in the table, the same way.
  await toBoard(technical);
  await toBoard(admin);
  const cost = (page: Page) => page.getByLabel("Cost of ticket #2");
  await cost(technical).fill("99");
  await cost(admin).fill("20");
  await cost(admin).press("Enter");
  await saved(cost(admin));
  const row = technical.getByRole("row").filter({ hasText: "Printer has no paper" });
  await expect(row.getByRole("alert")).toContainText("20", soon);
  await expect(cost(technical)).toHaveValue("99");
  await row.getByRole("button", { name: "Use theirs" }).click();
  await expect(cost(technical)).toHaveValue("20");

  // A title, renamed by both.
  const rename = async (page: Page, title: string) => {
    await page.getByRole("button", { name: "Rename ticket #2" }).click();
    await page.getByLabel("Title of ticket #2").fill(title);
  };
  await rename(technical, "Printer: my words");
  await rename(admin, "Printer: their words");
  await admin.getByLabel("Title of ticket #2").press("Enter");
  await expect(admin.getByRole("link", { name: "Printer: their words" })).toBeVisible();
  const renaming = technical.getByRole("row").filter({ has: technical.getByLabel("Title of ticket #2") });
  await expect(renaming.getByRole("alert")).toContainText("Printer: their words", soon);
  await expect(technical.getByLabel("Title of ticket #2")).toHaveValue("Printer: my words");
  await renaming.getByRole("button", { name: "Keep mine" }).click();
  await expect(admin.getByRole("link", { name: "Printer: my words" })).toBeVisible(soon);
  await rename(admin, "Printer has no paper");
  await admin.getByLabel("Title of ticket #2").press("Enter");
  await expect(technical.getByRole("link", { name: "Printer has no paper" })).toBeVisible(soon);

  // Someone moves the ticket to another group while a cell of it is being typed in.
  await technical.getByRole("button", { name: "2 subitems of ticket #2" }).click();
  await cost(technical).fill("123");
  const table = (page: Page, group: string) => page.getByRole("table", { name: group });
  const from = (await table(technical, "Urgent").getByLabel("Cost of ticket #2").count()) ? "Urgent" : "Group 1";
  const to = from === "Urgent" ? "Group 1" : "Urgent";
  await admin.getByRole("link", { name: "Printer has no paper" }).click();
  await admin.getByRole("dialog").getByLabel("Group").selectOption({ label: to });
  await saved(admin.getByRole("dialog").getByLabel("Group"));
  await expect(technical.getByRole("status").filter({ hasText: "Updated with other people" })).toBeVisible(soon);
  await expect(cost(technical)).toBeFocused();
  await expect(cost(technical)).toHaveValue("123");
  // Once the row is left, the ticket goes where it now belongs.
  await technical.getByRole("heading", { name: "Support", level: 1 }).click();
  await expect(table(technical, to).getByLabel("Cost of ticket #2")).toHaveValue("123", soon);
  // What was open stays open.
  await expect(technical.getByRole("row").filter({ hasText: "Check the tray" })).toBeVisible();
});

test("the board as a Kanban, which a User only reads", async () => {
  await open(user, `/w/${acmeId}`);
  await user.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await expect(user.getByRole("heading", { name: "Support", level: 1 })).toBeVisible();
  const before = await opened(userEmail);
  await user.getByRole("searchbox").fill("Printer");
  await user.getByRole("button", { name: "Kanban" }).click();

  const columns = user.getByRole("region", { name: "Tickets by status, scroll sideways" });
  // Every status of the board is a column, used or not.
  for (const name of ["New", "Triage", "In Progress", "Waiting on User", "Resolved", "Closed"]) {
    await expect(columns.getByRole("region", { name })).toBeVisible();
  }
  await expect(user.getByRole("table")).toHaveCount(0);
  const card = columns.getByRole("listitem").filter({ hasText: "Printer has no paper" });
  await expect(card).toContainText("2 subitems");
  // The columns scroll inside the page, which never gets wider than the screen.
  expect(await user.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  // Only their own, and nothing to change on a card.
  await expect(user.getByRole("main")).not.toContainText("Server room is hot");
  await expect(columns.getByRole("combobox")).toHaveCount(0);
  await expect(columns.getByRole("button")).toHaveCount(0);
  // The search came along, and the address keeps both.
  await expect(user.getByRole("searchbox")).toHaveValue("Printer");
  await expect(user).toHaveURL(/view=kanban/);
  expect(await opened(userEmail)).toEqual(before);

  await user.reload();
  await expect(card).toBeVisible();
  await card.getByRole("link").click();
  await expect(user.getByRole("dialog")).toBeVisible();
  await user.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(user.getByRole("dialog")).toHaveCount(0);
  await expect(card).toBeVisible();
  await expect(user).toHaveURL(/view=kanban/);

  // A filter carries over as the search does.
  await user.getByRole("searchbox").fill("");
  await user.getByRole("button", { name: "Priority" }).click();
  await user.getByRole("menuitemcheckbox", { name: "Low" }).click();
  await user.keyboard.press("Escape");
  await expect(columns.getByRole("listitem")).toHaveCount(0);
  await user.getByRole("button", { name: "Table" }).click();
  await expect(user).toHaveURL(/priority=LOW/);
  await user.getByRole("button", { name: "Clear" }).click();
  await user.getByRole("searchbox").fill("Printer");

  await expect(user.getByRole("table").first()).toBeVisible();
  await expect(user.getByRole("searchbox")).toHaveValue("Printer");
  await expect(user).not.toHaveURL(/view=/);
});

test("a Technical changes tickets from their cards, and the User sees them move", async () => {
  test.setTimeout(150_000);
  const soon = { timeout: 30_000 };
  const phone = test.info().project.name === "phone";
  const toKanban = async (page: Page) => {
    await open(page, `/w/${acmeId}`);
    await page.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
    await page.getByRole("button", { name: "Kanban" }).click();
    await expect(page.getByRole("region", { name: "Tickets by status, scroll sideways" })).toBeVisible();
  };
  const column = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
  const card = (page: Page, status: string) =>
    column(page, status).getByRole("listitem").filter({ hasText: "Printer has no paper" });
  await toKanban(technical);
  await toKanban(user);
  const anywhere = technical.getByRole("listitem").filter({ hasText: "Printer has no paper" });
  const choice = anywhere.getByRole("combobox", { name: "Status of ticket #2" });

  // By the list, which also works without a pointer. The keyboard stays with the card.
  await choice.focus();
  await choice.selectOption({ label: "Waiting on User" });
  await expect(card(technical, "Waiting on User")).toBeVisible();
  await expect(choice).toBeFocused();
  await expect(card(user, "Waiting on User")).toBeVisible(soon);

  // Dragging is for a pointer that can: on a phone a finger scrolls.
  await expect(anywhere).toHaveAttribute("draggable", phone ? "false" : "true");
  if (!phone) {
    await anywhere.dragTo(column(technical, "In Progress"));
    await expect(card(technical, "In Progress")).toBeVisible();
    await expect(card(user, "In Progress")).toBeVisible(soon);
  }

  // A change that does not get through: the card goes back, and says why.
  const before = phone ? "Waiting on User" : "In Progress";
  await technical.route("**/b/**", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await choice.selectOption({ label: "Closed" });
  await expect(card(technical, before).getByRole("alert")).toHaveText("Something went wrong. Try again.");
  await technical.unroute("**/b/**");

  // Taking a free ticket, from its card.
  await user.getByRole("button", { name: "New ticket" }).click();
  await user.getByLabel("Title", { exact: true }).fill("Card to take");
  await user.getByRole("button", { name: "Create ticket" }).click();
  const fresh = technical.getByRole("listitem").filter({ hasText: "Card to take" });
  await expect(fresh).toBeVisible(soon);
  await fresh.getByRole("button", { name: /^Take ticket/ }).click();
  await expect(fresh).toContainText("Tess Technical");
  // An Administrator assigns from the card.
  await toKanban(admin);
  const assignee = admin
    .getByRole("listitem")
    .filter({ hasText: "Card to take" })
    .getByRole("combobox", { name: /^Assignee of/ });
  await assignee.selectOption({ label: "Ada Admin" });
  await saved(assignee);
  await expect(fresh.getByText("Ada Admin", { exact: true })).toBeVisible(soon);
  // The User's cards offer nothing to change, and cannot be dragged.
  await expect(user.getByRole("main").getByRole("combobox")).toHaveCount(0);
  await expect(user.getByRole("main").getByRole("listitem").filter({ hasText: "Card to take" })).toHaveAttribute(
    "draggable",
    "false",
  );
});

test("the Kanban follows others, and holds still while a card is dragged", async () => {
  test.setTimeout(150_000);
  const soon = { timeout: 30_000 };
  const toKanban = async (page: Page) => {
    await open(page, `/w/${acmeId}`);
    await page.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
    await page.getByRole("button", { name: "Kanban" }).click();
    await expect(page.getByRole("region", { name: "Tickets by status, scroll sideways" })).toBeVisible();
  };
  const column = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
  const card = (page: Page) => page.getByRole("listitem").filter({ hasText: "Card to take" });
  await toKanban(technical);
  await toKanban(admin);
  const theirs = card(admin).getByRole("combobox", { name: /^Status of/ });
  // Someone else's change moves the card and highlights it; one's own does neither mark nor announce.
  const mine = card(technical).getByRole("combobox", { name: /^Status of/ });
  await mine.focus();
  await theirs.selectOption({ label: "Triage" });
  await expect(column(technical, "Triage").getByRole("listitem").filter({ hasText: "Card to take" })).toBeVisible(soon);
  await expect(card(technical)).toHaveAttribute("data-fresh", "true");
  await expect(card(admin)).not.toHaveAttribute("data-fresh");
  // The keyboard stays with the card.
  await expect(mine).toBeFocused();

  if (test.info().project.name === "phone") return;
  // Half way through a drag, someone moves the same card. The events are sent one by one, so that
  // the drag can be held open: a whole drag by the pointer is in the journey before this one.
  const dataTransfer = await technical.evaluateHandle(() => new DataTransfer());
  const announced = technical.getByRole("status").filter({ hasText: "Updated with other people" });
  // The announcement of the last change has to be gone, so the next one is news.
  await expect(announced).toHaveCount(0);
  await card(technical).dispatchEvent("dragstart", { dataTransfer });
  await theirs.selectOption({ label: "Closed" });
  await expect(announced).toBeVisible(soon);
  await expect(column(technical, "Triage").getByRole("listitem").filter({ hasText: "Card to take" })).toBeVisible();
  // Dropped, the last choice wins.
  await column(technical, "In Progress").dispatchEvent("dragover", { dataTransfer });
  await column(technical, "In Progress").dispatchEvent("drop", { dataTransfer });
  await card(technical).dispatchEvent("dragend", { dataTransfer });
  await expect(
    column(technical, "In Progress").getByRole("listitem").filter({ hasText: "Card to take" }),
  ).toBeVisible();
  await expect(column(admin, "In Progress").getByRole("listitem").filter({ hasText: "Card to take" })).toBeVisible(
    soon,
  );
});

test("the board as a Calendar, which a User only reads", async () => {
  await open(user, `/w/${acmeId}`);
  await user.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await expect(user.getByRole("heading", { name: "Support", level: 1 })).toBeVisible();
  const before = await opened(userEmail);
  await user.getByRole("button", { name: "Calendar" }).click();
  // The first date column of the board, and the current month.
  await expect(user.getByLabel("Dates from").locator("option:checked")).toHaveText("Due");
  await expect(user.locator('[aria-current="date"]')).toHaveCount(1);
  await user.getByRole("button", { name: "Previous month" }).click();
  await expect(user).toHaveURL(/month=\d{4}-\d{2}/);
  await user.getByRole("button", { name: "Today" }).click();
  await expect(user).not.toHaveURL(/month=/);
  expect(await opened(userEmail)).toEqual(before);

  await open(user, `${new URL(user.url()).pathname}?view=calendar&month=2026-03`);
  await expect(user.getByRole("heading", { name: "March 2026" })).toBeVisible();
  const day = (name: string) => user.getByRole("listitem", { name });
  const due = day("Tuesday, March 10, 2026").getByRole("link", { name: /Printer has no paper/ });
  await expect(due).toBeVisible();
  // Only their own, those without a date apart, and nothing to change.
  await expect(user.getByRole("main")).not.toContainText("Server room is hot");
  await expect(user.getByRole("region", { name: "No date" })).toContainText("Card to take");
  await expect(user.getByRole("main").getByRole("combobox")).toHaveCount(1);
  await expect(user.getByRole("main").locator('input[type="date"]')).toHaveCount(0);
  await expect(user.getByRole("main").getByRole("button", { name: /^Dates of/ })).toHaveCount(0);
  // On a phone the days with nothing are left out.
  if (test.info().project.name === "phone") await expect(day("Monday, March 16, 2026")).toBeHidden();
  else await expect(day("Monday, March 16, 2026")).toBeVisible();
  expect(await user.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // A timeline is on each of its days.
  await user.getByLabel("Dates from").selectOption({ label: "Visit" });
  for (const name of ["Thursday, March 12", "Friday, March 13", "Saturday, March 14"]) {
    await expect(day(`${name}, 2026`).getByRole("link", { name: /Printer has no paper/ })).toBeVisible();
  }
  await expect(day("Sunday, March 15, 2026").getByRole("link")).toHaveCount(0);

  await user.reload();
  await expect(user.getByLabel("Dates from").locator("option:checked")).toHaveText("Visit");
  await day("Friday, March 13, 2026").getByRole("link").click();
  await expect(user.getByRole("dialog")).toBeVisible();
  await user.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(user.getByRole("dialog")).toHaveCount(0);
  await expect(user.getByRole("heading", { name: "March 2026" })).toBeVisible();
});

test("a Technical changes dates on the Calendar, and the User sees the new day", async () => {
  test.setTimeout(150_000);
  const soon = { timeout: 30_000 };
  const phone = test.info().project.name === "phone";
  const toMarch = async (page: Page) => {
    await open(page, `/w/${acmeId}`);
    await page.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Support", level: 1 })).toBeVisible();
    await open(page, `${new URL(page.url()).pathname}?view=calendar&month=2026-03`);
    await expect(page.getByRole("heading", { name: "March 2026" })).toBeVisible();
  };
  const ticket = (page: Page, date: number) =>
    page
      .getByRole("listitem", { name: new RegExp(`March ${date}, 2026`) })
      .getByRole("listitem")
      .filter({ hasText: "Printer has no paper" });
  await toMarch(technical);
  await toMarch(user);

  // By the date field, which also works by keyboard and on a phone.
  const button = technical.getByRole("button", { name: "Dates of ticket #2" });
  await button.press("Enter");
  const fields = technical.getByRole("region", { name: "Dates of ticket #2" });
  await expect(fields).toBeFocused();
  const due = fields.getByLabel("Due of ticket #2");
  await due.fill("2026-03-18");
  await due.press("Enter");
  await expect(ticket(technical, 18)).toBeVisible();
  await expect(ticket(user, 18)).toBeVisible(soon);
  await expect(ticket(user, 10)).toHaveCount(0);
  await due.press("Escape");
  await expect(fields).toHaveCount(0);
  await expect(button).toBeFocused();

  // Removed, it is listed without a date.
  await button.click();
  await fields.getByRole("button", { name: "Remove date" }).click();
  const undated = technical.getByRole("region", { name: "No date" }).getByRole("listitem");
  await expect(undated.filter({ hasText: "Printer has no paper" })).toBeVisible();
  await expect(due).toHaveValue("");
  await due.fill("2026-03-10");
  await due.press("Enter");
  await fields.getByRole("button", { name: "Close" }).click();
  await expect(ticket(technical, 10)).toBeVisible();

  // Dragging is for a pointer that can: on a phone a finger scrolls.
  await expect(ticket(technical, 10)).toHaveAttribute("draggable", phone ? "false" : "true");
  if (phone) return;
  const day = (date: number) => technical.getByRole("listitem", { name: new RegExp(`March ${date}, 2026`) });
  await ticket(technical, 10).dragTo(day(11));
  await expect(ticket(technical, 11)).toBeVisible();
  await expect(ticket(user, 11)).toBeVisible(soon);

  // A timeline moves whole, by the day it was carried from.
  await technical.getByLabel("Dates from").selectOption({ label: "Visit" });
  // In view first: a page that has to scroll in the middle of a drag loses the drop.
  await day(20).scrollIntoViewIfNeeded();
  await ticket(technical, 13).dragTo(day(20));
  for (const date of [19, 20, 21]) await expect(ticket(technical, date)).toBeVisible();
  await expect(ticket(technical, 12)).toHaveCount(0);

  // From No date, it starts and ends on the day it is dropped on.
  const card = technical.getByRole("listitem").filter({ hasText: "Card to take" });
  await card.dragTo(day(24));
  await expect(day(24).getByRole("listitem").filter({ hasText: "Card to take" })).toBeVisible();
  await expect(day(25).getByRole("listitem")).toHaveCount(0);

  // A change that does not get through: the ticket goes back, and says why.
  await technical.route("**/b/**", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await ticket(technical, 20).dragTo(day(27));
  await expect(technical.getByRole("alert").filter({ hasText: "#2" })).toContainText("Something went wrong");
  await expect(ticket(technical, 20)).toBeVisible();
  await expect(ticket(technical, 27)).toHaveCount(0);
  await technical.unroute("**/b/**");

  // Someone else changes the date while it is being carried: theirs stays.
  await toMarch(admin);
  await admin.getByLabel("Dates from").selectOption({ label: "Visit" });
  const dataTransfer = await technical.evaluateHandle(() => new DataTransfer());
  await ticket(technical, 19).dispatchEvent("dragstart", { dataTransfer });
  await admin.getByRole("button", { name: "Dates of ticket #2" }).first().click();
  const end = admin.getByLabel("End of Visit of ticket #2");
  await end.fill("2026-03-23");
  await end.press("Enter");
  await expect(ticket(admin, 23)).toBeVisible();
  await day(5).dispatchEvent("dragover", { dataTransfer });
  await day(5).dispatchEvent("drop", { dataTransfer });
  await expect(technical.getByRole("alert").filter({ hasText: "#2" })).toContainText("Someone else changed this");
  await expect(ticket(technical, 23)).toBeVisible(soon);
  await expect(ticket(technical, 5)).toHaveCount(0);
});

test("the Calendar follows others, and interrupts neither a drag nor a date being typed", async () => {
  test.setTimeout(150_000);
  const soon = { timeout: 30_000 };
  const toMarch = async (page: Page) => {
    await open(page, `/w/${acmeId}`);
    await page.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Support", level: 1 })).toBeVisible();
    await open(page, `${new URL(page.url()).pathname}?view=calendar&month=2026-03`);
    await expect(page.getByRole("heading", { name: "March 2026" })).toBeVisible();
  };
  const ticket = (page: Page, date: number) =>
    page
      .getByRole("listitem", { name: new RegExp(`March ${date}, 2026`) })
      .getByRole("listitem")
      .filter({ hasText: "Printer has no paper" });
  const news = (page: Page) =>
    page.getByRole("region", { name: "No date" }).getByRole("listitem").filter({ hasText: "Calendar news" });
  const setDue = async (date: string) => {
    await admin.getByRole("button", { name: "Dates of ticket #2" }).click();
    const field = admin.getByLabel("Due of ticket #2");
    await field.fill(date);
    await field.press("Enter");
    await saved(field);
    await field.press("Escape");
  };
  await toMarch(technical);
  await toMarch(admin);

  // A ticket that someone else creates appears, highlighted.
  await open(user, `/w/${acmeId}`);
  await user.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await user.getByRole("button", { name: "New ticket" }).click();
  await user.getByLabel("Title", { exact: true }).fill("Calendar news");
  await user.getByRole("button", { name: "Create ticket" }).click();
  await expect(news(technical)).toBeVisible(soon);
  await expect(news(technical)).toHaveAttribute("data-fresh", "true");

  // A date being typed stays as it is, with the keyboard, while another ticket moves.
  await news(technical)
    .getByRole("button", { name: /^Dates of/ })
    .click();
  const typing = technical.getByLabel(/^Due of ticket/);
  await typing.fill("2026-03-27");
  await setDue("2026-03-04");
  await expect(ticket(technical, 4)).toBeVisible(soon);
  await expect(ticket(technical, 4)).toHaveAttribute("data-fresh", "true");
  await expect(ticket(admin, 4)).not.toHaveAttribute("data-fresh");
  await expect(typing).toBeFocused();
  await expect(typing).toHaveValue("2026-03-27");
  await expect(news(technical)).toBeVisible();
  await typing.press("Escape");
  await expect(typing).toHaveValue("");

  // Deleted by someone else, it goes, and its date field with it.
  await expect(news(admin)).toBeVisible(soon);
  await news(admin).getByRole("link").click();
  admin.once("dialog", (dialog) => dialog.accept());
  await admin
    .getByRole("dialog")
    .getByRole("button", { name: /^Delete ticket/ })
    .click();
  await expect(technical.getByRole("listitem").filter({ hasText: "Calendar news" })).toHaveCount(0, soon);
  await expect(typing).toHaveCount(0);

  if (test.info().project.name === "phone") return;
  // While a ticket is carried the month holds still; let go, it shows what arrived.
  await toMarch(admin);
  const dataTransfer = await technical.evaluateHandle(() => new DataTransfer());
  const announced = technical.getByRole("status").filter({ hasText: "Updated with other people" });
  await expect(announced).toHaveCount(0);
  await ticket(technical, 4).dispatchEvent("dragstart", { dataTransfer });
  await setDue("2026-03-06");
  await expect(announced).toBeVisible(soon);
  await expect(ticket(technical, 4)).toBeVisible();
  await expect(ticket(technical, 6)).toHaveCount(0);
  await ticket(technical, 4).dispatchEvent("dragend", { dataTransfer });
  await expect(ticket(technical, 6)).toBeVisible();
});

test("a busy day shows three tickets, and the rest when asked", async () => {
  test.setTimeout(150_000);
  await open(admin, `/w/${acmeId}`);
  await admin.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await expect(admin.getByRole("heading", { name: "Support", level: 1 })).toBeVisible();
  await open(admin, `${new URL(admin.url()).pathname}?view=calendar&month=2026-03`);
  for (const title of ["Busy day one", "Busy day two", "Busy day three", "Busy day four with a much longer title"]) {
    await admin.getByRole("button", { name: "New ticket" }).click();
    await admin.getByLabel("Title", { exact: true }).fill(title);
    await admin.getByRole("button", { name: "Create ticket" }).click();
    const listed = admin.getByRole("region", { name: "No date" }).getByRole("listitem").filter({ hasText: title });
    // The new ticket may open in its panel.
    if (await admin.getByRole("dialog").isVisible()) {
      await admin.getByRole("dialog").getByRole("button", { name: "Close" }).click();
    }
    await listed.getByRole("button", { name: /^Dates of/ }).click();
    const field = admin.getByLabel(/^Due of ticket/);
    await field.fill("2026-03-17");
    await field.press("Enter");
    await saved(field);
    await field.press("Escape");
  }
  const day = admin.getByRole("listitem", { name: "Tuesday, March 17, 2026" });
  await expect(day.getByRole("listitem")).toHaveCount(3);
  await day.getByRole("button", { name: "1 more" }).click();
  await expect(day.getByRole("listitem")).toHaveCount(4);
  expect(await admin.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("the board as a Timeline, which a User only reads", async () => {
  test.setTimeout(150_000);
  await open(user, `/w/${acmeId}`);
  await user.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await expect(user.getByRole("heading", { name: "Support", level: 1 })).toBeVisible();
  const before = await opened(userEmail);
  await user.getByRole("button", { name: "Timeline" }).click();
  // The first Timeline column, in weeks, around today.
  await expect(user.getByLabel("Dates from").locator("option:checked")).toHaveText("Visit");
  await expect(user.getByRole("button", { name: "Weeks" })).toHaveAttribute("aria-pressed", "true");
  const period = user.getByRole("heading", { level: 2 }).first();
  const start = await period.textContent();
  // Today is marked even where no ticket has a bar.
  await expect(user.getByTestId("today").first()).toBeAttached();
  await user.getByRole("button", { name: "Next period" }).click();
  await expect(user).toHaveURL(/from=\d{4}-\d{2}-\d{2}/);
  await expect(period).not.toHaveText(start!);
  await user.getByRole("button", { name: "Today" }).click();
  await expect(period).toHaveText(start!);
  await user.getByRole("button", { name: "Months" }).click();
  await expect(user).toHaveURL(/scale=months/);
  await expect(user.getByTestId("today").first()).toBeAttached();
  expect(await opened(userEmail)).toEqual(before);

  const board = new URL(user.url()).pathname;
  await open(user, `${board}?view=timeline&from=2026-03-02`);
  await expect(period).toHaveText("Mar 2, 2026 – Apr 12, 2026");
  const rows = user.getByRole("region", { name: "Tickets by date, scroll sideways" });
  const row = rows.getByRole("listitem").filter({ hasText: "Printer has no paper" });
  const bar = row.getByRole("img");
  await expect(bar).toBeVisible();
  // As wide as its days: the dates are said, and the width agrees with them.
  const said = (await bar.getAttribute("aria-label"))!.match(/Mar (\d+), 2026 to Mar (\d+), 2026$/)!;
  const oneDay = (await rows.getByTestId("day").first().boundingBox())!.width;
  expect((await bar.boundingBox())!.width / oneDay).toBeCloseTo(Number(said[2]) - Number(said[1]) + 1, 0);
  // Under its group; only their own; those without a date apart; nothing to change.
  await expect(rows.getByRole("button", { expanded: true }).first()).toBeVisible();
  await expect(user.getByRole("main")).not.toContainText("Server room is hot");
  await expect(user.getByRole("region", { name: "No date" })).toContainText("Mouse does not move");
  await expect(user.getByRole("main").locator('input[type="date"]')).toHaveCount(0);
  await expect(user.getByRole("main").getByRole("button", { name: /^Dates of/ })).toHaveCount(0);

  // The page never gets wider than the screen, and the names stay in sight while the days scroll.
  expect(await user.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const link = row.getByRole("link");
  const left = (await link.boundingBox())!.x;
  await rows.evaluate((element) => (element.scrollLeft = 300));
  expect((await link.boundingBox())!.x).toBeCloseTo(left, 0);

  // Another period has no row for it, and says so.
  await open(user, `${board}?view=timeline&from=2026-06-01`);
  await expect(rows.getByRole("listitem").filter({ hasText: "Printer has no paper" })).toHaveCount(0);
  await expect(user.getByText(/Not shown: \d+ before this period, \d+ after it\./)).toBeVisible();

  await open(user, `${board}?view=timeline&scale=months&from=2026-01-01&column=`);
  await user.getByLabel("Dates from").selectOption({ label: "Due" });
  await expect(period).toHaveText("Jan 1, 2026 – Dec 31, 2026");
  await expect(row.getByRole("img")).toHaveAccessibleName(/: (\w+ \d+, 2026) to \1$/);
  await user.reload();
  await expect(user.getByLabel("Dates from").locator("option:checked")).toHaveText("Due");
  await expect(user.getByRole("button", { name: "Months" })).toHaveAttribute("aria-pressed", "true");

  // A group closes; the panel opens over the Timeline and returns to it.
  const group = await rows.locator("section").filter({ hasText: "Printer has no paper" }).getAttribute("aria-label");
  await row.getByRole("link").click();
  await expect(user.getByRole("dialog")).toBeVisible();
  await user.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(user.getByRole("dialog")).toHaveCount(0);
  await expect(period).toHaveText("Jan 1, 2026 – Dec 31, 2026");
  await rows.getByRole("region", { name: group!, exact: true }).getByRole("button").click();
  await expect(row).toHaveCount(0);
});

test("a Technical changes dates on the Timeline, and the User sees the new bar", async () => {
  test.setTimeout(150_000);
  const soon = { timeout: 30_000 };
  const phone = test.info().project.name === "phone";
  const toMarch = async (page: Page, extra = "") => {
    await open(page, `/w/${acmeId}`);
    await page.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Support", level: 1 })).toBeVisible();
    await open(page, `${new URL(page.url()).pathname}?view=timeline&from=2026-03-02${extra}`);
    // In months the period starts on the 1st.
    await expect(page.getByRole("heading", { name: /Mar [12], 2026/ })).toBeVisible();
  };
  const rows = (page: Page) => page.getByRole("region", { name: "Tickets by date, scroll sideways" });
  const barOf = (page: Page, title: string) =>
    rows(page).getByRole("listitem").filter({ hasText: title }).getByRole("img");
  const bar = (page: Page) => barOf(page, "Printer has no paper");
  const dates = (from: number, to: number) => new RegExp(`Mar ${from}, 2026 to Mar ${to}, 2026$`);
  // The day of March in the heading: the period starts on the 2nd.
  const day = (date: number) =>
    rows(technical)
      .getByTestId("day")
      .nth(date - 2);
  await toMarch(technical);
  await toMarch(user);

  // By the date fields, which also work by keyboard and on a phone.
  const button = technical.getByRole("button", { name: "Dates of ticket #2" });
  await button.press("Enter");
  const fields = technical.getByRole("region", { name: "Dates of ticket #2" });
  await fields.getByLabel("Start of Visit of ticket #2").fill("2026-03-10");
  await fields.getByLabel("End of Visit of ticket #2").fill("2026-03-12");
  await fields.getByLabel("End of Visit of ticket #2").press("Enter");
  await expect(bar(technical)).toHaveAccessibleName(dates(10, 12));
  await expect(bar(user)).toHaveAccessibleName(dates(10, 12), soon);
  await fields.getByRole("button", { name: "Close" }).click();
  await expect(button).toBeFocused();

  await expect(bar(technical)).toHaveAttribute("draggable", phone ? "false" : "true");
  if (phone) return;

  // Moved by its middle day, it keeps its length.
  await bar(technical).dragTo(day(18));
  await expect(bar(technical)).toHaveAccessibleName(dates(17, 19));
  await expect(bar(user)).toHaveAccessibleName(dates(17, 19), soon);
  // An end changes its date alone, and stops at the other.
  await bar(technical).getByTestId("end-handle").dragTo(day(21));
  await expect(bar(technical)).toHaveAccessibleName(dates(17, 21));
  await bar(technical).getByTestId("start-handle").dragTo(day(15));
  await expect(bar(technical)).toHaveAccessibleName(dates(15, 21));
  await bar(technical).getByTestId("start-handle").dragTo(day(22));
  await expect(bar(technical)).toHaveAccessibleName(dates(21, 21));

  // A second change before the first is saved is one's own, not someone else's.
  await technical.route("**/b/**", async (route) => {
    if (route.request().method() === "POST") await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.continue();
  });
  await bar(technical).getByTestId("end-handle").dragTo(day(22));
  await bar(technical).getByTestId("start-handle").dragTo(day(20));
  await expect(bar(user)).toHaveAccessibleName(dates(20, 22), soon);
  await expect(bar(technical)).toHaveAccessibleName(dates(20, 22));
  await expect(technical.getByRole("alert").filter({ hasText: "#2" })).toHaveCount(0);
  await technical.unroute("**/b/**");
  await bar(technical).getByTestId("start-handle").dragTo(day(22));
  await bar(technical).getByTestId("end-handle").dragTo(day(21));
  await expect(bar(technical)).toHaveAccessibleName(dates(22, 22));
  await bar(technical).dragTo(day(21));
  await expect(bar(user)).toHaveAccessibleName(dates(21, 21), soon);

  // From No date, it starts and ends on the day it is dropped on.
  const undated = technical.getByRole("region", { name: "No date" }).getByRole("listitem");
  await undated.filter({ hasText: "Mouse does not move" }).dragTo(day(12));
  await expect(barOf(technical, "Mouse does not move")).toHaveAccessibleName(dates(12, 12));

  // A change that does not get through: the bar goes back, and says why.
  await technical.route("**/b/**", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await bar(technical).dragTo(day(10));
  await expect(technical.getByRole("alert").filter({ hasText: "#2" })).toContainText("Something went wrong");
  await expect(bar(technical)).toHaveAccessibleName(dates(21, 21));
  await technical.unroute("**/b/**");

  // Someone else changes the date while it is being carried: theirs stays.
  await toMarch(admin);
  const dataTransfer = await technical.evaluateHandle(() => new DataTransfer());
  const middle = async (target: Locator) => {
    const box = (await target.boundingBox())!;
    return { dataTransfer, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 };
  };
  await bar(technical).dispatchEvent("dragstart", await middle(bar(technical)));
  await admin.getByRole("button", { name: "Dates of ticket #2" }).click();
  const end = admin.getByLabel("End of Visit of ticket #2");
  await end.fill("2026-03-23");
  await end.press("Enter");
  await expect(bar(admin)).toHaveAccessibleName(dates(21, 23));
  await day(5).dispatchEvent("dragover", await middle(day(5)));
  await day(5).dispatchEvent("drop", await middle(day(5)));
  await expect(technical.getByRole("alert").filter({ hasText: "#2" })).toContainText("Someone else changed this");
  await expect(bar(technical)).toHaveAccessibleName(dates(21, 23), soon);

  // In months a day is too narrow to drop on.
  await toMarch(technical, "&scale=months");
  await expect(bar(technical)).toHaveAttribute("draggable", "false");
});

test("the Timeline follows others, and interrupts neither a drag nor a date being typed", async () => {
  test.setTimeout(150_000);
  const soon = { timeout: 30_000 };
  const toMarch = async (page: Page) => {
    await open(page, `/w/${acmeId}`);
    await page.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Support", level: 1 })).toBeVisible();
    await open(page, `${new URL(page.url()).pathname}?view=timeline&from=2026-03-02`);
    await expect(page.getByRole("heading", { name: /Mar 2, 2026/ })).toBeVisible();
  };
  const row = (page: Page) =>
    page
      .getByRole("region", { name: "Tickets by date, scroll sideways" })
      .getByRole("listitem")
      .filter({ hasText: "Printer has no paper" });
  const bar = (page: Page) => row(page).getByRole("img");
  const dates = (from: number, to: number) => new RegExp(`Mar ${from}, 2026 to Mar ${to}, 2026$`);
  const news = (page: Page) =>
    page.getByRole("region", { name: "No date" }).getByRole("listitem").filter({ hasText: "Timeline news" });
  const setDates = async (from: number, to: number) => {
    await admin.getByRole("button", { name: "Dates of ticket #2" }).click();
    const fields = admin.getByRole("region", { name: "Dates of ticket #2" });
    await fields.getByLabel("Start of Visit of ticket #2").fill(`2026-03-${String(from).padStart(2, "0")}`);
    const end = fields.getByLabel("End of Visit of ticket #2");
    await end.fill(`2026-03-${String(to).padStart(2, "0")}`);
    await end.press("Enter");
    await expect(bar(admin)).toHaveAccessibleName(dates(from, to));
    await fields.getByRole("button", { name: "Close" }).click();
  };
  await toMarch(technical);
  await toMarch(admin);

  // A ticket that someone else creates appears, highlighted.
  await open(user, `/w/${acmeId}`);
  await user.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await user.getByRole("button", { name: "New ticket" }).click();
  await user.getByLabel("Title", { exact: true }).fill("Timeline news");
  await user.getByRole("button", { name: "Create ticket" }).click();
  await expect(news(technical)).toBeVisible(soon);
  await expect(news(technical)).toHaveAttribute("data-fresh", "true");

  // Dates being typed stay as they are, with the keyboard, while another ticket moves.
  await news(technical)
    .getByRole("button", { name: /^Dates of/ })
    .click();
  const start = technical.getByLabel(/^Start of Visit of ticket/);
  const end = technical.getByLabel(/^End of Visit of ticket/);
  await start.fill("2026-03-26");
  await end.fill("2026-03-27");
  await setDates(9, 11);
  await expect(bar(technical)).toHaveAccessibleName(dates(9, 11), soon);
  await expect(row(technical)).toHaveAttribute("data-fresh", "true");
  await expect(row(admin)).not.toHaveAttribute("data-fresh");
  await expect(end).toBeFocused();
  await expect(start).toHaveValue("2026-03-26");
  await expect(end).toHaveValue("2026-03-27");
  await expect(news(technical)).toBeVisible();

  // Deleted by someone else, it goes, and its date fields with it.
  await expect(news(admin)).toBeVisible(soon);
  await news(admin).getByRole("link").click();
  admin.once("dialog", (dialog) => dialog.accept());
  await admin
    .getByRole("dialog")
    .getByRole("button", { name: /^Delete ticket/ })
    .click();
  await expect(technical.getByRole("listitem").filter({ hasText: "Timeline news" })).toHaveCount(0, soon);
  await expect(start).toHaveCount(0);

  if (test.info().project.name === "phone") return;
  // While a bar is carried the Timeline holds still; let go, it shows what arrived.
  await toMarch(admin);
  const dataTransfer = await technical.evaluateHandle(() => new DataTransfer());
  const announced = technical.getByRole("status").filter({ hasText: "Updated with other people" });
  await expect(announced).toHaveCount(0);
  await bar(technical).dispatchEvent("dragstart", { dataTransfer });
  await setDates(16, 18);
  await expect(announced).toBeVisible(soon);
  await expect(bar(technical)).toHaveAccessibleName(dates(9, 11));
  await bar(technical).dispatchEvent("dragend", { dataTransfer });
  await expect(bar(technical)).toHaveAccessibleName(dates(16, 18));
});

test("an Administrator turns a company's SLA on and sets it", async () => {
  await open(admin, "/admin/companies");
  await admin.getByRole("link", { name: "SLA of Acme" }).click();
  await expect(admin.getByRole("heading", { name: "SLA of Acme", level: 1 })).toBeVisible();
  // Off, with the default hours and targets.
  const on = admin.getByLabel("SLA is on: new tickets are counted");
  await expect(on).not.toBeChecked();
  await expect(admin.getByLabel("Opens")).toHaveValue("09:00");
  await expect(admin.getByLabel("Critical: First response", { exact: true })).toHaveValue("1");
  await expect(admin.getByLabel("Saturday")).not.toBeChecked();

  await on.check();
  await admin.getByLabel("Clock of Critical").selectOption({ label: "24/7" });
  await admin.getByLabel("Low: Resolution", { exact: true }).fill("10");
  await admin.getByRole("button", { name: "Save" }).click();
  await expect(admin.getByText("Saved.")).toBeVisible();

  const holidays = admin.getByRole("region", { name: "Holidays" });
  await holidays.getByLabel("Date", { exact: true }).fill("2026-12-25");
  await holidays.getByLabel("Holiday", { exact: true }).fill("Christmas");
  await holidays.getByRole("button", { name: "Add holiday" }).click();
  await expect(holidays.getByRole("listitem")).toContainText("Dec 25, 2026 · Christmas");

  await admin.reload();
  await expect(on).toBeChecked();
  await expect(admin.getByLabel("Low: Resolution", { exact: true })).toHaveValue("10");
  await expect(admin.getByLabel("Clock of Critical")).toHaveValue("always");
  await expect(holidays.getByRole("listitem")).toHaveCount(1);
  expect(await admin.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // Hours that close before they open are refused, and nothing changes.
  await admin.getByLabel("Closes").fill("08:00");
  await admin.getByRole("button", { name: "Save" }).click();
  await expect(admin.getByRole("alert").filter({ hasText: "open before it closes" })).toBeVisible();
  await holidays.getByRole("button", { name: "Remove Christmas" }).click();
  await expect(holidays).toContainText("No holidays.");

  // Nobody else reaches it.
  const address = new URL(admin.url()).pathname;
  const refused = await technical.goto(address);
  expect(refused!.status()).toBe(403);
});

test("a Technical sees a new ticket's clocks, answers and resolves it, and the User sees none", async () => {
  await open(user, `/w/${acmeId}`);
  await user.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await user.getByRole("button", { name: "New ticket" }).click();
  await user.getByLabel("Title", { exact: true }).fill("SLA news");
  await user.getByRole("button", { name: "Create ticket" }).click();
  await expect(user.getByRole("link", { name: "SLA news" })).toBeVisible();

  await open(technical, `/w/${acmeId}`);
  await technical.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await technical.getByRole("link", { name: "SLA news" }).click();
  const panel = technical.getByRole("dialog");
  const clock = (name: string) => panel.locator("dl > div").filter({ hasText: name }).locator("dd");
  await expect(clock("First response")).toContainText(/^On track · due /);
  await expect(clock("Resolution")).toContainText(/^On track · due /);

  await panel.getByLabel("New comment").fill("Looking at it.");
  await panel.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(clock("First response")).toContainText(/^Met · stopped /);
  const status = panel.getByRole("combobox", { name: "Status" });
  await status.selectOption({ label: "Waiting on User" });
  await expect(clock("Resolution")).toHaveText("Paused");
  await status.selectOption({ label: "Resolved" });
  await expect(clock("Resolution")).toContainText(/^Met · stopped /);

  await user.getByRole("link", { name: "SLA news" }).click();
  const theirs = user.getByRole("dialog");
  await expect(theirs).toContainText("Looking at it.");
  await expect(theirs).not.toContainText("First response");
  await expect(theirs).not.toContainText("Resolution");
  await theirs.getByRole("button", { name: "Close" }).click();
});

test("the board marks each ticket's SLA, filters by it and follows the time", async ({ browser }) => {
  await open(technical, `/w/${acmeId}`);
  await technical.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await technical.getByRole("button", { name: "New ticket" }).click();
  await technical.getByLabel("Title", { exact: true }).fill("SLA watch");
  await technical.getByRole("button", { name: "Create ticket" }).click();
  const link = technical.getByRole("link", { name: "SLA watch" });
  await expect(link).toBeVisible();
  const board = new URL(technical.url()).pathname;
  const row = technical.getByRole("row").filter({ has: link });
  // Critical is counted around the clock here, so that the journey does not depend on the hour.
  await row.getByRole("combobox", { name: /^Priority/ }).selectOption({ label: "Critical" });
  await expect(row).toContainText("On track");

  // A browser of its own, whose clock can be moved forward.
  const later = await browser.newContext({ storageState: await technical.context().storageState() });
  const page = await later.newPage();
  await page.clock.install();
  await open(page, board);
  const watched = page.getByRole("row").filter({ has: page.getByRole("link", { name: "SLA watch" }) });
  await expect(watched).toContainText("On track");
  await page.clock.fastForward("07:00:00");
  // The first response is an hour late by now, and the worst state is the one shown.
  await expect(watched).toContainText("Breached");

  await page.getByRole("button", { name: "Kanban" }).click();
  const card = page.getByRole("listitem").filter({ has: page.getByRole("link", { name: "SLA watch" }) });
  await expect(card).toContainText("SLA: Breached");

  await page.getByRole("button", { name: "SLA", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: "Breached" }).click();
  await page.keyboard.press("Escape");
  await expect(card).toBeVisible();
  // Resolved in time, and no longer breached.
  await expect(page.getByRole("link", { name: "SLA news" })).toBeHidden();
  await later.close();

  await open(user, board);
  await expect(user.getByRole("link", { name: "SLA news" })).toBeVisible();
  await expect(user.getByRole("columnheader", { name: "SLA" })).toHaveCount(0);
  await expect(user.getByRole("button", { name: "SLA", exact: true })).toHaveCount(0);
});

test("each person is told of what concerns them, and opening it reads it", async () => {
  const bell = (page: Page, name: RegExp | string = /^Notifications,/) => page.getByRole("button", { name });
  // Whatever the journeys so far left unread is set aside.
  for (const page of [user, technical, admin]) {
    await open(page, "/notifications");
    const all = page.getByRole("main").getByRole("button", { name: "Mark all as read" });
    if (await all.isVisible()) await all.click();
    await expect(all).toBeHidden();
    await expect(bell(page)).toHaveAccessibleName("Notifications, none unread");
  }

  // Left open, to see the number arrive by itself.
  await open(technical, `/w/${acmeId}`);

  await open(user, `/w/${acmeId}`);
  await user.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await user.getByRole("button", { name: "New ticket" }).click();
  await user.getByLabel("Title", { exact: true }).fill("Tell me");
  await user.getByRole("button", { name: "Create ticket" }).click();
  await expect(user.getByRole("link", { name: "Tell me" })).toBeVisible();
  // Nobody is told of what they did.
  await user.reload();
  await expect(bell(user)).toHaveAccessibleName("Notifications, none unread");

  await technical.bringToFront();
  await expect(bell(technical)).toHaveAccessibleName("Notifications, 1 unread", { timeout: 20_000 });
  await bell(technical).click();
  await expect(technical.getByRole("link", { name: /Uma User opened a ticket.*Tell me/ })).toBeVisible();
  // However long the list, what is below it is in sight.
  await expect(technical.getByRole("link", { name: "See all" })).toBeInViewport();
  await technical.keyboard.press("Escape");

  await open(admin, `/w/${acmeId}`);
  await admin.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  const row = admin.getByRole("row").filter({ has: admin.getByRole("link", { name: "Tell me" }) });
  const assignee = row.getByRole("combobox", { name: /^Assignee/ });
  await assignee.selectOption({ label: "Tess Technical" });
  await saved(assignee);

  await expect(bell(technical)).toHaveAccessibleName("Notifications, 2 unread", { timeout: 20_000 });
  await bell(technical).click();
  await technical.getByRole("link", { name: /Ada Admin assigned you.*Tell me/ }).click();

  const panel = technical.getByRole("dialog");
  const comment = panel.getByLabel("New comment");
  await comment.pressSequentially("@um");
  await technical.keyboard.press("Enter");
  await comment.pressSequentially("please restart it.");
  await panel.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(panel).toContainText("please restart it.");
  await panel.getByRole("button", { name: "Close" }).click();
  // Opening the ticket read both.
  await expect(bell(technical)).toHaveAccessibleName("Notifications, none unread");

  await user.reload();
  await expect(bell(user)).toHaveAccessibleName("Notifications, 1 unread");
  await bell(user).click();
  await user.getByRole("link", { name: /Unread.*Tess Technical mentioned you.*Tell me/ }).click();
  await expect(user.getByRole("dialog")).toContainText("please restart it.");
  await user.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(bell(user)).toHaveAccessibleName("Notifications, none unread");

  // The page holds them all, read ones too.
  await bell(user).click();
  await user.getByRole("link", { name: "See all" }).click();
  await expect(user.getByRole("main").getByRole("link", { name: /mentioned you.*Tell me/ })).toBeVisible();
  expect(await user.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("what stays unread is emailed, with a link to the ticket", async () => {
  await open(user, `/w/${acmeId}`);
  await user.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await user.getByRole("button", { name: "New ticket" }).click();
  await user.getByLabel("Title", { exact: true }).fill("Mail me");
  await user.getByRole("button", { name: "Create ticket" }).click();
  await expect(user.getByRole("link", { name: "Mail me" })).toBeVisible();

  await sendDue("Mail me");

  await open(technical, await emailedLink(technicalEmail, "Mail me"));
  await expect(technical.getByRole("dialog")).toContainText("Mail me");
  await technical.getByRole("dialog").getByRole("button", { name: "Close" }).click();
});

test("the staff is warned of a missed target, in the bell and by email", async () => {
  await open(user, `/w/${acmeId}`);
  await user.getByRole("main").getByRole("link", { name: "Support", exact: true }).click();
  await user.getByRole("button", { name: "New ticket" }).click();
  await user.getByLabel("Title", { exact: true }).fill("Late one");
  await user.getByRole("button", { name: "Create ticket" }).click();
  await expect(user.getByRole("link", { name: "Late one" })).toBeVisible();

  await missTargets("Late one");

  await open(technical, await emailedLink(technicalEmail, "Late one"));
  await technical.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await open(technical, "/notifications");
  await expect(technical.getByRole("main").getByRole("link", { name: /SLA missed.*Late one/ }).first()).toBeVisible();
  // The User hears nothing of it.
  await open(user, "/notifications");
  await expect(user.getByRole("main")).not.toContainText(/SLA (missed|at risk)/);
});

test("a person turns notification emails off and on", async () => {
  await open(user, "/account");
  const emails = user.getByRole("checkbox", { name: "Email me notifications" });
  await expect(emails).toBeChecked();
  for (const on of [false, true]) {
    await emails.setChecked(on);
    await saved(emails);
    await user.reload();
    await expect(emails).toBeChecked({ checked: on });
  }
});

test("the User signs out, recovers the password by email and signs in again", async () => {
  await open(user, "/");
  await (await navigation(user)).getByRole("button", { name: "Sign out" }).click();
  await user.waitForURL("**/sign-in");
  await user.waitForLoadState("networkidle");

  await user.getByRole("link", { name: "Forgot your password?" }).click();
  // Both screens have an Email field: wait for the new one.
  await expect(user.getByRole("heading", { name: "Forgot your password?" })).toBeVisible();
  await user.getByLabel("Email").fill(userEmail);
  await user.getByRole("button", { name: "Send link" }).click();
  await expect(user.getByRole("status")).toContainText("If an account exists");

  await open(user, await emailedLink(userEmail, "Reset your ITask password"));
  await user.getByLabel("New password").fill(newPassword);
  await user.getByRole("button", { name: "Save password" }).click();
  await expect(user.getByRole("status")).toContainText("Your password was changed");

  await open(user, "/sign-in");
  await signIn(user, newPassword);
  await expect(user.getByRole("heading", { name: "Welcome, Uma User" })).toBeVisible();
});

test("the User opening the people page directly gets a 403", async () => {
  const refused = await open(user, "/admin/people");
  expect(refused?.status()).toBe(403);
  await expect(user.getByRole("heading", { name: "You do not have access to this page" })).toBeVisible();
});

test("a User finds how to open a ticket in Help, and gets no article for Administrators", async () => {
  await open(user, "/");
  await (await navigation(user)).getByRole("link", { name: "Help" }).click();
  await expect(user.getByRole("heading", { name: "Help", level: 1 })).toBeVisible();
  await expect(user.getByRole("heading", { name: "Administration", level: 2 })).toHaveCount(0);

  await user.getByRole("searchbox", { name: "Search the help" }).fill("new ticket priority");
  await user.getByRole("main").getByRole("link", { name: /^Opening a ticket/ }).click();
  await expect(user.getByRole("heading", { name: "Opening a ticket", level: 1 })).toBeVisible();
  await expect(user.getByRole("heading", { name: "How to open one", level: 2 })).toBeVisible();
  expect(await user.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  // Back returns to what was searched.
  await user.goBack();
  await expect(user.getByRole("searchbox")).toHaveValue("new ticket priority");

  expect((await open(user, "/help/companies"))?.status()).toBe(404);
  expect((await open(admin, "/help/companies"))?.status()).toBe(200);
});

test("a User asks the help assistant, and follows a source to the guide", async () => {
  // Stands in for the model. The route itself is covered by the integration tests.
  const asked: { question: string; history: unknown[] }[] = [];
  await user.route("**/api/help/chat", async (route) => {
    asked.push(route.request().postDataJSON());
    await route.fulfill({
      json: {
        id: "0b9f6a52-3c1e-4a8e-9d57-7f2f3c9a1e10",
        answer: "Comment on the **Resolved** ticket.",
        answered: true,
        sources: [{ slug: "following-your-request", title: "Following your request" }],
      },
    });
  });
  const marks: unknown[] = [];
  await user.route("**/api/help/chat/mark", async (route) => {
    marks.push(route.request().postDataJSON());
    await route.fulfill({ status: 204 });
  });
  await open(user, "/");

  const button = user.getByRole("button", { name: "Ask the help assistant" });
  await button.click();
  const chat = user.getByRole("dialog", { name: "Help assistant" });
  const field = chat.getByRole("textbox", { name: "Your question" });
  await field.fill("My problem continues");
  await field.press("Enter");
  await expect(chat.getByRole("log")).toContainText("Comment on the Resolved ticket.");
  const useful = chat.getByRole("button", { name: "Useful", exact: true });
  await useful.click();
  await expect(useful).toHaveAttribute("aria-pressed", "true");
  expect(marks).toEqual([{ id: "0b9f6a52-3c1e-4a8e-9d57-7f2f3c9a1e10", useful: true }]);
  await field.fill("And if it is closed?");
  await field.press("Enter");
  await expect.poll(() => asked.length).toBe(2);
  expect(asked[1].history).toHaveLength(2);
  expect(await user.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await chat.getByRole("link", { name: "Following your request" }).first().click();
  await expect(user.getByRole("heading", { name: "Following your request", level: 1 })).toBeVisible();

  // On a phone the chat was put away by the link; the conversation is still there.
  if (!(await chat.isVisible())) await button.click();
  await expect(chat.getByRole("log")).toContainText("My problem continues");

  // Closing ends it.
  await field.press("Escape");
  await expect(chat).toBeHidden();
  await button.click();
  await expect(chat.getByRole("log")).not.toContainText("My problem continues");
  await field.press("Escape");
  await user.unroute("**/api/help/chat");
  await user.unroute("**/api/help/chat/mark");

  // What was asked reaches the Administrators, and nobody else.
  await keptQuestion("Where is the export button?");
  await open(admin, "/");
  await (await navigation(admin)).getByRole("link", { name: "Assistant questions" }).click();
  await expect(admin.getByRole("heading", { name: "Assistant questions", level: 1 })).toBeVisible();
  await admin.getByRole("link", { name: "Not useful" }).click();
  await expect(admin.getByRole("main")).toContainText("Where is the export button?");
  expect((await open(user, "/admin/assistant"))?.status()).toBe(403);
});

test("a deactivated User's open page stops working on the next action", async () => {
  await open(user, "/");

  await open(admin, "/admin/people");
  const row = admin.getByRole("listitem").filter({ hasText: userEmail });
  admin.once("dialog", (dialog) => dialog.accept());
  await row.getByRole("button", { name: "Deactivate" }).click();
  await expect(row.getByRole("button", { name: "Reactivate" })).toBeVisible();

  await (await navigation(user)).getByRole("link", { name: "Account" }).click();
  await user.waitForURL("**/sign-in**");
  await user.waitForLoadState("networkidle");
  await signIn(user, newPassword);
  await expect(user.getByRole("main").getByRole("alert")).toHaveText("Invalid email or password.");
});
