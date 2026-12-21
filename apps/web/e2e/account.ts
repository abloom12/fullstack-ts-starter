import { expect, type APIRequestContext } from '@playwright/test';

export async function emailLink(
  request: APIRequestContext,
  email: string,
  count = 1,
  subject = 'Verify your email',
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
  expect(HTML).toContain(subject);
  return Text.match(/https?:\/\/[^\s\]]+/)[0] as string;
}

export async function verifiedAccount(request: APIRequestContext) {
  const credentials = {
    email: crypto.randomUUID() + '@example.com',
    password: 'test-passphrase',
  };
  const signup = await request.post('/api/auth/sign-up/email', {
    data: { ...credentials, name: 'Alex' },
  });
  expect(signup.ok()).toBe(true);
  const verification = await request.get(
    await emailLink(request, credentials.email),
  );
  expect(verification.ok()).toBe(true);
  return credentials;
}
