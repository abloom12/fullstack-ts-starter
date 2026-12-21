import { expect, onTestFinished, test } from 'vitest';

import { createApplication } from './application.ts';
import { readSettings } from './config.ts';

process.loadEnvFile();
const settings = readSettings();

function registration(
  sendMail: Parameters<typeof createApplication>[1] = async () => {},
) {
  const logs: string[] = [];
  const { server, drain } = createApplication(
    { ...settings, LOG_LEVEL: 'error' },
    sendMail,
    {
      write(line) {
        logs.push(line);
      },
    },
  );
  onTestFinished(() => server.close());
  const email = crypto.randomUUID() + '@example.com';
  const register = (name: string) =>
    server.inject({
      method: 'POST',
      url: '/api/auth/sign-up/email',
      headers: {
        origin: settings.BETTER_AUTH_URL,
        'x-request-id': 'private-id',
      },
      payload: { name, email, password: 'private-password' },
    });
  return { register, logs, email, drain };
}

test('mail delivery failure logs only a safe error and the originating request ID', async () => {
  const { register, logs, email, drain } = registration(async ({ text }) => {
    throw new Error('private transport error ' + text);
  });
  const response = await register('Alex');
  expect(response.statusCode).toBe(200);
  expect(response.body).not.toContain('private');
  await drain();
  expect(logs.join('')).not.toContain('private');
  expect(logs.join('')).not.toContain(email);
  expect(logs.join('')).not.toContain('token=');
  expect(logs.map((line) => JSON.parse(line))).toContainEqual(
    expect.objectContaining({
      level: 50,
      reqId: response.headers['x-request-id'],
      msg: 'Account email delivery failed',
    }),
  );
});
