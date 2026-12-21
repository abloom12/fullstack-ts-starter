import { expect, test, vi } from 'vitest';

import { readSettings } from './config.ts';
import { createServer } from './server.ts';

test('a visitor can query API status without signing in', async () => {
  const server = createServer(async () => {});
  try {
    const response = await server.inject('/api/trpc/status');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      result: { data: { message: 'Connected to the API' } },
    });
  } finally {
    await server.close();
  }
});

test('database errors leave liveness intact and readiness details private', async () => {
  const server = createServer(async () => {
    throw new Error('sensitive diagnostics');
  });
  try {
    expect((await server.inject('/health/live')).statusCode).toBe(200);
    const response = await server.inject('/health/ready');
    expect(response.statusCode).toBe(503);
    expect(response.body).not.toContain('sensitive diagnostics');
  } finally {
    await server.close();
  }
});

test('API responses carry security headers and JSON requests are bounded', async () => {
  const server = createServer(async () => {});
  try {
    const status = await server.inject('/api/trpc/status');
    expect(status.headers['x-content-type-options']).toBe('nosniff');
    const response = await server.inject({
      method: 'POST',
      url: '/api/trpc/profile.update',
      payload: { name: 'x'.repeat(64 * 1024) },
    });
    expect(response.statusCode).toBe(413);
  } finally {
    await server.close();
  }
});

test('bursting the API limit leaves health checks and other clients available', async () => {
  const server = createServer(async () => {});
  try {
    const url = '/api/trpc/status';
    for (let n = 0; n < 120; n++) {
      expect((await server.inject(url)).statusCode).toBe(200);
    }
    const blocked = await server.inject({
      url,
      headers: { 'x-forwarded-for': '192.0.2.1' },
    });
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect((await server.inject('/health/ready')).statusCode).toBe(200);
    expect(
      (await server.inject({ url, remoteAddress: '192.0.2.1' })).statusCode,
    ).toBe(200);
  } finally {
    await server.close();
  }
});

test('correlates unexpected failures without disclosing secrets or request data', async () => {
  let logs = '';
  const fail = async (): Promise<never> => {
    throw new Error('private database message');
  };
  const origin = 'https://app.example.com';
  const server = createServer(
    fail,
    {
      origin,
      readViewer: fail,
      services: { profile: { get: fail, update: fail } },
      handler: async () => new Response('private auth error', { status: 500 }),
    },
    {
      logLevel: 'info',
      stream: {
        write(message: string) {
          logs += message;
        },
      },
    },
  );
  try {
    const request = {
      method: 'POST' as const,
      headers: {
        origin,
        'request-id': 'private id',
        authorization: 'Bearer private-auth',
        cookie: 'session=private-cookie',
      },
      payload: { name: 'private name' },
    };
    const response = await server.inject({
      ...request,
      url: '/api/trpc/profile.update?token=private-token',
    });
    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain('private');
    const reqId = response.headers['x-request-id'];
    expect(reqId).toBeTruthy();
    const auth = await server.inject({
      ...request,
      payload: { password: 'private password' },
      url: '/api/auth/reset-password/private-path',
    });
    expect(auth.headers['x-request-id']).not.toEqual(reqId);
    expect(auth.statusCode).toBe(500);
    expect(auth.body).not.toContain('private');
    expect(logs).not.toContain('private');
    const events = logs
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    expect(events).toContainEqual(
      expect.objectContaining({
        reqId,
        level: 50,
        code: 'INTERNAL_SERVER_ERROR',
      }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({
        reqId,
        statusCode: 500,
        durationMs: expect.any(Number),
      }),
    );
  } finally {
    await server.close();
  }
});

test('invalid server mode fails at startup and omission selects development', () => {
  process.loadEnvFile();
  vi.stubEnv('NODE_ENV', 'prod');
  try {
    expect(readSettings).toThrow(/^Invalid server settings: NODE_ENV$/);
    vi.stubEnv('NODE_ENV', undefined);
    expect(readSettings().NODE_ENV).toBe('development');
  } finally {
    vi.unstubAllEnvs();
  }
});
