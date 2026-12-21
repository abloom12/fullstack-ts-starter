import { expect, test, type APIRequestContext } from '@playwright/test';

async function verificationLink(
  request: APIRequestContext,
  email: string,
  count = 1,
) {
  const mailpit = 'http://127.0.0.1:' + (process.env.MAILPIT_UI_PORT ?? '8025');
  const search = async () => {
    const response = await request.get(mailpit + '/api/v1/search', {
      params: { query: 'to:' + email },
    });
    const { messages } = await response.json();
    return messages.length >= count ? (messages[0]?.ID as string) : undefined;
  };
  await expect.poll(search).toBeTruthy();
  const message = await request.get(
    mailpit + '/api/v1/message/' + (await search()),
  );
  const { Text, HTML } = await message.json();
  expect(HTML).toContain('Verify your email');
  return Text.match(/https?:\/\/[^\s\]]+/)[0] as string;
}

test('verification unlocks the registered account', async ({
  page,
  request,
}) => {
  const email = `signup-${crypto.randomUUID()}@example.com`;
  const credentials = { email, password: 'test-passphrase' };
  await page.goto('/');
  await page.getByLabel('Name').fill('Alex');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(credentials.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(
    page.getByRole('heading', { name: 'Check your inbox' }),
  ).toBeVisible();
  const signIn = () =>
    request.post('/api/auth/sign-in/email', { data: credentials });
  expect((await signIn()).status()).toBe(403);

  const link = await verificationLink(request, email);
  await page.goto(link);
  await expect(
    page.getByRole('heading', { name: 'Email verified' }),
  ).toBeVisible();
  const session = await signIn();
  expect((await session.json()).user).toMatchObject({
    email,
    emailVerified: true,
  });
});

test('a damaged or expired link offers another verification email', async ({
  page,
  request,
}) => {
  const email = `resend-${crypto.randomUUID()}@example.com`;
  const response = await request.post('/api/auth/sign-up/email', {
    data: { email, name: 'Alex', password: 'another-passphrase' },
  });
  expect(response.ok()).toBe(true);
  await page.goto(
    '/api/auth/verify-email?token=damaged&callbackURL=%2Fverify-email',
  );
  await expect(
    page.getByRole('heading', { name: 'Request a new link' }),
  ).toBeVisible();
  await page.goto('/verify-email?error=TOKEN_EXPIRED');
  await expect(page.getByText(/expired/)).toBeVisible();
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Resend email' }).click();
  await expect(
    page.getByRole('heading', { name: 'Check your inbox' }),
  ).toBeVisible();
  await page.goto(await verificationLink(request, email, 2));
  await expect(
    page.getByRole('heading', { name: 'Email verified' }),
  ).toBeVisible();
});

test('invalid input and server failures leave the form usable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const submit = page.getByRole('button', { name: 'Create account' });
  await submit.click();
  await expect(page.getByText('Enter a valid email address.')).toBeVisible();
  await expect(page.getByText('Enter your name.')).toBeVisible();
  await expect(page.getByText('Use at least 8 characters.')).toBeVisible();
  await page.getByLabel('Name').fill('Alex');
  await page.getByLabel('Email address').fill('alex@example.com');
  await page.getByLabel('Password').fill('secure-password');
  await page.route('**/api/auth/sign-up/email', async (route) => {
    await expect(
      page.getByRole('button', { name: 'Creating account…' }),
    ).toBeDisabled();
    await route.fulfill({ status: 503, json: { message: 'Internal details' } });
  });
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('Please try again');
  await expect(page.getByLabel('Name')).toHaveValue('Alex');
  await expect(submit).toBeEnabled();
});

test('mobile verification returns to the app and unlocks the same browser account', async ({
  request,
}) => {
  const api = 'http://127.0.0.1:' + (process.env.E2E_SERVER_PORT ?? 4174);
  const email = `mobile-${crypto.randomUUID()}@example.com`;
  const credentials = { email, password: 'test-passphrase' };
  const callbackURL = 'acme://verify-email?verified=1';
  const registration = await request.post(api + '/api/auth/sign-up/email', {
    headers: { 'expo-origin': 'acme://' },
    data: { ...credentials, name: 'Alex', callbackURL },
  });
  expect(registration.status()).toBe(200);
  const { user } = await registration.json();
  const link = new URL(await verificationLink(request, email));
  expect(link.origin).toBe(api);
  const follow = async () => {
    const response = await request.get(link.href, { maxRedirects: 0 });
    expect(response.status()).toBe(302);
    return response.headers().location;
  };
  expect(await follow()).toBe(callbackURL);
  const session = await request.post('/api/auth/sign-in/email', {
    data: credentials,
  });
  expect((await session.json()).user).toMatchObject({
    id: user.id,
    email,
    emailVerified: true,
  });
  link.searchParams.set('token', 'damaged');
  expect(await follow()).toBe(callbackURL + '&error=INVALID_TOKEN');
});
