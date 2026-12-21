import { createAuth } from '@acme/auth';
import { createProfileService } from '@acme/core';
import { createProfileStore, createDatabase, createPool } from '@acme/db';
import { expect, onTestFinished, test } from 'vitest';

import { readSettings } from './config.ts';
import { createServer } from './server.ts';

function profileServer() {
  process.loadEnvFile();
  const settings = readSettings();
  const pool = createPool(settings.DATABASE_URL);
  const database = createDatabase(pool);
  const origin = settings.BETTER_AUTH_URL;
  const mail = new Map<string, string>();
  const auth = createAuth({
    baseURL: origin,
    testMode: true,
    secret: settings.BETTER_AUTH_SECRET,
    database,
    async sendMail({ to, text }) {
      mail.set(to, text);
    },
  });
  const server = createServer(async () => {}, {
    origin,
    ...auth,
    services: { profile: createProfileService(createProfileStore(database)) },
  });
  async function register(name: string) {
    const email = crypto.randomUUID() + '@example.com';

    const signup = await server.inject({
      method: 'POST',
      url: '/api/auth/sign-up/email',
      headers: { origin },
      payload: { email, password: 'test-password', name },
    });
    expect(signup.statusCode).toBe(200);
    await auth.drain();
    const url = mail.get(email)?.match(/https?:\/\/[^\s\]]+/)?.[0];
    expect(url).toBeDefined();
    expect((await server.inject(url!)).statusCode).toBe(302);
    return signIn(email, origin);
  }
  async function signIn(email: string, origin: string) {
    const login = await server.inject({
      method: 'POST',
      url: '/api/auth/sign-in/email',
      headers: { origin },
      payload: { email, password: 'test-password' },
    });
    expect(login.statusCode).toBe(200);
    const cookie = login.cookies
      .map(({ name, value }) => name + '=' + value)
      .join('; ');
    return { id: login.json().user.id, email, headers: { origin, cookie } };
  }

  onTestFinished(async () => {
    await server.close();
    await auth.drain();
    await pool.end();
  });
  return { server, register, signIn };
}

test('the original mobile profile contract shares edits with a separate web session', async () => {
  const { server, register, signIn } = profileServer();
  const { email, headers: web } = await register('Ana');
  const { headers: mobile } = await signIn(email, 'acme://');
  expect(mobile.cookie).not.toBe(web.cookie);

  // Keep the installed client's wire format independent of current router types.
  const read = (headers: typeof web) =>
    server.inject({
      method: 'GET',
      url: '/api/trpc/profile.get',
      headers,
    });
  const save = (headers: typeof web, name: string) =>
    server.inject({
      method: 'POST',
      url: '/api/trpc/profile.update',
      headers,
      payload: { name },
    });
  const fromWeb = { result: { data: { name: 'Ana Lane', email } } };
  expect((await save(web, 'Ana Lane')).statusCode).toBe(200);
  expect((await read(mobile)).json()).toMatchObject(fromWeb);
  const fromMobile = { result: { data: { name: 'Ana Park', email } } };
  expect((await save(mobile, 'Ana Park')).json()).toMatchObject(fromMobile);
  expect((await read(web)).json()).toMatchObject(fromMobile);
  expect((await save(mobile, '   ')).statusCode).toBe(400);
  expect((await read(web)).json()).toMatchObject(fromMobile);
});

test('a signed-in user cannot read or change another profile', async () => {
  const { server, register } = profileServer();
  const path = '/api/trpc/profile.get';
  expect((await server.inject(path)).statusCode).toBe(401);
  const ana = await register('Ana');
  const ben = await register('Ben');
  const native = { cookie: ben.headers.cookie, origin: 'acme://' };
  const alternate = await server.inject({
    method: 'POST',
    url: '/api/auth/update-user',
    headers: ben.headers,
    payload: { name: '   ' },
  });
  expect(alternate.statusCode).toBe(404);
  const update = (
    payload: object,
    headers: Record<string, string> = ben.headers,
  ) =>
    server.inject({
      method: 'POST',
      url: '/api/trpc/profile.update',
      headers,
      payload,
    });
  const edit = { name: 'Mobile' };
  expect((await update(edit, native)).statusCode).toBe(200);
  for (const headers of [
    { cookie: native.cookie },
    { ...native, origin: 'https://foreign.example.com' },
    { ...native, origin: 'null' },
  ]) {
    expect((await update({ name: 'Forged' }, headers)).statusCode).toBe(403);
  }
  const logout = await server.inject({
    method: 'POST',
    url: '/api/auth/sign-out',
    headers: {
      ...native,
      origin: 'https://foreign.example.com',
      'expo-origin': 'acme://',
    },
    payload: {},
  });
  expect(logout.statusCode).toBe(403);
  expect((await update({ name: '   ' })).statusCode).toBe(400);
  expect((await update({ name: 'Forged', id: ana.id })).statusCode).toBe(400);
  const forged = await server.inject({
    url: path,
    headers: ben.headers,
    query: { input: JSON.stringify({ id: ana.id }) },
  });
  expect(forged.json().result.data).toEqual({
    name: 'Mobile',
    email: ben.email,
  });
  expect((await update({ name: ' Ben Smith ' })).json().result.data).toEqual({
    name: 'Ben Smith',
    email: ben.email,
  });
  for (const [user, name] of [
    [ana, 'Ana'],
    [ben, 'Ben Smith'],
  ] as const) {
    const response = await server.inject({
      url: path,
      headers: user.headers,
    });
    expect(response.json().result.data).toEqual({ name, email: user.email });
  }
});

test('auth throttles sign-in attempts by client address despite spoofed forwarding headers', async () => {
  process.loadEnvFile();
  const settings = readSettings();
  const pool = createPool(settings.DATABASE_URL);
  const database = createDatabase(pool);
  const origin = settings.BETTER_AUTH_URL;
  const auth = createAuth({
    baseURL: origin,
    secret: settings.BETTER_AUTH_SECRET,
    database,
    async sendMail() {},
  });
  const server = createServer(
    async () => {},
    {
      origin,
      ...auth,
      services: { profile: createProfileService(createProfileStore(database)) },
    },
    { trustedProxies: ['192.0.2.4', '192.0.2.5'] },
  );
  const attempt = (remoteAddress: string, forwarded = '192.0.2.100') =>
    server.inject({
      method: 'POST',
      url: '/api/auth/sign-in/email',
      remoteAddress,
      headers: { origin, 'x-forwarded-for': forwarded },
      payload: {},
    });
  try {
    for (let n = 0; n < 3; n++) {
      expect((await attempt('192.0.2.2')).statusCode).toBe(400);
    }
    expect((await attempt('192.0.2.2', '192.0.2.99')).statusCode).toBe(429);
    expect((await attempt('192.0.2.3')).statusCode).toBe(400);
    expect(
      (await attempt('192.0.2.5', '192.0.2.2, 192.0.2.4')).statusCode,
    ).toBe(429);
    expect(
      (await attempt('192.0.2.5', '192.0.2.3, 192.0.2.4')).statusCode,
    ).toBe(400);
  } finally {
    await server.close();
    await pool.end();
  }
});
