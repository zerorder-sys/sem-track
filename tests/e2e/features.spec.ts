import { readFile } from "node:fs/promises";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { answerLoginCaptcha } from "./captcha";
import { fixturePassword } from "./credentials";
import { staffBase } from "./staff";

async function login(page: Page, username: string, password = fixturePassword(username), code?: string) {
  await page.goto("/login");
  await page.getByLabel("Username or college email").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  if (code) {
    await page.getByRole("button", { name: "Have a class access code?" }).click();
    await page.getByLabel("Personal class access code", { exact: true }).fill(code);
  }
  await answerLoginCaptcha(page);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function data(page: Page, url: string) {
  const response = await page.request.get(url);
  expect(response.status(), url).toBe(200);
  expect(response.headers()["cache-control"]).toContain("no-store");
  return (await response.json()).data;
}

const adminPages = [
  ["dashboard", "analytics"],
  ["students", "students"],
  ["accounts", "accounts"],
  ["classes", "classes"],
  ["batches", "batches"],
  ["departments", "departments"],
  ["semesters", "semesters"],
  ["subjects", "subjects"],
  ["examinations", "examinations"],
  ["marks", "marks"],
  ["verification", "marks"],
  ["analytics", "analytics"],
  ["announcements", "announcements"],
  ["reports", "options"],
  ["audit-logs", "audit-logs"],
  ["schemes", "schemes"],
  ["settings", "settings"],
];
const studentPages = [
  ["dashboard", "dashboard"],
  ["marks", "marks"],
  ["semesters", "results"],
  ["analytics", "dashboard"],
  ["results", "results"],
  ["backlogs", "results"],
  ["calculator", "calculator"],
  ["announcements", "announcements"],
  ["notifications", "notifications"],
  ["profile", "profile"],
  ["settings", "profile"],
];

for (const role of ["admin", "student"] as const) {
  test(`${role}: every page loads on desktop and mobile without application errors`, async ({
    page,
  }, info) => {
    test.setTimeout(120000);
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") problems.push(message.text());
    });
    page.on("response", (response) => {
      if (response.url().includes("/api/") && response.status() >= 400)
        problems.push(`${response.status()} ${new URL(response.url()).pathname}`);
    });
    await login(page, role === "admin" ? "qa.admin" : "qa.browse");
    const base = role === "admin" ? await staffBase(page) : "/student/";
    if (role === "student") await expect(page).toHaveURL(/student\/dashboard$/);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [section, resource] of role === "admin" ? adminPages : studentPages) {
        await test.step(`${width}px /${role}/${section}`, async () => {
          const response = page.waitForResponse(
            (r) => new URL(r.url()).pathname === `/api/${role}/${resource}`,
          );
          await page.goto(base + section);
          expect((await response).status()).toBe(200);
          await expect(page.locator("main h1")).toBeVisible();
          await expect(page.getByRole("status", { name: "Loading records" })).toHaveCount(0);
          await expect(page.locator("main [role=alert]")).toHaveCount(0);
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
            `${role}/${section} overflows at ${width}px`,
          ).toBe(true);
          if (section === "dashboard")
            await page.screenshot({ path: info.outputPath(`${role}-${width}.png`), fullPage: true });
        });
      }
    }
    expect(problems).toEqual([]);
  });
}

