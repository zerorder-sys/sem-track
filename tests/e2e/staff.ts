import { expect, type Page } from "@playwright/test";

export async function staffBase(page: Page) {
  await expect(page).toHaveURL(/\/w\/[a-f0-9]{32}\/dashboard$/);
  return new URL(".", page.url()).pathname;
}
