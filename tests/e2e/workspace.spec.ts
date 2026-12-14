import { test, expect, type Page } from "@playwright/test";
import { answerLoginCaptcha } from "./captcha";
import { fixturePassword } from "./credentials";
import { staffBase } from "./staff";
async function login(page: Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Username or college email").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await answerLoginCaptcha(page);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
async function checkVisibilityToggle(page: Page, label: string) {
  const field = page.getByLabel(label, { exact: true });
  const value = await field.inputValue();
  await expect(field).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: `Show ${label.toLowerCase()}`, exact: true }).press("Enter");
  await expect(field).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: `Hide ${label.toLowerCase()}`, exact: true }).click();
  await expect(field).toHaveAttribute("type", "password");
  expect((await field.inputValue()) === value).toBe(true);
}
test("production readiness, private API guards and hidden staff pages", async ({ request, baseURL }) => {
  expect((await request.get("/api/health")).status()).toBe(200);
  for (const path of [
    "/api/auth/me",
    "/api/admin/accounts",
    "/api/admin/settings",
    "/api/admin/students",
    "/api/admin/reports",
    "/api/student/marks",
    "/api/student/reports",
  ]) {
    const res = await request.get(path);
    expect(res.status()).toBe(401);
    expect(res.headers()["cache-control"]).toContain("no-store");
    expect((await res.json()).data).toBeUndefined();
  }
  for (const path of ["/admin", "/admin/dashboard", "/admin/accounts", "/w/unknown/dashboard"]) {
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(404);
  }
  const create = await request.post("/api/admin/accounts", { headers: { origin: baseURL! }, data: {} });
  expect(create.status()).toBe(401);
  const skip = await request.post("/api/auth/skip-password-change", {
    headers: { origin: baseURL! },
    data: { skip: true },
  });
  expect(skip.status()).toBe(401);
});
test("logout invalidates just that login, including its previously issued cookies and staff links", async ({
  page, browser, request, baseURL,
}) => {
  await login(page, "qa.admin", fixturePassword("qa.admin"));
  const base = await staffBase(page);
  const session = await (await page.request.get("/api/auth/session")).json();
  expect(session.actor.role).toBe("ADMIN");
  expect(session.actor.loginId).toBeUndefined();
  const state = await page.context().storageState();
  const cookie = state.cookies.find((c) => c.name === "semtrack.session");
  expect(cookie?.httpOnly).toBe(true);
  expect(cookie?.sameSite).toBe("Lax");
  expect((await request.get(base + "dashboard")).status()).toBe(404);
  const previous = await browser.newContext({ baseURL, storageState: state });
  const other = await browser.newContext({ baseURL });
  try {
    const otherPage = await other.newPage();
    await login(otherPage, "qa.admin", fixturePassword("qa.admin"));
    expect(await staffBase(otherPage)).not.toBe(base);
    expect((await other.request.get(base + "dashboard")).status()).toBe(404);
    expect((await previous.request.get("/api/admin/accounts")).status()).toBe(200);
    await page.getByRole("button", { name: "Logout" }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect((await previous.request.get("/api/admin/accounts")).status()).toBe(401);
    expect(await (await previous.request.get("/api/auth/session")).json()).toEqual({});
    expect((await other.request.get("/api/admin/accounts")).status()).toBe(200);
  } finally {
    await previous.close();
    await other.close();
  }
});
test("invalid login shows generic feedback", async ({ page }) => {
  await login(page, "fictional.invalid", fixturePassword("invalid"));
  await expect(page.locator("form").getByRole("alert")).toContainText("Sign-in unsuccessful");
});
test("the sign-in endpoint requires a fresh, correctly answered CAPTCHA", async ({ request, baseURL }) => {
  const csrf = await (await request.get("/api/auth/csrf")).json();
  const submit = (captchaToken?: string, captchaAnswer?: string) =>
    request.post("/api/auth/callback/credentials", {
      headers: { origin: baseURL! },
      form: {
        csrfToken: csrf.csrfToken,
        username: "qa.browse",
        password: fixturePassword("qa.browse"),
        callbackUrl: baseURL!,
        json: "true",
        ...(captchaToken && { captchaToken }),
        ...(captchaAnswer && { captchaAnswer }),
      },
    });
  expect((await (await submit()).json()).url).toContain("error=CredentialsSignin");
  const response = await request.get("/api/auth/captcha");
  expect(response.headers()["cache-control"]).toContain("no-store");
  const first = (await response.json()).data;
  const answer = String(first.challenge.match(/\d+/g).map(Number).reduce((a: number, b: number) => a + b));
  expect((await (await submit(first.token, "999")).json()).url).toContain("error=CredentialsSignin");
  expect((await (await submit(first.token, answer)).json()).url).toContain("error=CredentialsSignin");
  expect((await (await request.get("/api/auth/session")).json()).actor).toBeUndefined();
  const next = (await (await request.get("/api/auth/captcha")).json()).data;
  const nextAnswer = String(next.challenge.match(/\d+/g).map(Number).reduce((a: number, b: number) => a + b));
  expect((await (await submit(next.token, nextAnswer)).json()).url).not.toContain("error=");
  expect((await (await request.get("/api/auth/session")).json()).actor.role).toBe("STUDENT");
});
test("CAPTCHA retries recover from a loading failure and a wrong answer", async ({ page }) => {
  await page.route("**/api/auth/captcha", (route) => route.abort(), { times: 1 });
  await page.goto("/login");
  const feedback = page.locator("form").getByRole("alert");
  await expect(feedback).toContainText("Verification is unavailable");
  const signIn = page.getByRole("button", { name: "Sign in", exact: true });
  await expect(signIn).toBeDisabled();
  await page.getByRole("button", { name: "New question", exact: true }).click();
  await answerLoginCaptcha(page);
  await expect(feedback).toHaveCount(0);
  await page.getByLabel("Username or college email").fill("qa.browse");
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword("qa.browse"));
  await page.getByLabel("Verification answer", { exact: true }).fill("999");
  const refreshed = page.waitForResponse("**/api/auth/captcha");
  await signIn.click();
  await refreshed;
  await expect(feedback).toContainText("Sign-in unsuccessful");
  await expect(page.getByLabel("Verification answer", { exact: true })).toHaveValue("");
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue(fixturePassword("qa.browse"));
  await answerLoginCaptcha(page);
  await signIn.click();
  await expect(page).toHaveURL(/student\/dashboard$/);
});
test("expired questions explain the failure and keep the entered credentials", async ({ page }) => {
  await page.route(
    "**/api/auth/captcha",
    async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.data.expiresAt = Date.now() + 2000;
      await route.fulfill({ response, json: body });
    },
    { times: 1 },
  );
  await page.goto("/login");
  await page.getByLabel("Username or college email").fill("qa.browse");
  await page.getByLabel("Password", { exact: true }).fill(fixturePassword("qa.browse"));
  await answerLoginCaptcha(page);
  await expect(page.getByRole("status").filter({ hasText: "question has expired" })).toBeVisible({
    timeout: 10_000,
  });
  let attempts = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/auth/callback/credentials") attempts++;
  });
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("verification question expired");
  expect(attempts).toBe(0);
  await expect(page.getByLabel("Username or college email")).toHaveValue("qa.browse");
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue(fixturePassword("qa.browse"));
  await page.getByRole("button", { name: "New question", exact: true }).click();
  await answerLoginCaptcha(page);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/student\/dashboard$/);
});
test("the sign-in password and class code can be revealed independently", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Have a class access code?" }).click();
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("synthetic input");
  await page.getByLabel("Personal class access code", { exact: true }).fill("synthetic code");
  await page.getByRole("button", { name: "Show password", exact: true }).click();
  await expect(password).toHaveAttribute("type", "text");
  await checkVisibilityToggle(page, "Personal class access code");
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password", exact: true }).click();
  await expect(password).toHaveValue("synthetic input");
  await expect(page.locator("form").getByText("Enter your username", { exact: true })).toHaveCount(0);
});
test("administrator skips first-login setup, changes the password later and manages accounts", async ({
  page,
  browser,
  baseURL,
}) => {
  await login(page, "fixture.admin", fixturePassword("admin"));
  await expect(page).toHaveURL(/change-password/);
  expect((await page.request.get("/api/admin/students")).status()).toBe(403);
  const crossOrigin = await page.request.post("/api/auth/skip-password-change", {
    headers: { origin: "https://other.example.invalid" },
    data: { skip: true },
  });
  expect(crossOrigin.status()).toBe(403);
  const invalid = await page.request.post("/api/auth/skip-password-change", {
    headers: { origin: baseURL! },
    data: { skip: false },
  });
  expect(invalid.status()).toBe(422);
  await page.getByRole("button", { name: "Skip for now", exact: true }).click();
  const initialBase = await staffBase(page);
  expect((await page.request.get("/api/admin/students")).status()).toBe(200);
  await page.goto(initialBase + "settings");
  await expect(page.getByRole("button", { name: "Skip for now", exact: true })).toHaveCount(0);
  await page.getByLabel("Current password", { exact: true }).fill(fixturePassword("admin"));
  await page.getByLabel("New password", { exact: true }).fill(fixturePassword("admin-personal"));
  await page.getByLabel("Confirm new password", { exact: true }).fill(fixturePassword("admin-personal"));
  for (const label of ["Current password", "New password", "Confirm new password"]) {
    await checkVisibilityToggle(page, label);
  }
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page).toHaveURL(/login/);
  await login(page, "fixture.admin", fixturePassword("admin-personal"));
  const base = await staffBase(page);
  expect((await page.request.get(initialBase + "settings")).status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Administration overview" })).toBeVisible();
  await page.goto(base + "departments");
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

  await test.step("reveal initial, generated and reset passwords in student management", async () => {
    await page.goto(base + "students");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await dialog.getByLabel("Full name", { exact: true }).fill("Visibility Fixture");
    await dialog.getByLabel("Username", { exact: true }).fill("fixture.visibility");
    await dialog.getByLabel("Roll number", { exact: true }).fill("002");
    await dialog
      .getByRole("combobox", { name: "Department", exact: true })
      .selectOption({ label: "FDE · Fixture Department" });
    await dialog
      .getByRole("combobox", { name: "Batch", exact: true })
      .selectOption({ label: "Fixture Batch" });
    await dialog
      .getByRole("combobox", { name: "Class", exact: true })
      .selectOption({ label: "Fixture classroom" });
    await dialog
      .getByRole("combobox", { name: "Current semester", exact: true })
      .selectOption({ label: "S1 · 2026–27" });
    const initial = dialog.getByLabel("Initial password", { exact: true });
    await initial.fill("synthetic password");
    await checkVisibilityToggle(page, "Initial password");
    await initial.fill("");
    await dialog.getByRole("button", { name: "Create record" }).click();
    const issuedLabel = "Temporary password for fixture.visibility";
    const issued = dialog.getByLabel(issuedLabel, { exact: true });
    await expect(issued).toHaveJSProperty("readOnly", true);
    expect((await issued.inputValue()).length).toBeGreaterThan(0);
    await checkVisibilityToggle(page, issuedLabel);
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(issued).toHaveCount(0);

    await page
      .getByRole("combobox", { name: "Sort by", exact: true })
      .selectOption("rollNumber");
    const firstStudent = page.locator("tbody tr").first();
    await expect(firstStudent).toContainText("fixture.student");
    await expect(firstStudent).toContainText("001");

    await page
      .getByRole("row")
      .filter({ hasText: "fixture.visibility" })
      .getByRole("combobox")
      .selectOption("reset-password");
    const reset = dialog.getByLabel("Password", { exact: true });
    await expect(reset).toHaveValue("");
    await reset.fill(fixturePassword("student-reset"));
    await checkVisibilityToggle(page, "Password");
    await dialog.getByRole("button", { name: "Confirm changes" }).click();
    await expect(dialog).toHaveCount(0);

    const studentContext = await browser.newContext({ baseURL });
    try {
      const studentPage = await studentContext.newPage();
      await login(studentPage, "fixture.visibility", fixturePassword("student-reset"));
      await expect(studentPage).toHaveURL(/change-password/);
      await expect(studentPage.getByRole("button", { name: "Skip for now", exact: true })).toHaveCount(0);
      const skip = await studentPage.request.post("/api/auth/skip-password-change", {
        headers: { origin: baseURL! },
        data: { skip: true },
      });
      expect(skip.status()).toBe(403);
      expect((await studentPage.request.get("/api/student/marks")).status()).toBe(403);
      await studentPage
        .getByLabel("Current password", { exact: true })
        .fill(fixturePassword("student-reset"));
      await studentPage
        .getByLabel("New password", { exact: true })
        .fill(fixturePassword("student-reset-personal"));
      await studentPage
        .getByLabel("Confirm new password", { exact: true })
        .fill(fixturePassword("student-reset-personal"));
      await studentPage.getByRole("button", { name: "Change password", exact: true }).click();
      await expect(studentPage).toHaveURL(/login/);
      await login(studentPage, "fixture.visibility", fixturePassword("student-reset-personal"));
      await expect(studentPage).toHaveURL(/student\/dashboard/);
    } finally {
      await studentContext.close();
    }
  });

  await test.step("create a manager account with restricted staff access", async () => {
    await page.goto(base + "accounts");
    const foreign = { origin: "https://other.example.invalid" };
    expect((await page.request.get("/api/admin/accounts", { headers: foreign })).status()).toBe(403);
    expect((await page.request.post("/api/admin/accounts", { headers: foreign, data: {} })).status()).toBe(403);
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await dialog.getByLabel("Full name", { exact: true }).fill("Fixture Manager");
    await dialog.getByLabel("Username", { exact: true }).fill("fixture.manager");
    await expect(dialog.getByRole("combobox", { name: "Role", exact: true })).toHaveValue("MANAGER");
    const created = page.waitForResponse((r) => r.url().endsWith("/api/admin/accounts") && r.request().method() === "POST");
    await dialog.getByRole("button", { name: "Create record" }).click();
    expect((await created).status()).toBe(201);
    const credential = dialog.getByLabel("Temporary password for fixture.manager", { exact: true });
    const managerPassword = await credential.inputValue();
    expect(managerPassword.length).toBeGreaterThan(0);
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(credential).toHaveCount(0);
    await expect(page.getByRole("row").filter({ hasText: "fixture.manager" })).toBeVisible();
    const staff = await (await page.request.get("/api/admin/accounts")).json();
    for (const account of staff.data.items) {
      expect(account).not.toHaveProperty("passwordHash");
      expect(account).not.toHaveProperty("loginIds");
      expect(account).not.toHaveProperty("sessionVersion");
    }

    const managerContext = await browser.newContext({ baseURL });
    try {
      const managerPage = await managerContext.newPage();
      await login(managerPage, "fixture.manager", managerPassword);
      await expect(managerPage).toHaveURL(/change-password/);
      await managerPage.getByRole("button", { name: "Skip for now", exact: true }).click();
      const managerBase = await staffBase(managerPage);
      await expect(
        managerPage.getByRole("link", { name: "Staff accounts", exact: true }),
      ).toHaveCount(0);
      await expect(
        managerPage.getByRole("link", { name: "System settings", exact: true }),
      ).toHaveCount(0);
      expect((await managerPage.request.get("/api/admin/accounts")).status()).toBe(403);
      expect((await managerPage.request.get("/api/admin/settings")).status()).toBe(403);
      const denied = await managerPage.request.post("/api/admin/accounts", {
        headers: { origin: baseURL! }, data: { fullName: "Denied", role: "ADMIN", username: "qa.denied" },
      });
      expect(denied.status()).toBe(403);
      expect((await managerPage.request.get(base + "accounts")).status()).toBe(404);
      await managerPage.goto(managerBase + "accounts");
      expect(await staffBase(managerPage)).toBe(managerBase);
      await managerPage.goto(managerBase + "students");
      await expect(
        managerPage.getByRole("heading", { name: "Students", exact: true }),
      ).toBeVisible();
    } finally {
      await managerContext.close();
    }
  });
});
test("mobile student enters and submits marks; only the offline document is cached", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, "fixture.student", fixturePassword("student"));
  await expect(page).toHaveURL(/change-password/);
  await page.getByRole("button", { name: "Skip for now", exact: true }).click();
  await expect(page).toHaveURL(/student\/dashboard/);
  await context.clearCookies();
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