test("staff can read the class sheet; a student receives only their identified records", async ({ page, browser, baseURL }, info) => {
  await login(page, "qa.admin");
  await staffBase(page);
  await page.getByRole("link", { name: "Internal marks", exact: true }).click();
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("QA workflow");
  await expect(rows.first()).toContainText("Ab");
  await expect(page.getByRole("option", { name: /FIX201 — Fixture internal assessment/ })).toHaveCount(1);
  const table = page.locator(".table-panel");
  await expect(table).toHaveCSS("backdrop-filter", "none");
  await expect.poll(() => table.evaluate((el) => getComputedStyle(el, "::after").backdropFilter)).toContain('url("#lg-lens-');
  await page.screenshot({ path: info.outputPath("staff-internal-marks.png") });
  const view = rows.getByRole("button", { name: "View assessment breakdown for QA browse" });
  await view.click();
  const breakdown = page.getByRole("dialog", { name: "QA browse" });
  await expect(breakdown.getByText("NA / 20", { exact: true })).toBeVisible();
  await expect(breakdown.getByText("WT 0%", { exact: true })).toBeVisible();
  await breakdown.getByRole("button", { name: "Close dialog" }).click();
  await expect(view).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByLabel("Assessment sheet").selectOption({ label: "Unidentified course · S1 · 2026–27 · Fixture classroom" });
  await page.getByRole("button", { name: "View sheet" }).click();
  await expect(page.getByText("Staff only.", { exact: false })).toBeVisible();
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    const student = await context.newPage();
    await login(student, "qa.browse");
    await expect(student).toHaveURL(/student\/dashboard$/);
    expect((await student.request.get(page.url())).status()).toBe(404);
    expect((await data(student, "/api/auth/me")).workspace).toBeUndefined();
    const response = await student.goto("/student/internal-marks");
    const body = await response!.text();
    expect(body).not.toContain("QA workflow");
    expect(body).not.toContain("Unlabelled fixture");
    await expect(student.getByText("Internal marks: 12.5 / 40")).toBeVisible();
    await expect(student.getByText("Attendance: 87.5% (7/8)")).toBeVisible();
    await student.getByText("Assessment breakdown", { exact: true }).click();
    await expect(student.getByText("NA / 20", { exact: true })).toBeVisible();
    await expect(student.getByText("0 / 15 · WT 0%")).toBeVisible();
    expect(await student.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await student.screenshot({ path: info.outputPath("student-internal-marks-mobile.png") });
  } finally {
    await context.close();
  }
});

test("glass optics restore after quality changes and respect reduced transparency", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (entry) => {
    if (entry.type() === "error") errors.push(entry.text());
  });
  await login(page, "qa.browse");
  await expect(page).toHaveURL(/student\/dashboard$/);
  const surface = page.locator(".stat").first();
  await expect(surface).toBeVisible();
  await page.getByRole("button", { name: "Appearance settings" }).click();
  const settings = page.getByRole("dialog", { name: "Appearance", exact: true });
  const quality = settings.getByRole("group", { name: "Graphics quality" });
  const backdrop = () => surface.evaluate((element) => getComputedStyle(element).backdropFilter);
  await quality.getByRole("button", { name: "High", exact: true }).click();
  await expect.poll(backdrop).toContain('url("#lg-lens-');
  expect(await backdrop()).not.toContain("blur(");
  await quality.getByRole("button", { name: "Balanced", exact: true }).click();
  await expect.poll(backdrop).toContain('url("#lg-lens-');
  expect(await backdrop()).not.toContain("blur(");
  await quality.getByRole("button", { name: "Low", exact: true }).click();
  await expect.poll(backdrop).toBe("none");
  await quality.getByRole("button", { name: "High", exact: true }).click();
  await expect.poll(backdrop).toContain('url("#lg-lens-');
  await settings.getByRole("switch", { name: /Reduce transparency/ }).click();
  await expect.poll(backdrop).toBe("none");
  await expect(settings).toHaveCSS("backdrop-filter", "none");
  await settings.getByRole("switch", { name: /Reduce transparency/ }).click();
  await expect.poll(backdrop).toContain('url("#lg-lens-');
  await settings.getByRole("switch", { name: /Reduce motion/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduced");
  await settings.getByRole("button", { name: "Close", exact: true }).click();
  await page.reload();
  await expect(surface).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduced");
  await expect.poll(backdrop).toContain('url("#lg-lens-');
  expect(errors).toEqual([]);
});

