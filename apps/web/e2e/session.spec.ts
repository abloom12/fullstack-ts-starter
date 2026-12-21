import { expect, test } from '@playwright/test';

import { verifiedAccount } from './account';
import { apiURL } from './api';

test('the protected API accepts only an active session', async ({
  request,
}) => {
  const path = '/api/trpc/viewer';
  expect((await request.get(path)).status()).toBe(401);
  const credentials = await verifiedAccount(request);
  const response = await request.post('/api/auth/sign-in/email', {
    data: credentials,
  });
  expect(response.ok()).toBe(true);
  const { user } = await response.json();
  const { cookies } = await request.storageState();
  const session = cookies.find((cookie) =>
    cookie.name.endsWith('session_token'),
  );
  expect(session?.httpOnly).toBe(true);
  expect(await (await request.get(path)).json()).toEqual({
    result: { data: { id: user.id, email: credentials.email, name: 'Alex' } },
  });
  expect(
    (
      await request.post('/api/auth/sign-out', {
        data: {},
        headers: { origin: new URL(response.url()).origin },
      })
    ).ok(),
  ).toBe(true);
  const replay = await request.get(path, {
    headers: { cookie: session!.name + '=' + session!.value },
  });
  expect(replay.status()).toBe(401);
});

test(
  'a visitor must sign in to reach home and stays signed in across reloads',
  { tag: '@deployment' },
  async ({ page, request }) => {
    const { email, password } = await verifiedAccount(request);
    await page.goto('/home');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await expect(page).toHaveURL(/\/sign-in/);
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password').fill(password);
    const viewer = page.waitForResponse('**/api/trpc/viewer*');
    await page.getByRole('button', { name: 'Sign in' }).click();
    expect((await viewer).status()).toBe(200);
    await expect(page).toHaveURL('/home');
    await expect(page.getByText(email)).toBeVisible();
    await page.reload();
    await expect(page.getByText(email)).toBeVisible();
  },
);

test('signing out removes private information and prevents returning to home', async ({
  page,
  request,
}) => {
  const credentials = await verifiedAccount(request);
  await page.request.post('/api/auth/sign-in/email', { data: credentials });
  await page.goto('/home');
  await expect(page.getByText(credentials.email)).toBeVisible();
  // Let protected requests finish after sign-out but before the next page loads.
  await page.route('**/sign-in?reason=signed-out', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.continue();
  });
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('You have signed out.')).toBeVisible();
  await expect(page.getByText(credentials.email)).toHaveCount(0);
  await page.goto('/home');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('returning to the tab during sign-out preserves the confirmation', async ({
  page,
  request,
}) => {
  const credentials = await verifiedAccount(request);
  await page.request.post('/api/auth/sign-in/email', { data: credentials });
  await page.goto('/home');
  const email = page.getByText(credentials.email);
  await expect(email).toBeVisible();

  // Revoke the session on the server but hold the response until the tab
  // has refreshed its session. Headless Chromium keeps the tab visible.
  await page.route('**/api/auth/sign-out', async (route) => {
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    const refresh = page.waitForResponse('**/api/auth/get-session*');
    await page.evaluate(() =>
      document.dispatchEvent(new Event('visibilitychange')),
    );
    await (await refresh).finished();
    await expect(email).toHaveCount(0);
    await expect(page.getByText('Signing out…')).toBeVisible();
    await route.fulfill({ response });
  });
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByText('You have signed out.')).toBeVisible();
  await expect(email).toHaveCount(0);
  await page.goto('/home');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(email).toHaveCount(0);
});

test('a failed sign-out lets the user retry without claiming success', async ({
  page,
  request,
}) => {
  const credentials = await verifiedAccount(request);
  await page.request.post('/api/auth/sign-in/email', { data: credentials });
  await page.goto('/home');
  await expect(page.getByText(credentials.email)).toBeVisible();
  await page.route(
    '**/api/auth/sign-out',
    (route) => route.fulfill({ status: 503, json: {} }),
    { times: 1 },
  );
  const signOut = page.getByRole('button', { name: 'Sign out' });
  await signOut.click();
  await expect(page.getByRole('alert')).toHaveText(
    'Could not sign out. Please try again.',
  );
  await expect(page.getByText('You have signed out.')).toHaveCount(0);
  await signOut.click();
  await expect(page.getByText('You have signed out.')).toBeVisible();
});

