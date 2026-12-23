import { expect, type Page } from "@playwright/test";
import { BASE_URL, MAILPIT_URL } from "./settings";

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
    })
    .not.toBe("");
  const { Text } = await json(`${MAILPIT_URL}/api/v1/message/${id}`);
  const link = (Text as string).split(/\s+/).find((word) => word.startsWith(BASE_URL));
  if (!link) throw new Error(`No link in "${subject}"`);
  return link;
}
