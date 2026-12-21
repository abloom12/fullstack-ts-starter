import { expect, test } from '@playwright/test';

import { verifiedAccount } from './account';

test('a profile edit survives reload and an invalid edit leaves the saved name intact', async ({
  page,
  request,
}) => {
  const credentials = await verifiedAccount(request);
  await page.request.post('/api/auth/sign-in/email', { data: credentials });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/home');
  const edit = page.getByRole('link', { name: 'Edit profile' });
  await expect(edit).toBeVisible();
  await edit.click();
  const name = page.getByLabel('Name');
  const save = page.getByRole('button', { name: 'Save changes' });
  await expect(page.getByText(credentials.email)).toBeVisible();
  await expect(name).toHaveValue('Alex');
  await name.fill('  Alex Morgan  ');
  await save.click();
  await expect(page.getByText('Profile saved.')).toBeVisible();
  await page.reload();
  await expect(name).toHaveValue('Alex Morgan');
  await name.fill('  ');
  await save.click();
  await expect(name).toHaveAccessibleDescription('Enter your name.');
  await page.reload();
  await expect(name).toHaveValue('Alex Morgan');
  await page.getByRole('link', { name: 'Back to home' }).click();
  await expect(
    page.getByRole('heading', { name: 'Welcome, Alex Morgan' }),
  ).toBeVisible();
});
