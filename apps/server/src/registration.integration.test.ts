import { createPool } from '@acme/db';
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

test('email registration enforces the profile name rule before creating the account', async () => {
  const { register } = registration();
  for (const name of ['   ', 'a'.repeat(101), 'A\0lex']) {
    const result = await register(name);
    expect(result.statusCode).toBe(400);
    expect(result.json().code).toBe('INVALID_NAME');
  }
  const valid = await register('  Alex  ');
  expect(valid.statusCode).toBe(200);
  expect(valid.json().user.name).toBe('Alex');
});

test('competing registrations persist one account without exposing database errors', async () => {
  const { register, email } = registration();
  const responses = await Promise.all([register('Ana'), register('Ben')]);
  expect(responses.some((response) => response.statusCode === 200)).toBe(true);
  for (const response of responses) {
    // A duplicate detected before insertion receives the generic success response.
    if (response.statusCode !== 200) {
      expect(response.statusCode).toBe(422);
      expect(response.json().code).toBe('FAILED_TO_CREATE_USER');
    }
    expect(response.body).not.toMatch(
      /unique|duplicate|constraint|insert into|23505|private-password/i,
    );
  }
  const pool = createPool(settings.DATABASE_URL);
  onTestFinished(() => pool.end());
  const users = await pool.query(
    'select u.name, a.provider_id from "user" u left join account a on a.user_id = u.id where u.email = $1',
    [email],
  );
  expect(users.rows).toHaveLength(1);
  expect(['Ana', 'Ben']).toContain(users.rows[0].name);
  expect(users.rows[0].provider_id).toBe('credential');
});
