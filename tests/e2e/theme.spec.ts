import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// No account is needed: the sign-in page has the switch too.
test("the theme follows the system until it is chosen, and the choice is kept", async ({ page }) => {
  const html = page.locator("html");
  const toggle = page.getByRole("button", { name: "Dark mode" });

  await page.emulateMedia({ colorScheme: "dark" });
  await open(page, "/sign-in");
  await expect(html).toHaveClass(/\bdark\b/);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(html).not.toHaveClass(/\bdark\b/);

  await toggle.click();
  await expect(html).toHaveClass(/\bdark\b/);
  await open(page, "/sign-in");
  await expect(html).toHaveClass(/\bdark\b/);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");

  await toggle.click();
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page, "/sign-in");
  await expect(html).not.toHaveClass(/\bdark\b/);
});
