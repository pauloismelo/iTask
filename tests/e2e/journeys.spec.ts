// The journeys in docs/stage-1/test-plan.md. They build on each other, so they run in order.
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { emailedLink, navigation, open } from "./helpers";
import { SEED_LINK_FILE } from "./settings";

test.describe.configure({ mode: "serial" });

const userEmail = `user-${Date.now()}@e2e.example.com`;
const password = "correct horse battery";
const newPassword = "another long password";

let admin: Page;
let user: Page;
let otherCompany = "";
let acmeId = "";

test.beforeAll(async ({ browser }) => {
  // Two people, each with their own cookies.
  admin = await (await browser.newContext()).newPage();
  user = await (await browser.newContext()).newPage();
});

test.afterAll(async () => {
  await admin.context().close();
  await user.context().close();
});

async function acceptInvitation(page: Page, link: string, name: string) {
  await open(page, link);
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: `Welcome, ${name}` })).toBeVisible();
}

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
