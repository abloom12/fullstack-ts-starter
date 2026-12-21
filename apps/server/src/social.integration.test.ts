import { generateKeyPairSync, sign } from 'node:crypto';

import { createAuth } from '@acme/auth';
import { createProfileService } from '@acme/core';
import { createDatabase, createPool, createProfileStore } from '@acme/db';
import { afterEach, onTestFinished, expect, test, vi } from 'vitest';

import { readSettings } from './config.ts';
import { createServer } from './server.ts';

process.loadEnvFile();
const origin = 'https://app.example.com';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function start(providers: string[]) {
  for (const name of ['google', 'github']) {
    const enabled = providers.includes(name);
    vi.stubEnv(name.toUpperCase() + '_CLIENT_ID', enabled ? name : undefined);
    vi.stubEnv(
      name.toUpperCase() + '_CLIENT_SECRET',
      enabled ? 'secret' : undefined,
    );
  }
  const settings = readSettings();
  const pool = createPool(settings.DATABASE_URL);
  const database = createDatabase(pool);
  const auth = createAuth({
    baseURL: origin,
    testMode: true,
    secret: settings.BETTER_AUTH_SECRET,
    socialProviders: settings.socialProviders,
    database,
    async sendMail() {},
  });
  const server = createServer(async () => {}, {
    origin,
    ...auth,
    services: { profile: createProfileService(createProfileStore(database)) },
  });
  server.addHook('onClose', () => pool.end());
  onTestFinished(() => server.close());
  return server;
}

test.each(
  [[], ['google'], ['github'], ['google', 'github']].map((providers) => ({
    providers,
  })),
)(
  'sign-in offers only the configured providers $providers',
  async ({ providers }) => {
    const server = start(providers);
    const status = await server.inject('/api/trpc/status');
    expect(status.json().result.data).toEqual({
      message: 'Connected to the API',
      providers,
    });
    for (const provider of ['google', 'github']) {
      const login = await server.inject({
        method: 'POST',
        url: '/api/auth/sign-in/social',
        headers: { origin },
        payload: { provider, callbackURL: '/home' },
      });
      if (providers.includes(provider)) {
        expect(login.statusCode).toBe(200);
        const url = new URL(login.json().url);
        expect(url.searchParams.get('redirect_uri')).toBe(
          origin + '/api/auth/callback/' + provider,
        );
        expect(url.searchParams.get('client_id')).toBe(provider);
        expect(login.body).not.toContain('secret');
      } else expect(login.statusCode).toBe(404);
    }
  },
);

test('incomplete credentials fail at startup without leaking values', () => {
  vi.stubEnv('GOOGLE_CLIENT_ID', undefined);
  vi.stubEnv('GOOGLE_CLIENT_SECRET', 'sensitive');
  vi.stubEnv('GITHUB_CLIENT_ID', 'sensitive');
  vi.stubEnv('GITHUB_CLIENT_SECRET', undefined);
  expect(readSettings).toThrow(
    /^Invalid server settings: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET$/,
  );
});

function cookies(response: { cookies: { name: string; value: string }[] }) {
  return response.cookies
    .map(({ name, value }) => name + '=' + value)
    .join('; ');
}

test('missing state returns to sign-in without a session', async () => {
  const server = start(['google']);
  const result = await server.inject('/api/auth/callback/google?code=invalid');
  expect(result.statusCode).toBe(302);
  const destination = new URL(result.headers.location!);
  expect(destination.origin + destination.pathname).toBe(origin + '/sign-in');
  expect(destination.searchParams.has('error')).toBe(true);
  expect(
    (
      await server.inject({
        url: '/api/trpc/viewer',
        headers: { cookie: cookies(result) },
      })
    ).statusCode,
  ).toBe(401);
});

test.each([
  { callbackURL: 'https://other.example.com/home' },
  { errorCallbackURL: 'other://sign-in' },
  { newUserCallbackURL: '//other.example.com' },
])('rejects foreign return links %j', async (links) => {
  const server = start(['google']);
  const result = await server.inject({
    method: 'POST',
    url: '/api/auth/sign-in/social',
    headers: { origin },
    payload: { provider: 'google', callbackURL: '/home', ...links },
  });
  expect(result.statusCode).toBe(403);
});

