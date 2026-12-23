import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const [, , action, email] = process.argv;
assert.ok(['save', 'read', 'removed'].includes(action) && email);
const credentials = { email, password: 'setup-passphrase' };
const name = 'Saved Profile';
const origin = process.env.BETTER_AUTH_URL;
const mailpit = 'http://127.0.0.1:' + process.env.MAILPIT_UI_PORT;

async function request(path, data, cookie = '') {
  return fetch(origin + '/api/' + path, {
    method: data ? 'POST' : 'GET',
    headers: { origin, cookie, 'content-type': 'application/json' },
    body: JSON.stringify(data),
    redirect: 'manual',
  });
}

async function latestMessage() {
  const search = await fetch(mailpit + '/api/v1/search?query=to:' + email);
  assert.equal(search.status, 200);
  return (await search.json()).messages[0]?.ID;
}

async function register() {
  // Mailpit keeps earlier messages when the same email is reused after reset.
  const previous = await latestMessage();
  const signup = await request('auth/sign-up/email', {
    ...credentials,
    name: 'Original',
  });
  assert.equal(signup.status, 200);
  for (let attempt = 0; attempt < 50; attempt++) {
    const id = await latestMessage();
    if (id && id !== previous) {
      const response = await fetch(mailpit + '/api/v1/message/' + id);
      const { Text } = await response.json();
      const link = new URL(Text.match(/https?:\/\/[^\s\]]+/)[0]);
      assert.equal(link.origin, origin);
      const result = await fetch(link, { redirect: 'manual' });
      assert.equal(result.status, 302);
      return;
    }
    await delay(200);
  }
  assert.fail('No verification email for ' + email);
}

async function signIn() {
  const login = await request('auth/sign-in/email', credentials);
  assert.equal(login.status, 200);
  const { user } = await login.json();
  assert.ok(user.id);
  const cookie = login.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
  return { id: user.id, cookie };
}

async function checkProfile(cookie) {
  const profile = await request('trpc/profile.get', undefined, cookie);
  assert.equal(profile.status, 200);
  assert.partialDeepStrictEqual((await profile.json()).result.data, {
    name,
    email,
  });
}

if (action === 'save') {
  await register();
  const { id, cookie } = await signIn();
  const update = await request('trpc/profile.update', { name }, cookie);
  assert.equal(update.status, 200);
  await checkProfile(cookie);
  console.log(id);
} else if (action === 'read') {
  const { cookie } = await signIn();
  await checkProfile(cookie);
} else {
  const login = await request('auth/sign-in/email', credentials);
  assert.equal(login.status, 401);
  assert.equal((await login.json()).code, 'INVALID_EMAIL_OR_PASSWORD');
}
