import { expect, test } from 'vitest';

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
