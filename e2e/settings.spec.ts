import { expect, saved, signIn, test, toast } from "./fixtures";

test("a new custom field appears in the lead grid and form", async ({ page }) => {
  await signIn(page, "ADMIN", "settings/?tab=fields");
  await page.getByRole("button", { name: "Add field" }).click();
  await page.getByLabel("Field 1 name").fill("School board");
  await page.getByLabel("Field 1 type").selectOption("SELECT");
  await page.getByLabel("Field 1 choices").fill("CBSE\nICSE\nState board");
  await page.getByRole("button", { name: "Save fields" }).click();
  expect(await toast(page)).toContain("Custom fields saved");
  await saved(page);

  await page.goto("leads/");
  await expect(page.locator("thead")).toContainText("School board");
  await page.getByRole("button", { name: "New lead" }).first().click();
  await expect(page.getByRole("dialog").getByLabel("School board")).toBeVisible();
});

test("a new lead source can be picked on leads", async ({ page }) => {
  await signIn(page, "ADMIN", "settings/?tab=sources");
  const names = page.locator('input[aria-label^="Source "][aria-label$=" name"]');
  await expect(names.first()).toHaveValue("Website");
  const count = await names.count();
  await page.getByRole("button", { name: "Add source" }).click();
  await page.getByLabel(`Source ${count + 1} name`).fill("Radio");
  await page.getByRole("button", { name: "Save sources" }).click();
  expect(await toast(page)).toContain("Lead sources saved");
  await saved(page);
  await page.goto("leads/");
  await page.getByRole("button", { name: "New lead" }).first().click();
  await expect(page.getByRole("dialog").getByLabel(/^Source/).locator("option", { hasText: "Radio" })).toHaveCount(1);
});
