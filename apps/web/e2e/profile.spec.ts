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

test('switching accounts in a second tab discards the previous profile and draft', async ({
  page,
  context,
  request,
}) => {
  const alice = await verifiedAccount(request);
  const bob = await verifiedAccount(request);
  await page.request.post('/api/auth/sign-in/email', { data: alice });
  await page.goto('/profile');
  await expect(page.getByText(alice.email)).toBeVisible();
  const name = page.getByLabel('Name');
  await name.fill('Private draft');

  const other = await context.newPage();
  await other.goto('/sign-in');
  await other.getByLabel('Email address').fill(bob.email);
  await other.getByLabel('Password').fill(bob.password);
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(other.getByText(bob.email)).toBeVisible();

  // Headless Chromium keeps both tabs visible.
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange')),
  );
  await expect(page.getByText(bob.email)).toBeVisible();
  await expect(page.getByText(alice.email)).toHaveCount(0);
  await expect(name).toHaveValue('Alex');
});

test('a stale draft cannot be saved after a cookie changes before session refresh', async ({
  page,
  request,
}) => {
  const alice = await verifiedAccount(request);
  const bob = await verifiedAccount(request);
  await page.request.post('/api/auth/sign-in/email', { data: alice });
  await page.goto('/profile');
  await expect(page.getByText(alice.email)).toBeVisible();
  const name = page.getByLabel('Name');
  await name.fill('Private draft');

  const login = await page.request.post('/api/auth/sign-in/email', {
    data: bob,
    headers: { origin: new URL(page.url()).origin },
  });
  expect(login.ok()).toBe(true);
  const result = page.waitForResponse('**/api/trpc/profile.update*');
  await page.getByRole('button', { name: 'Save changes' }).click();
  expect((await result).status()).toBe(401);
  await expect(page.getByText(bob.email)).toBeVisible();
  await expect(name).toHaveValue('Alex');
});
