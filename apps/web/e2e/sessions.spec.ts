import { expect, test, type Route } from '@playwright/test';

import { verifiedAccount } from './account';

test('a user can inspect and revoke only their other device', async ({
  browser,
  page,
  request,
  baseURL,
}) => {
  const owner = await verifiedAccount(request);
  const stranger = await verifiedAccount(request);
  const other = await browser.newPage({ userAgent: 'Office tablet' });
  const signIn = '/api/auth/sign-in/email';
  const viewer = '/api/trpc/viewer';
  const login = await page.request.post(signIn, { data: owner });
  const second = await other.request.post(signIn, { data: owner });
  const foreign = await request.post(signIn, { data: stranger });
  const { token } = await second.json();
  await other.goto('/home');
  await expect(other.getByText(owner.email)).toBeVisible();

  const list = await request.get('/api/auth/list-sessions');
  expect(await list.json()).toEqual([
    expect.objectContaining({ token: (await foreign.json()).token }),
  ]);
  const attempt = await request.post('/api/auth/revoke-session', {
    headers: { origin: baseURL! },
    data: { token },
  });
  expect(attempt.ok()).toBe(true);
  expect((await other.request.get(viewer)).status()).toBe(200);

  await page.goto('/home');
  await page.getByRole('link', { name: 'Manage sessions' }).click();
  await expect(page.getByRole('listitem')).toHaveCount(2);
  await expect(page.getByText('Current session')).toBeVisible();
  await expect(page.getByText('Office tablet')).toBeVisible();
  for (const secret of [token, (await login.json()).token]) {
    await expect(page.locator('body')).not.toContainText(secret);
  }
  const revoke = page.getByRole('button', { name: /Revoke session/ });
  await revoke.click();
  const dialog = page.getByRole('alertdialog', { name: 'Revoke session?' });
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(revoke).toBeFocused();
  expect((await other.request.get(viewer)).status()).toBe(200);
  await revoke.click();
  await dialog.getByRole('button', { name: 'Revoke' }).click();
  await expect(page.getByText('Session revoked.')).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByText('Current session')).toBeVisible();

  expect((await other.request.get(viewer)).status()).toBe(401);
  await other.reload();
  await expect(other.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(other.getByText(owner.email)).toHaveCount(0);
  await other.close();
  expect((await page.request.get(viewer)).status()).toBe(200);
  expect((await request.get(viewer)).status()).toBe(200);
});

test('session management reports outages and detects a revoked local session', async ({
  page,
  request,
  baseURL,
}) => {
  const data = await verifiedAccount(request);
  await page.request.post('/api/auth/sign-in/email', { data });
  await request.post('/api/auth/sign-in/email', { data });
  await page.route(
    '**/api/auth/list-sessions',
    (route) => route.fulfill({ status: 503, json: {} }),
    { times: 1 },
  );
  await page.goto('/sessions');
  await expect(page.getByRole('alert')).toContainText('load sessions');
  await page.getByRole('button', { name: 'Retry' }).click();
  const revoke = page.getByRole('button', { name: /Revoke session/ });
  await page.route(
    '**/api/auth/revoke-session',
    async (route) => {
      await expect(page.getByText('Revoking session…')).toBeVisible();
      await expect(revoke).toBeDisabled();
      await route.fulfill({ json: { status: false } });
    },
    { times: 1 },
  );
  await revoke.click();
  await page.getByRole('button', { name: 'Revoke', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('revoke session');
  await page.route('**/api/auth/revoke-session', async (route) => {
    const result = await page.request.post('/api/auth/sign-out', {
      headers: { origin: baseURL! },
      data: {},
    });
    expect(result.ok()).toBe(true);
    await route.continue();
  });
  await revoke.click();
  await page.getByRole('button', { name: 'Revoke', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('a late device-list 401 cannot sign out the next account', async ({
  page,
  request,
}) => {
  const alice = await verifiedAccount(request);
  const bob = await verifiedAccount(request);
  const signIn = '/api/auth/sign-in/email';
  await page.request.post(signIn, { data: alice });
  let hold!: (route: Route) => void;
  const list = new Promise<Route>((resolve) => {
    hold = resolve;
  });
  await page.route('**/api/auth/list-sessions', hold, { times: 1 });
  await page.goto('/sessions');
  const pending = await list;
  const origin = new URL(page.url()).origin;
  // Revoke Alice in a separate request context so her 401 includes the real
  // cookie deletion headers, but only deliver them after Bob takes over.
  const cookie = (await pending.request().allHeaders()).cookie!;
  const logout = await request.post('/api/auth/sign-out', {
    headers: { origin, cookie },
    data: {},
  });
  expect(logout.ok()).toBe(true);
  const expired = await request.get('/api/auth/list-sessions', {
    headers: { cookie },
  });
  expect(expired.status()).toBe(401);

  await page.request.post(signIn, {
    data: bob,
    headers: {
      'user-agent': 'Bob browser',
      origin,
    },
  });
  await page.evaluate(() =>
    document.dispatchEvent(new Event('visibilitychange')),
  );
  const device = page.getByText('Bob browser');
  await expect(device).toBeVisible();

  await pending.fulfill({ response: expired });
  const response = await pending.request().response();
  await response?.finished();
  await page.getByRole('link', { name: 'Back to home' }).click();
  await expect(page.getByText(bob.email)).toBeVisible();
});

test('an older session prompts the user to sign in again', async ({
  page,
  request,
}) => {
  const data = await verifiedAccount(request);
  await page.request.post('/api/auth/sign-in/email', { data });
  await page.route('**/api/auth/list-sessions', (route) =>
    route.fulfill({
      status: 403,
      json: { code: 'SESSION_NOT_FRESH', message: 'Session is not fresh' },
    }),
  );
  await page.goto('/sessions');
  await expect(page.getByRole('alert')).toContainText('sign in again');
  await page.getByRole('link', { name: 'Back to home' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
});