test("student preferences, calculator, notices, theme and logout persist correctly", async ({
  page,
  browser,
  baseURL,
}) => {
  await login(page, "qa.admin");
  const base = await staffBase(page);
  await page.goto(base + "announcements");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title", { exact: true }).fill("QA class notice");
  await dialog.getByLabel("Content", { exact: true }).fill("Synthetic notice for the browser audit.");
  await dialog.getByRole("combobox", { name: "Class", exact: true }).selectOption({
    label: "Fixture classroom",
  });
  await dialog.getByRole("button", { name: "Create record" }).click();
  await expect(dialog).toHaveCount(0);

  const context = await browser.newContext({ baseURL });
  try {
    const student = await context.newPage();
    await login(student, "qa.preferences");
    await expect(student).toHaveURL(/student\/dashboard/);
    await student.goto("/student/announcements");
    const notice = student.locator("article").filter({ hasText: "QA class notice" });
    await expect(notice).toBeVisible();
    await notice.getByRole("button", { name: "Mark read" }).click();
    await expect(notice.getByRole("button")).toHaveCount(0);
    await student.reload();
    await expect(notice.getByRole("button")).toHaveCount(0);
    await student.goto("/student/settings");
    await student.getByLabel("Target CGPA").fill("8.5");
    await student.getByRole("button", { name: "Save goal" }).click();
    await expect(student.getByText("Goal saved", { exact: true })).toBeVisible();
    await student.reload();
    await expect(student.getByLabel("Target CGPA")).toHaveValue("8.5");
    const before = await data(student, "/api/student/marks");
    await student.goto("/student/calculator");
    await student.getByRole("spinbutton", { name: "Existing scaled internal marks / 40" }).fill("32");
    await student.getByRole("spinbutton", { name: "Hypothetical exam marks / 100" }).fill("80");
    await expect(
      student.locator(".metric-line").filter({ hasText: "Scenario grade" }).locator("strong"),
    ).toHaveText("A");
    await expect(
      student.locator(".metric-line").filter({ hasText: "Estimated semester GPA" }).locator("strong"),
    ).toHaveText("9");
    expect((await data(student, "/api/student/marks")).items).toEqual(before.items);
    await student.getByRole("button", { name: "Appearance settings" }).click();
    await student
      .getByRole("dialog", { name: "Appearance", exact: true })
      .getByRole("button", { name: "Light", exact: true })
      .click();
    await expect(student.locator("html")).toHaveAttribute("data-theme", "light");
    await student.reload();
    await expect(student.locator("html")).toHaveAttribute("data-theme", "light");
    await student.getByRole("button", { name: "Logout", exact: true }).click();
    await expect(student).toHaveURL(/\/login$/);
    await student.goto("/student/profile");
    await expect(student).toHaveURL(/\/login$/);
  } finally {
    await context.close();
  }
});

