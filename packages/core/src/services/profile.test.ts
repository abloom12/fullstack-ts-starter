import { expect, test } from 'vitest';

import type { Profile } from '../domain/profile.ts';
import { createProfileService } from './profile.ts';

function profiles() {
  const accounts = new Map<string, Profile>([
    ['a', { name: 'Ana', email: 'ana@example.com' }],
    ['b', { name: 'Ben', email: 'ben@example.com' }],
  ]);
  return createProfileService({
    async find(id) {
      return accounts.get(id);
    },
    async rename(id, name) {
      const account = accounts.get(id);
      if (account) account.name = name;
      return account;
    },
  });
}

test('each signed-in user can read and rename only their own profile', async () => {
  const service = profiles();
  const forged = { id: 'a', name: 'Intruder' };
  await expect(service.update('b', forged)).rejects.toMatchObject({
    kind: 'invalid',
  });
  expect(await service.update('b', { name: '  Ben Smith ' })).toEqual({
    name: 'Ben Smith',
    email: 'ben@example.com',
  });
  expect(await service.get('a')).toEqual({
    name: 'Ana',
    email: 'ana@example.com',
  });
  expect(await service.get('b')).toEqual({
    name: 'Ben Smith',
    email: 'ben@example.com',
  });
});

test('missing profiles cannot be read or recreated by updating', async () => {
  const service = profiles();
  await expect(service.get('removed')).rejects.toMatchObject({
    kind: 'not_found',
  });
  await expect(
    service.update('removed', { name: 'Alex' }),
  ).rejects.toMatchObject({ kind: 'not_found' });
});
