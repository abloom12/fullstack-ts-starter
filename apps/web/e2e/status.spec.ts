import { expect, test } from '@playwright/test';

test('a visitor sees the live API status', async ({ page }) => {
  const reply = page.waitForResponse('**/api/trpc/status*');
  await page.goto('/');
  expect((await reply).status()).toBe(200);
  await expect(page.getByRole('status')).toHaveText('Connected to the API');
});
