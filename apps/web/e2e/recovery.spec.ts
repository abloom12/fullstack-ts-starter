import { expect, test } from '@playwright/test';

import { emailLink, verifiedAccount } from './account';

test('a visitor can recover access with a single-use emailed link', async ({
  page,
  request,
}) => {
  const { email, password } = await verifiedAccount(request);
  await page.goto('/sign-in');
  const forgot = page.getByRole('link', { name: 'Forgot password?' });
  await expect(forgot).toBeVisible();
  await forgot.click();
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByText(/If an account exists/)).toBeVisible();
  const link = await emailLink(request, email, 2, 'Reset your password');
  await page.goto(link);
  const field = page.getByLabel('New password');
  await field.fill('short');
  const save = page.getByRole('button', { name: 'Save new password' });
  await save.click();
  await expect(page.getByRole('alert')).toHaveText(
    'Use at least 8 characters.',
  );
  await field.fill('replacement-password');
  await save.click();
  await expect(
    page.getByRole('heading', { name: 'Password changed' }),
  ).toBeVisible();
  await expect(page).toHaveURL('/reset-password');
  await page.getByRole('link', { name: 'Sign in' }).click();
  await page.getByLabel('Email address').fill(email);
  const signIn = page.getByRole('button', { name: 'Sign in' });
  await page.getByLabel('Password').fill(password);
  await signIn.click();
  await expect(page.getByRole('alert')).toContainText(
    'Incorrect email address or password',
  );
  await page.getByLabel('Password').fill('replacement-password');
  await signIn.click();
  await expect(page.getByText(email)).toBeVisible();
  await page.goto(link);
  await expect(page.getByRole('alert')).toContainText('invalid or expired');
  await expect(
    page.getByRole('button', { name: 'Send reset link' }),
  ).toBeVisible();
});