test('a user can correct a wrong password on a narrow dark screen', async ({
  page,
  request,
}) => {
  const { email, password } = await verifiedAccount(request);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const link = page.getByRole('link', { name: 'Sign in' });
  await expect(link).toBeVisible();
  await link.click();
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill('incorrect');
  const submit = page.getByRole('button', { name: 'Sign in' });
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText(
    'Incorrect email address or password.',
  );
  await page.getByLabel('Password').fill(password);
  await submit.click();
  await expect(page.getByText(email)).toBeVisible();
});

test('if the session ends during navigation, the protected request returns the user to sign-in', async ({
  page,
  request,
  baseURL,
}) => {
  const credentials = await verifiedAccount(request);
  await page.request.post('/api/auth/sign-in/email', { data: credentials });
  await page.route('**/api/trpc/viewer*', async (route) => {
    const response = await page.request.post('/api/auth/sign-out', {
      data: {},
      headers: { origin: baseURL! },
    });
    expect(response.ok()).toBe(true);
    await route.continue();
  });
  await page.goto('/home');
  await expect(page.getByRole('alert')).toContainText('Sign in again');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByText(credentials.email)).toHaveCount(0);
});

test('the user can retry a temporary session or home outage without signing in again', async ({
  page,
  request,
}) => {
  const credentials = await verifiedAccount(request);
  await page.request.post('/api/auth/sign-in/email', { data: credentials });
  for (const path of ['auth/get-session', 'trpc/viewer']) {
    await page.route(
      '**/api/' + path + '*',
      (route) => route.fulfill({ status: 503, json: {} }),
      { times: 1 },
    );
  }
  await page.goto('/home');
  const retry = page.getByRole('button', { name: 'Retry' });
  await expect(page.getByRole('alert')).toContainText('check your session');
  await retry.click();
  await expect(page.getByRole('alert')).toContainText('load your account');
  await retry.click();
  await expect(page.getByText(credentials.email)).toBeVisible();
});

test('an open home page clears account details when the session expires', async ({
  page,
  request,
}) => {
  const credentials = await verifiedAccount(request);
  await page.request.post('/api/auth/sign-in/email', { data: credentials });
  await page.clock.install();
  const response = page.waitForResponse('**/api/auth/get-session*');
  await page.goto('/home');
  const { session } = await (await response).json();
  await expect(page.getByText(credentials.email)).toBeVisible();
  await page.context().clearCookies();
  await page.clock.fastForward(
    Date.parse(session.expiresAt) - Date.now() + 2000,
  );
  await expect(page.getByRole('alert')).toContainText('Sign in again');
  await expect(page.getByText(credentials.email)).toHaveCount(0);
});

test('mobile sign-out invalidates only that session', async ({
  request,
  page,
}) => {
  const credentials = await verifiedAccount(request);
  await page.request.post('/api/auth/sign-in/email', { data: credentials });
  await page.goto('/home');
  await expect(page.getByText(credentials.email)).toBeVisible();

  const headers = { 'expo-origin': 'acme://' };
  const signIn = await request.post(apiURL + '/api/auth/sign-in/email', {
    headers,
    data: credentials,
  });
  expect(signIn.ok()).toBe(true);
  const session = (await request.storageState()).cookies.find((cookie) =>
    cookie.name.endsWith('session_token'),
  )!;
  const mobileViewer = () =>
    request.get(apiURL + '/api/trpc/viewer', {
      headers: {
        origin: 'acme://',
        cookie: session.name + '=' + session.value,
      },
    });
  expect(await (await mobileViewer()).json()).toMatchObject({
    result: { data: { email: credentials.email } },
  });
  const signOut = await request.post(apiURL + '/api/auth/sign-out', {
    headers,
    data: {},
  });
  expect(signOut.ok()).toBe(true);
  expect((await mobileViewer()).status()).toBe(401);
  await page.reload();
  await expect(page.getByText(credentials.email)).toBeVisible();
});
