import { expect, type Page } from "@playwright/test";

export async function answerLoginCaptcha(page: Page) {
  const question = page.getByTestId("captcha-question");
  await expect(question).toContainText(/\d+\s*\+\s*\d+/);
  const text = (await question.textContent()) ?? "",
    values = text.match(/\d+/g)?.map(Number) ?? [];
  if (values.length !== 2) throw new Error("The login verification question was unavailable");
  await page.getByLabel("Verification answer", { exact: true }).fill(String(values[0] + values[1]));
}
