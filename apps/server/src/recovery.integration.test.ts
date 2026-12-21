import { createAuth } from '@acme/auth';
import { createDatabase, createPool } from '@acme/db';
import { expect, test, vi } from 'vitest';

import { readSettings } from './config.ts';

test('a mobile reset link changes the password once, only after validation', async ({
  onTestFinished,
}) => {
  process.loadEnvFile();
  const settings = readSettings();
  const pool = createPool(settings.DATABASE_URL);
  const origin = settings.BETTER_AUTH_URL;
  const mobileAPI = 'https://mobile.example.com';
  const email = crypto.randomUUID() + '@example.com';
  const messages: string[] = [];
  const auth = createAuth({
    baseURL: origin,
    mobileAPI,
    secret: settings.BETTER_AUTH_SECRET,
    database: createDatabase(pool),
    async sendMail({ text }) {
      messages.push(text);
    },
  });
  onTestFinished(async () => {
    await auth.drain();
    await pool.end();
  });
  const post = (route: string, payload: object) =>
    auth.handler(
      new Request(origin + '/api/auth/' + route, {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    );
  const followLink = async (host = origin) => {
    await auth.drain();
    const link = messages.pop()?.match(/https?:\/\/[^\s\]]+/)?.[0];
    expect(link).toMatch(host + '/api/auth/');
    const response = await auth.handler(new Request(link!));
    expect(response.status).toBe(302);
    return new URL(response.headers.get('location')!, origin);
  };

  const password = 'original-password';
  const signIn = (password: string) =>
    post('sign-in/email', { email, password });
  expect(
    (await post('sign-up/email', { name: 'Lee', email, password })).ok,
  ).toBe(true);
  await followLink();
  const redirectTo = 'acme://reset-password';
  const request = (email: string) =>
    post('request-password-reset', { email, redirectTo });
  const invalid = await auth.handler(
    new Request(
      origin +
        '/api/auth/reset-password/broken?callbackURL=' +
        encodeURIComponent(redirectTo),
    ),
  );
  expect(invalid.headers.get('location')).toBe(
    redirectTo + '?error=INVALID_TOKEN',
  );
  const unknown = await request(crypto.randomUUID() + '@example.com');
  expect(unknown.status).toBe(200);
  await auth.drain();
  expect(messages).toHaveLength(0);
  const known = await request(email);
  expect(known.status).toBe(200);
  expect(await known.json()).toEqual(await unknown.json());
  const redirect = await followLink(mobileAPI);
  expect(redirect.href).toMatch(/^acme:\/\/reset-password\?token=.+/);
  const token = redirect.searchParams.get('token');
  const reset = (newPassword: string) =>
    post('reset-password', { token, newPassword });
  expect((await reset('short')).status).toBe(400);
  const login = await signIn(password);
  expect(login.ok).toBe(true);
  const session = new Headers({
    cookie: login.headers.get('set-cookie')!.split(';')[0]!,
  });
  expect(await auth.readViewer(session)).toMatchObject({ email });
  expect((await reset('replacement-password')).ok).toBe(true);
  expect((await reset(password)).status).toBe(400);
  expect((await signIn(password)).status).toBe(401);
  expect((await signIn('replacement-password')).ok).toBe(true);
  expect(await auth.readViewer(session)).toBeNull();

  await request(email);
  await auth.drain();
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(Date.now() + 61 * 60 * 1000);
    expect((await followLink(mobileAPI)).href).toBe(
      redirectTo + '?error=INVALID_TOKEN',
    );
  } finally {
    vi.useRealTimers();
  }
});
