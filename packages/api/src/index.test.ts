import { DomainError } from '@acme/core';
import { expect, test } from 'vitest';

import { appRouter } from './index.ts';

test.each([
  ['invalid', 'BAD_REQUEST'],
  ['unauthorized', 'UNAUTHORIZED'],
  ['forbidden', 'FORBIDDEN'],
  ['not_found', 'NOT_FOUND'],
  ['conflict', 'CONFLICT'],
  ['unexpected', 'INTERNAL_SERVER_ERROR'],
] as const)('translates %s into %s', async (kind, code) => {
  const caller = appRouter.createCaller({
    readViewer: async () => {
      throw new DomainError(kind);
    },
  });
  await expect(caller.viewer()).rejects.toMatchObject({ code });
});

test('unexpected failures keep internal details private', async () => {
  const caller = appRouter.createCaller({
    readViewer: async () => {
      throw new Error('internal details');
    },
  });
  await expect(caller.viewer()).rejects.toMatchObject({
    code: 'INTERNAL_SERVER_ERROR',
    message: 'Please try again later.',
  });
});
