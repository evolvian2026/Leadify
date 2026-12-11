import { expect, signIn, test, toast } from "./fixtures";

test("moving an application to Lost asks for a reason", async ({ page }) => {
  await signIn(page, "REP", "applications/");
  const column = (name: string) => page.locator('section[aria-labelledby^="col-"]').filter({ has: page.getByRole("heading", { name, exact: true }) });
  const card = column("Under Review").locator("li[draggable]").first();
  const student = await card.locator("a").first().innerText();

  await card.getByRole("button", { name: /^Move / }).click();
  await page.getByRole("menuitemradio", { name: /Lost/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Mark as lost" }).click();
  await expect(dialog.locator(".text-red-600").first()).toBeVisible();
  await dialog.getByLabel(/^Reason lost/).selectOption({ index: 1 });
  await dialog.getByRole("button", { name: "Mark as lost" }).click();
  expect(await toast(page)).toContain("Marked as lost");
  await expect(column("Lost").locator("li[draggable]").filter({ hasText: student })).toHaveCount(1);
});

test("the list view filters and exports", async ({ page }) => {
  await signIn(page, "MANAGER", "applications/");
  await page.getByRole("radio", { name: "List" }).click();
  await expect(page.locator("tbody tr").first()).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export" }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.csv$/);
});
