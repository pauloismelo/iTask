import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// A visitor, with no account.
test("a visitor sees the landing page at the home address, and can go to sign-in", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await open(page, "/");

  await expect(page.getByRole("heading", { level: 1 })).toContainText("Every ticket in its place");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: "Request a demo" }).first()).toHaveAttribute("href", /^mailto:/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  expect(errors).toEqual([]);

  await page.getByRole("link", { name: "Log in" }).first().click();
  await expect(page).toHaveURL(/\/sign-in$/);
});
