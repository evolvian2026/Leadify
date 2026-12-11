import { expect, signIn, test, toast } from "./fixtures";

test("complete a task and see the counts move", async ({ page }) => {
  await signIn(page, "REP", "tasks/");
  const done = page.locator('section[aria-label="Task summary"] > div', { hasText: "Done today" });
  const before = Number((await done.innerText()).match(/\d+/)![0]);
  const box = page.getByRole("checkbox", { name: /^Complete task:/ }).first();
  await box.click();
  expect(await toast(page)).toMatch(/completed|done/i);
  await expect(done).toContainText(String(before + 1));
});

test("the calendar shows the week", async ({ page }) => {
  await signIn(page, "REP", "tasks/");
  await page.getByRole("radio", { name: "Calendar" }).click();
  await expect(page.getByRole("button", { name: /Next (week|month)/ })).toBeVisible();
});