test("autosave, bulk submission, verification, corrections, official results and ownership", async ({
  page,
  browser,
  baseURL,
}) => {
  await login(page, "qa.admin");
  const base = await staffBase(page);
  const context = await browser.newContext({ baseURL });
  try {
    const student = await context.newPage();
    await login(student, "qa.workflow");
    await expect(student).toHaveURL(/student\/dashboard/);
    await student.goto("/student/marks");
    const first = student.locator("article").filter({ hasText: "Series 1" });
    const autosaved = student.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/student/marks" && r.request().method() === "POST",
    );
    await first.getByRole("spinbutton").fill("35");
    expect((await autosaved).status()).toBe(200);
    await student.reload();
    await expect(first.getByRole("spinbutton")).toHaveValue("35");
    const cards = student.locator("article.mark-card");
    await expect(cards).toHaveCount(3);
    for (const card of await cards.all()) {
      const input = card.getByRole("spinbutton");
      if (!(await input.inputValue())) await input.fill("40");
      await card.getByRole("checkbox", { name: "Select" }).check();
    }
    await student.getByRole("button", { name: "Submit selected (3)" }).click();
    await student.getByRole("dialog").getByRole("button", { name: "Submit 3 assessment(s)" }).click();
    await expect(cards.getByText("SUBMITTED", { exact: true })).toHaveCount(3);
    await page.goto(base + "verification");
    const filtered = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/admin/marks" &&
        new URL(r.url()).searchParams.get("q") === "QA workflow",
    );
    await page.getByRole("searchbox", { name: "Search" }).fill("QA workflow");
    expect((await filtered).status()).toBe(200);
    const selected = page.getByRole("checkbox", { name: /^Select QA workflow / });
    await expect(selected).toHaveCount(3);
    for (const checkbox of await selected.all()) await checkbox.check();
    await page.getByRole("button", { name: "Verify selected (3)" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(selected).toHaveCount(0);
    await student.reload();
    await expect(cards.getByText("VERIFIED", { exact: true })).toHaveCount(3);
    await first.getByRole("button", { name: "Request correction" }).click();
    const request = student.getByRole("dialog");
    await request.getByLabel("Requested marks").fill("42");
    await request.getByLabel("Reason").fill("QA corrected score from synthetic source");
    await request.getByRole("button", { name: "Send request" }).click();
    await expect(request).toHaveCount(0);
    await page.getByRole("tab", { name: "Correction requests" }).click();
    await page
      .getByRole("row")
      .filter({ hasText: "QA corrected score" })
      .getByRole("button", { name: "Approve" })
      .click();
    const review = page.getByRole("dialog");
    await review.getByLabel("Reason").fill("QA checked the synthetic source");
    await review.getByRole("button", { name: "Save changes" }).click();
    await expect(review).toHaveCount(0);
    await student.reload();
    await expect(first.getByRole("spinbutton")).toHaveValue("42");
    await expect(first.getByText("SUBMITTED", { exact: true })).toBeVisible();
    await first.getByRole("button", { name: "History", exact: true }).click();
    await expect(student.getByRole("dialog").getByText(/QA checked the synthetic source/)).toBeVisible();
    await student.getByRole("button", { name: "Close dialog" }).click();

    for (const decision of ["Withdraw", "Deny"]) {
      await first.getByRole("button", { name: "Request correction" }).click();
      await request.getByLabel("Requested marks").fill("43");
      await request.getByLabel("Reason").fill(`QA ${decision} request`);
      await request.getByRole("button", { name: "Send request" }).click();
      await expect(request).toHaveCount(0);
      if (decision === "Withdraw") {
        await student.getByRole("button", { name: "Withdraw", exact: true }).click();
        await expect(student.getByText("WITHDRAWN", { exact: true })).toBeVisible();
      } else {
        await page.reload();
        await page.getByRole("tab", { name: "Correction requests" }).click();
        await page
          .getByRole("row")
          .filter({ hasText: "QA Deny request" })
          .getByRole("button", { name: "Deny" })
          .click();
        await review.getByLabel("Reason").fill("QA insufficient evidence");
        await review.getByRole("button", { name: "Save changes" }).click();
        await expect(review).toHaveCount(0);
        await student.reload();
        await expect(student.getByText("DENIED", { exact: true })).toBeVisible();
        await expect(first.getByRole("spinbutton")).toHaveValue("42");
      }
    }

    await page.goto(base + "marks");
    const searched = page.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/admin/marks" &&
        new URL(r.url()).searchParams.get("q") === "QA workflow",
    );
    await page.getByRole("searchbox", { name: "Search" }).fill("QA workflow");
    expect((await searched).status()).toBe(200);
    await page
      .getByRole("combobox", { name: "Review QA workflow Series 1", exact: true })
      .selectOption("Official result");
    const official = page.getByRole("dialog");
    await official.getByLabel("Internal marks", { exact: true }).fill("32");
    await official.getByLabel("External marks", { exact: true }).fill("48");
    await official.getByLabel("Grade", { exact: true }).fill("A");
    await official.getByLabel("Grade point", { exact: true }).fill("9");
    await official.getByLabel("Source reference", { exact: true }).fill("QA synthetic attestation");
    await official.getByRole("button", { name: "Save changes" }).click();
    await expect(official).toHaveCount(0);
    await student.goto("/student/results");
    await expect(student.getByText(/University record · QA synthetic attestation/)).toBeVisible();
    const other = (await data(page, "/api/admin/students?q=qa.browse")).items[0];
    expect((await student.request.get(`/api/student/reports?studentId=${other._id}`)).status()).toBe(403);
    expect((await student.request.get("/api/admin/students")).status()).toBe(403);
    const logs = await data(page, "/api/admin/audit-logs?q=ATTEST");
    expect(logs.total).toBeGreaterThan(0);
  } finally {
    await context.close();
  }
});

