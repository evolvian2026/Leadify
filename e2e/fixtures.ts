import { test as base, expect, type Page } from "@playwright/test";

export type Role = "ADMIN" | "MANAGER" | "REP";

/** Every test starts with fresh demo data (a new browser context) and fails on any page or console error. */
export const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(`${e.message} [${page.url()}]`));
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(`${m.text()} [${page.url()}]`);
      });
      await use(errors);
      expect(errors, "page and console errors").toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Sign in as the first person listed for a role, or by name. */
export async function signIn(page: Page, who: Role | { name: string }, path = "") {
  await page.goto("login/?switch=1");
  const section = typeof who === "string" ? page.locator(`section[aria-labelledby="role-${who}"]`) : page;
  const button = typeof who === "string" ? section.getByRole("button").first() : page.getByRole("button", { name: new RegExp(who.name) });
  await button.click();
  await page.waitForURL((u) => !u.pathname.includes("/login"));
  if (path) await page.goto(path);
}

/** The text of the latest toast. */
export async function toast(page: Page) {
  const t = page.locator("[aria-live=polite] > div").last();
  await t.waitFor();
  return t.innerText();
}

/** Waits until every change has been written to the browser database, so a reload or new page sees it. */
export async function saved(page: Page) {
  await page.waitForFunction(() => !document.documentElement.hasAttribute("data-saving"));
}
