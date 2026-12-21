import { expect, test } from '@playwright/test';

test('a visitor who cancels at GitHub can try again or use a password', async ({
  page,
}) => {
  await page.route('https://github.com/**', async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const callback = new URL(params.get('redirect_uri')!);
    callback.searchParams.set('state', params.get('state')!);
    callback.searchParams.set('error', 'access_denied');
    await route.fulfill({ status: 302, headers: { location: callback.href } });
  });
  await page.goto('/sign-in');
  const github = page.getByRole('button', { name: 'Continue with GitHub' });
  await expect(github).toBeVisible();
  await github.click();
  await expect(page.getByRole('alert')).toContainText(/try again/i);
  await expect(github).toBeEnabled();
  await expect(page.getByLabel('Password')).toBeVisible();
  expect((await page.request.get('/api/trpc/viewer')).status()).toBe(401);
});

test('sign-in hides unavailable providers and accepts older status responses', async ({
  page,
}) => {
  const status: { message: string; providers?: string[] } = {
    message: 'Ready',
  };
  await page.route('**/api/trpc/status*', (route) =>
    route.fulfill({ json: { result: { data: status } } }),
  );
  await page.goto('/sign-in');
  await expect(page.getByText('Ready')).toBeVisible();
  await expect(page.getByRole('button', { name: /Continue with/ })).toHaveCount(
    0,
  );
  await expect(page.getByLabel('Password')).toBeVisible();
  status.providers = ['google', 'future'];
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Continue with Google' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Continue with/ })).toHaveCount(
    1,
  );
});
