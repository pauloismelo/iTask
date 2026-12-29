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

  // The tour's files are served to a visitor, not sent to sign-in.
  await expect(page.locator("video")).toHaveAttribute("src", "/landing/tour.mp4");
  for (const file of ["/landing/tour.mp4", "/landing/tour-poster.jpg"]) {
    const response = await page.request.get(file, { maxRedirects: 0 });
    expect(response.status()).toBe(200);
  }
  expect(errors).toEqual([]);

  await page.getByRole("link", { name: "Log in" }).first().click();
  await expect(page).toHaveURL(/\/sign-in$/);
});
