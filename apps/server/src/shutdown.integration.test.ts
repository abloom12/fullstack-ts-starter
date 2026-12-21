import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { request } from 'node:http';
import { createServer } from 'node:net';

import { expect, test } from 'vitest';

test('SIGTERM lets a pending sign-in query PostgreSQL before the server exits', async () => {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const address = socket.address();
  if (!address || typeof address === 'string') throw new Error('No port');
  await socket[Symbol.asyncDispose]();
  const child = spawn(process.execPath, ['--env-file=.env', 'src/index.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      LOG_LEVEL: 'info',
      HOST: '127.0.0.1',
      PORT: String(address.port),
    },
  });
  const exited = once(child, 'exit');
  try {
    await Promise.race([once(child.stdout, 'data'), exited]);
    const login = request({
      host: '127.0.0.1',
      port: address.port,
      method: 'POST',
      path: '/api/auth/sign-in/email',
      headers: {
        connection: 'close',
        'content-type': 'application/json',
        expect: '100-continue',
      },
    });
    login.on('continue', () => {
      child.kill('SIGTERM');
      login.end(
        JSON.stringify({
          email: crypto.randomUUID() + '@example.com',
          password: 'private password',
        }),
      );
    });
    const [response] = await once(login, 'response');
    response.resume();
    expect(response.statusCode).toBe(401);
    expect(await exited).toEqual([0, null]);
  } finally {
    child.kill('SIGKILL');
  }
}, 15000);
