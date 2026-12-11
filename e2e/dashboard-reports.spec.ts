import { expect, signIn, test } from "./fixtures";

test("the dashboard's filters update its widgets", async ({ page }) => {
  await signIn(page, "MANAGER");
  const kpis = page.locator('[data-widget="kpis"]');
  await expect(kpis).toContainText("New enquiries");
  const before = await kpis.innerText();
  await page.getByRole("radio", { name: "Last 7 days" }).click();
  await expect(kpis).not.toHaveText(before);
  await page.getByRole("button", { name: /table/i }).first().click();
  await expect(page.locator('[data-widget] table').first()).toBeVisible();
});

test("every report exports to CSV", async ({ page }) => {
  await signIn(page, "ADMIN", "reports/");
  for (const name of ["Source performance", "Counsellor productivity", "Stage conversion", "Programme-wise enrolments"]) {
    await page.getByRole("tab", { name }).click();
    await expect(page.locator("table tbody tr").first()).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
    const text = await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString("utf8"));
    expect(text.split("\n").filter(Boolean).length).toBeGreaterThan(2);
  }
});
