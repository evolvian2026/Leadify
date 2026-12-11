import { expect, signIn, test, toast } from "./fixtures";

test("log a call, then add and complete a task from a lead's page", async ({ page }) => {
  await signIn(page, "REP", "leads/");
  await page.locator("tbody tr a").first().click();
  await expect(page).toHaveURL(/leads\/view\//);

  const actions = page.getByRole("toolbar");
  await actions.getByRole("button", { name: "Log call" }).click();
  await page.getByLabel(/^Outcome/).selectOption("Connected");
  await page.getByLabel(/^Notes/).fill("Discussed the MBA fee and scholarships");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  expect(await toast(page)).toMatch(/call/i);
  await expect(page.getByText("Discussed the MBA fee and scholarships")).toBeVisible();

  await actions.getByRole("button", { name: "Add task" }).click();
  await page.getByRole("textbox", { name: /^Task/ }).fill("Confirm the counselling slot");
  await page.getByRole("tabpanel").getByRole("button", { name: "Add task" }).click();
  expect(await toast(page)).toMatch(/task/i);
  await page.getByRole("checkbox", { name: /Complete task: Confirm the counselling slot/ }).click();
  expect(await toast(page)).toMatch(/done|completed/i);
});
