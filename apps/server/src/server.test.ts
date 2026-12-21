import { expect, test } from 'vitest';

import { createServer } from './server.ts';

test('a visitor can query API status without signing in', async () => {
  const server = createServer();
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