test("CSV import, duplicate preview, report downloads and account archival work through the UI", async ({
  page,
  browser,
  baseURL,
}) => {
  await login(page, "qa.admin");
  const base = await staffBase(page);
  await page.goto(base + "students");
  await page.getByRole("button", { name: "Import CSV" }).click();
  const dialog = page.getByRole("dialog");
  const csv =
    "fullName,username,rollNumber,registrationNumber,department,batch,class,currentSemester\nQA Imported,qa.imported,QAI,,FDE,Fixture Batch,Fixture classroom,S1";
  const upload = { name: "synthetic.csv", mimeType: "text/csv", buffer: Buffer.from(csv) };
  await dialog.getByLabel("CSV file").setInputFiles(upload);
  await dialog.getByRole("button", { name: "Validate and preview" }).click();
  await expect(dialog.getByText("1 valid rows", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Create validated records" }).click();
  const issued = dialog.getByLabel("Temporary password for qa.imported", { exact: true });
  await expect(issued).toBeVisible();
  const password = await issued.inputValue();
  await dialog.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Import CSV" }).click();
  await dialog.getByLabel("CSV file").setInputFiles(upload);
  await dialog.getByRole("button", { name: "Validate and preview" }).click();
  await expect(dialog.getByText(/Duplicate username/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Create validated records" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await page.goto(base + "reports");
  for (const format of ["pdf", "xlsx", "csv"]) {
    await page.getByRole("combobox", { name: "Format", exact: true }).selectOption(format);
    const event = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download report" }).click();
    const download = await event;
    expect(download.suggestedFilename()).toBe(`semtrack-marks.${format}`);
    const contents = await readFile((await download.path())!);
    if (format === "pdf") expect(contents.subarray(0, 4).toString()).toBe("%PDF");
    if (format === "xlsx") expect(contents.subarray(0, 2).toString()).toBe("PK");
    if (format === "csv") expect(contents.toString()).toContain("QA Imported");
  }
  const context = await browser.newContext({ baseURL });
  try {
    const student = await context.newPage();
    await login(student, "qa.imported", password);
    await expect(student).toHaveURL(/change-password/);
    await student.getByRole("button", { name: "Skip for now" }).click();
    await expect(student).toHaveURL(/student\/dashboard/);
    await page.goto(base + "students");
    await page
      .getByRole("row")
      .filter({ hasText: "qa.imported" })
      .getByRole("combobox")
      .selectOption("archive");
    await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect((await student.request.get("/api/auth/me")).status()).toBe(401);
    await student.goto("/student/profile");
    await expect(student).toHaveURL(/\/login$/);
  } finally {
    await context.close();
  }
});

test("class access codes, optional cohort prompt and personal password conversion", async ({
  page,
  browser,
  baseURL,
}) => {
  await login(page, "qa.admin");
  const base = await staffBase(page);
  await page.goto(base + "classes");
  await page.getByRole("button", { name: "Issue class access codes" }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "Class", exact: true })
    .selectOption({ label: "Fixture classroom" });
  await dialog.getByRole("button", { name: "Confirm changes" }).click();
  const field = dialog.getByLabel("Access code for qa.shared", { exact: true });
  await expect(field).toHaveAttribute("type", "password");
  await dialog.getByRole("button", { name: "Show access code for qa.shared" }).click();
  await expect(field).toHaveAttribute("type", "text");
  const code = await field.inputValue();
  await dialog.getByRole("button", { name: "Done" }).click();
  const context = await browser.newContext({ baseURL });
  try {
    const student = await context.newPage();
    await login(student, "qa.shared");
    await expect(student.locator("form").getByRole("alert")).toContainText("Sign-in unsuccessful");
    await login(student, "qa.shared", fixturePassword("qa.shared"), code);
    await expect(student).toHaveURL(/student\/dashboard/);
    await student.getByRole("button", { name: "Skip for now" }).click();
    await expect(student.getByRole("button", { name: "Skip for now" })).toHaveCount(0);
    await student.reload();
    await expect(student.getByRole("button", { name: "Skip for now" })).toHaveCount(0);
    await student.goto("/student/settings");
    await student.getByLabel("Current password", { exact: true }).fill(fixturePassword("qa.shared"));
    await student.getByLabel("New password", { exact: true }).fill(fixturePassword("qa.shared-personal"));
    await student
      .getByLabel("Confirm new password", { exact: true })
      .fill(fixturePassword("qa.shared-personal"));
    await student.getByRole("button", { name: "Change password", exact: true }).click();
    await expect(student).toHaveURL(/login/);
    await login(student, "qa.shared", fixturePassword("qa.shared-personal"));
    await expect(student).toHaveURL(/student\/dashboard/);
  } finally {
    await context.close();
  }
});

test("academic setup, assignments, cloning, promotion, exam locks, curriculum revisions and branding", async ({
  page,
}) => {
  test.setTimeout(120000);
  await login(page, "qa.admin");
  const base = await staffBase(page);
  const dialog = page.getByRole("dialog");
  const choose = async (form: Locator, label: string, value: string) =>
    form.getByRole("combobox", { name: label, exact: true }).selectOption({ label: value });
  async function create(section: string, fill: (form: Locator) => Promise<void>) {
    await page.goto(base + section);
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await fill(dialog);
    await dialog.getByRole("button", { name: "Create record" }).click();
    await expect(dialog).toHaveCount(0);
  }
  await create("departments", async (form) => {
    await form.getByLabel("Name", { exact: true }).fill("QA Department");
    await form.getByLabel("Code", { exact: true }).fill("QAD");
  });
  await create("schemes", async (form) => {
    await form.getByLabel("Name", { exact: true }).fill("QA Curriculum");
  });
  await create("batches", async (form) => {
    await form.getByLabel("Name", { exact: true }).fill("QA Batch");
    await choose(form, "Curriculum scheme", "QA Curriculum · v1");
  });
  async function semester(number: number) {
    await create("semesters", async (form) => {
      await choose(form, "Semester number", `S${number}`);
      await form.getByLabel("Academic year", { exact: true }).fill("QA 2026–27");
      await choose(form, "Batch", "QA Batch");
      await choose(form, "Curriculum scheme", "QA Curriculum · v1");
    });
  }
  await semester(1);
  await create("classes", async (form) => {
    await form.getByLabel("Name", { exact: true }).fill("QA Classroom");
    await choose(form, "Department", "QAD · QA Department");
    await choose(form, "Batch", "QA Batch");
    await choose(form, "Current semester", "S1 · QA 2026–27");
  });
  await create("subjects", async (form) => {
    await form.getByLabel("Name", { exact: true }).fill("QA Subject");
    await form.getByLabel("Code", { exact: true }).fill("QA101");
    await choose(form, "Department", "QAD · QA Department");
    await choose(form, "Curriculum scheme", "QA Curriculum · v1");
  });
  await page.getByRole("button", { name: "Assign subject" }).click();
  await choose(dialog, "Class", "QA Classroom");
  await choose(dialog, "Semester", "S1 · QA 2026–27");
  await choose(dialog, "Subject", "QA101 · QA Subject");
  await dialog.getByRole("button", { name: "Confirm changes" }).click();
  await expect(dialog).toHaveCount(0);
  await create("students", async (form) => {
    await form.getByLabel("Full name", { exact: true }).fill("QA Catalog Student");
    await form.getByLabel("Username", { exact: true }).fill("qa.catalog");
    await form.getByLabel("Roll number", { exact: true }).fill("QAC");
    await form.getByLabel("Initial password", { exact: true }).fill(fixturePassword("qa.catalog"));
    await choose(form, "Department", "QAD · QA Department");
    await choose(form, "Batch", "QA Batch");
    await choose(form, "Class", "QA Classroom");
    await choose(form, "Current semester", "S1 · QA 2026–27");
  });
  await semester(2);
  await page
    .getByRole("combobox", { name: "Actions for S1 · QA 2026–27", exact: true })
    .selectOption("clone");
  await choose(dialog, "Class", "QA Classroom");
  await choose(dialog, "To class", "QA Classroom");
  await choose(dialog, "Semester", "S2 · QA 2026–27");
  await dialog.getByRole("button", { name: "Confirm changes" }).click();
  await expect(dialog).toHaveCount(0);
  await page.goto(base + "classes");
  await page.getByRole("button", { name: "Promote class" }).click();
  await choose(dialog, "Class", "QA Classroom");
  await choose(dialog, "Semester", "S2 · QA 2026–27");
  await dialog.getByRole("button", { name: "Confirm changes" }).click();
  await expect(dialog).toHaveCount(0);
  const options = await data(page, "/api/admin/options");
  const cls = options.classes.find((c: { name: string }) => c.name === "QA Classroom");
  const student = (await data(page, "/api/admin/students?q=qa.catalog")).items[0];
  const offerings = await data(page, `/api/admin/offerings?classId=${cls._id}`);
  expect(student.currentSemesterId).toBe(cls.currentSemesterId);
  expect(offerings.total).toBe(2);
  await page.goto(base + "examinations");
  await choose(page.locator("main"), "Class", "QA Classroom");
  await choose(page.locator("main"), "Semester", "S2 · QA 2026–27");
  const exam = page.getByRole("row").filter({ hasText: "Series 1" });
  await expect(exam).toHaveCount(1);
  for (const label of ["Unlock", "Lock"]) {
    await exam.getByRole("combobox").selectOption("lock");
    await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(exam.getByRole("combobox").getByRole("option", { name: label, exact: true })).toHaveCount(1);
  }
  await page.goto(base + "schemes");
  await page
    .getByRole("combobox", { name: "Actions for QA Curriculum · v1", exact: true })
    .selectOption("edit");
  await dialog
    .getByRole("textbox", { name: /^Pass criteria/ })
    .fill('{"internal":0,"external":0,"aggregate":49}');
  await dialog.getByRole("button", { name: "Confirm changes" }).click();
  await expect(dialog).toHaveCount(0);
  const revised = await data(page, "/api/admin/schemes?q=QA%20Curriculum");
  expect(revised.items.map((s: { version: number }) => s.version).sort()).toEqual([1, 2]);
  const frozen = await data(page, `/api/admin/offerings?classId=${cls._id}`);
  expect(frozen.items.map((o: { policy: { version: number } }) => o.policy.version)).toEqual([1, 1]);
  const branding = await data(page, "/api/admin/settings");
  await page.goto(base + "settings");
  await page.getByLabel("Institution name", { exact: true }).fill("QA Institution");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.locator(".workspace-foot")).toContainText("QA Institution");
  await page.getByLabel("Institution name", { exact: true }).fill(branding.institutionName);
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.locator(".workspace-foot")).toContainText(branding.institutionName);
});
