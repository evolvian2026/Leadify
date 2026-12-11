import { expect, saved, signIn, test, toast } from "./fixtures";

test("create a lead, find it, edit it and keep the edit after a reload", async ({ page }) => {
  await signIn(page, "REP", "leads/");
  await page.getByRole("button", { name: "New lead" }).first().click();
  const form = page.getByRole("dialog");
  await form.getByRole("button", { name: "Create lead" }).click();
  await expect(form.getByText("An email or a phone number is required.")).toBeVisible();
  await form.getByLabel("First name").fill("Ishaan");
  await form.getByLabel("Last name").fill("Testwala");
  await form.getByLabel("Email").fill("ishaan.testwala@example.com");
  await form.getByRole("button", { name: "Create lead" }).click();
  expect(await toast(page)).toContain("Ishaan Testwala added");
  await expect(page).toHaveURL(/leads\/view\/\?id=/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Ishaan Testwala");

  await page.goto("leads/");
  await page.getByLabel("Filter leads by name, email or phone").fill("testwala");
  const row = page.locator("tbody tr").filter({ hasText: "Ishaan Testwala" });
  await expect(row).toHaveCount(1);
  await row.getByRole("button", { name: /Edit/ }).click();
  await page.getByRole("dialog").getByLabel("City").fill("Pune");
  await page.getByRole("dialog").getByRole("button", { name: /Save/ }).click();
  expect(await toast(page)).toMatch(/saved|updated/i);
  await saved(page);

  await page.reload();
  await page.getByLabel("Filter leads by name, email or phone").fill("testwala");
  await page.locator("tbody tr a", { hasText: "Ishaan Testwala" }).click();
  await expect(page.getByText("Pune")).toBeVisible();
});

test("filters narrow the grid and can be cleared", async ({ page }) => {
  await signIn(page, "ADMIN", "leads/");
  const count = page.locator("main h1 + p");
  await expect(count).toContainText("students match");
  const all = await count.innerText();
  await page.getByLabel("Filter leads by name, email or phone").fill("zzzz-nobody");
  await expect(page.getByText("No leads match these filters")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(count).toHaveText(all);
});

test("leads export to CSV", async ({ page }) => {
  await signIn(page, "MANAGER", "leads/");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export" }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.csv$/);
});
