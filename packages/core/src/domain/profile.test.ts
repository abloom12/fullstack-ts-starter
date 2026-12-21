import { expect, test } from 'vitest';

import { profileUpdateSchema } from './profile.ts';

test('a profile edit trims names and only accepts the editable name', () => {
  expect(profileUpdateSchema.parse({ name: '  María Chen  ' })).toEqual({
    name: 'María Chen',
  });
  for (const edit of [
    { name: ' ' },
    { name: 'Alex\0Morgan' },
    { name: 'a'.repeat(101) },
    { name: 'Alex', id: 'another-user' },
    { name: 'Alex', email: 'other@example.com' },
  ]) {
    expect(profileUpdateSchema.safeParse(edit).success).toBe(false);
  }
});