async function authorize(provider: string, mobile: boolean) {
  const server = start([provider]);
  const login = await server.inject({
    method: 'POST',
    url: '/api/auth/sign-in/social',
    headers: mobile ? { 'expo-origin': 'acme://' } : { origin },
    payload: {
      provider,
      callbackURL: mobile ? 'acme://' : '/home',
      errorCallbackURL: mobile ? 'acme://' : '/sign-in',
    },
  });
  expect(login.statusCode).toBe(200);
  const url = new URL(login.json().url);
  const state = url.searchParams.get('state')!;
  const browser = mobile
    ? await server.inject({
        url: '/api/auth/expo-authorization-proxy',
        query: { authorizationURL: url.toString() },
      })
    : login;
  if (mobile) expect(browser.headers.location).toBe(url.toString());
  const callback = (query: Record<string, string>) =>
    server.inject({
      url: '/api/auth/callback/' + provider,
      headers: { cookie: cookies(browser) },
      query: { state, ...query },
    });
  return { server, callback };
}

test.each([false, true])(
  'denied consent stays signed out (mobile %s)',
  async (mobile) => {
    const { server, callback } = await authorize('google', mobile);
    const result = await callback({ error: 'access_denied' });
    expect(result.statusCode).toBe(302);
    const next = new URL(result.headers.location!, origin);
    expect(
      next.href.startsWith(mobile ? 'acme://?' : origin + '/sign-in?'),
    ).toBe(true);
    expect(next.searchParams.get('error')).toBe('access_denied');
    expect(
      (
        await server.inject({
          url: '/api/trpc/viewer',
          headers: { cookie: cookies(result) },
        })
      ).statusCode,
    ).toBe(401);
  },
);

// Simulate only the provider endpoints. Better Auth still owns state,
// token exchange, account creation and session cookies.
function googleToken(email: string, id: string) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const claims = {
    iss: 'https://accounts.google.com',
    aud: 'google',
    sub: id,
    iat: now,
    exp: now + 3600,
    email,
    email_verified: true,
    name: 'Alex',
  };
  const data = [header, claims]
    .map((value) => Buffer.from(JSON.stringify(value)).toString('base64url'))
    .join('.');
  return (
    data +
    '.' +
    sign('sha256', Buffer.from(data), privateKey).toString('base64url')
  );
}

test.each([
  ['github', false],
  ['github', true],
  ['google', false],
  ['google', true],
] as const)(
  'the %s callback grants access to the signed-in account (mobile %s)',
  async (provider, mobile) => {
    const { server, callback } = await authorize(provider, mobile);
    const email = crypto.randomUUID() + '@example.com';
    const id = crypto.randomUUID();
    vi.stubGlobal('fetch', async (url: string) => {
      switch (String(url)) {
        case 'https://oauth2.googleapis.com/token':
          return Response.json({
            access_token: 'access',
            token_type: 'Bearer',
            id_token: googleToken(email, id),
            expires_in: 3600,
          });
        case 'https://github.com/login/oauth/access_token':
          return Response.json({
            access_token: 'access',
            token_type: 'bearer',
            scope: 'user:email',
          });
        case 'https://api.github.com/user':
          return Response.json({ id, name: 'Alex', email });
        case 'https://api.github.com/user/emails':
          return Response.json([{ email, primary: true, verified: true }]);
        default:
          throw new Error('Unexpected endpoint');
      }
    });
    const result = await callback({ code: 'approved' });
    expect(result.statusCode).toBe(302);
    const next = new URL(result.headers.location!, origin);
    expect(next.href.split('?')[0]).toBe(mobile ? 'acme://' : origin + '/home');
    const cookie = mobile
      ? next.searchParams.get('cookie')!.match(/[^, ]*session_token=[^;]+/)![0]
      : cookies(result);
    const viewer = await server.inject({
      url: '/api/trpc/viewer',
      headers: { cookie },
    });
    expect(viewer.json().result.data.email).toBe(email);
    const reused = await callback({ code: 'approved' });
    expect(reused.headers.location).toContain('error=');
    expect(cookies(reused)).not.toContain('session_token');
  },
);
