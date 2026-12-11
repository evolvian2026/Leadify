import { expect, signIn, test } from "./fixtures";

test("signed-out visitors are sent to sign in, then back where they were going", async ({ page }) => {
  await page.goto("tasks/");
  await expect(page).toHaveURL(/\/login\/\?next=/);
  await page.locator('section[aria-labelledby="role-REP"]').getByRole("button").first().click();
  await expect(page).toHaveURL(/\/tasks\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();
});

test("each role gets its own navigation and home screen", async ({ page }) => {
  const nav = page.getByRole("navigation", { name: "Main" });
  await signIn(page, "ADMIN");
  await expect(nav.getByRole("link", { name: "Settings" })).toBeVisible();
  await expect(page.getByText("Showing: All teams")).toBeVisible();

  await signIn(page, "MANAGER");
  await expect(nav.getByRole("link", { name: "Reports" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Settings" })).toHaveCount(0);

  await signIn(page, "REP");
  await expect(page.getByText("Showing: Your leads")).toBeVisible();
  await page.goto("settings/");
  await expect(page.getByText("Only admins can change settings.")).toBeVisible();
});

test("a counsellor can't open another counsellor's lead", async ({ page }) => {
  await page.goto("login/");
  const rep = (await page.locator('section[aria-labelledby="role-REP"] button').first().innerText()).split("\n")[0];
  await signIn(page, "ADMIN", "leads/");
  const row = page.locator("tbody tr").filter({ hasNotText: rep }).first();
  const href = await row.locator("a").first().getAttribute("href");
  expect(href).toContain("leads/view/?id=");

  await signIn(page, "REP");
  await page.goto(href!.replace(/^.*?leads\//, "leads/"));
  await expect(page.getByText("You don’t have access to this")).toBeVisible();
});

test("unknown addresses get a helpful page", async ({ page, errors }) => {
  const response = await page.goto("no-such-page/");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Go to Leadify" }).click();
  await expect(page).toHaveURL(/\/(login\/)?(\?.*)?$/);
  // The browser logs the 404 response itself; that one is expected.
  const expected = errors.filter((e) => /status of 404/.test(e));
  expect(expected).toHaveLength(1);
  errors.splice(errors.indexOf(expected[0]), 1);
});
