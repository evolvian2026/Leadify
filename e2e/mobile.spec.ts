import { expect, signIn, test } from "./fixtures";

const pages = ["", "workspace/", "leads/", "applications/", "tasks/", "reports/", "settings/"];

test("pages fit a phone screen without sideways scrolling", async ({ page }) => {
  await signIn(page, "ADMIN");
  for (const path of pages) {
    await page.goto(path);
    await expect(page.locator("main h1")).toBeVisible();
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `sideways overflow on /${path}`).toBeLessThanOrEqual(0);
  }
});

test("the menu opens and navigates", async ({ page }) => {
  await signIn(page, "REP");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("dialog", { name: "Navigation" }).getByRole("link", { name: "Tasks" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Navigation" })).toHaveCount(0);
});
