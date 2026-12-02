import { test, expect, type Page } from "@playwright/test";
import { fixturePassword } from "./credentials";
async function login(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Username or college email").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
test("production readiness, private API guards and redirects", async ({ page, request }) => {
  expect((await request.get("/api/health")).status()).toBe(200);
  for (const path of [
    "/api/admin/students",
    "/api/admin/reports",
    "/api/student/marks",
    "/api/student/reports",
  ]) {
    const res = await request.get(path);
    expect(res.status()).toBe(401);
    expect(res.headers()["cache-control"]).toContain("no-store");
  }
  await page.goto("/admin/dashboard");
  await expect(page).toHaveURL(/\/login$/);
});
test("invalid login shows generic feedback", async ({ page }) => {
  await login(page, "fictional.invalid", fixturePassword("invalid"));
  await expect(page.locator("form").getByRole("alert")).toContainText("Sign-in unsuccessful");
});
test("administrator rotates the bootstrap password and manages a department", async ({ page }) => {
  await login(page, "fixture.admin", fixturePassword("admin"));
  await expect(page).toHaveURL(/change-password/);
  expect((await page.request.get("/api/admin/students")).status()).toBe(403);
  await page.getByLabel("Current password").fill(fixturePassword("admin"));
  await page.getByLabel("New password", { exact: true }).fill(fixturePassword("admin-personal"));
  await page.getByLabel("Confirm new password").fill(fixturePassword("admin-personal"));
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page).toHaveURL(/login/);
  await login(page, "fixture.admin", fixturePassword("admin-personal"));
  await expect(page).toHaveURL(/admin\/dashboard/);
  await expect(page.getByRole("heading", { name: "Administration overview" })).toBeVisible();
  await page.goto("/admin/departments");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("Second synthetic department");
  await dialog.getByLabel("Code", { exact: true }).fill("SYN");
  await dialog.getByRole("button", { name: "Create record" }).click();
  await expect(page.getByText("Second synthetic department", { exact: true })).toBeVisible();
  const csrf = await page.request.post("/api/admin/departments", {
    data: { name: "Unapproved request", code: "DENY" },
  });
  expect(csrf.status()).toBe(403);
});
test("mobile student enters and submits marks; only the offline document is cached", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, "fixture.student", fixturePassword("student"));
  await expect(page).toHaveURL(/student\/dashboard/);
  await expect(page.getByRole("navigation", { name: "Mobile navigation" })).toBeVisible();
  expect((await page.request.get("/api/admin/reports")).status()).toBe(403);
  const report = await page.request.get("/api/student/reports?format=pdf&report=gpa");
  expect(report.status()).toBe(200);
  expect((await report.body()).subarray(0, 4).toString()).toBe("%PDF");
  await page
    .getByRole("navigation", { name: "Mobile navigation" })
    .getByRole("link", { name: "My marks" })
    .click();
  const card = page.locator("article").filter({ hasText: "Series 1" }).first();
  await card.getByRole("spinbutton").fill("35");
  await card.getByRole("button", { name: "Save", exact: true }).click();
  await expect(card.getByText("DRAFT", { exact: true })).toBeVisible();
  await card.getByRole("button", { name: "Submit", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Submit 1 assessment(s)" }).click();
  await expect(card.getByText("SUBMITTED", { exact: true })).toBeVisible();
  await page.reload();
  await expect(card.getByRole("spinbutton")).toHaveValue("35");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await expect(
    page
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name: "Target calculator" }),
  ).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  const paths = await page.evaluate(async () => {
    const cache = await caches.open("semtrack-offline-v1");
    return (await cache.keys()).map((req) => new URL(req.url).pathname);
  });
  expect(paths).toEqual(["/offline.html"]);
  await context.setOffline(true);
  await page.goto("/student/results");
  await expect(page.getByRole("heading", { name: "You’re offline." })).toBeVisible();
});
