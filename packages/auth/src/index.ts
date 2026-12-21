import { minPasswordLength, maxPasswordLength } from '@acme/core';
import { authSchema, type createDatabase } from '@acme/db';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';

import { verificationMessage } from './email.tsx';

interface AuthOptions {
  database: ReturnType<typeof createDatabase>;
  secret: string;
  baseURL: string;
  sendMail: (
    message: Awaited<ReturnType<typeof verificationMessage>>,
  ) => Promise<unknown>;
}

export function createAuth({
  database,
  secret,
  baseURL,
  sendMail,
}: AuthOptions) {
  const pending = new Set<Promise<unknown>>();
  const auth = betterAuth({
    secret,
    baseURL,
    database: drizzleAdapter(database, {
      provider: 'pg',
      schema: authSchema,
      transaction: true,
    }),
    advanced: {
      disableOriginCheck: false,
      backgroundTasks: {
        handler(task) {
          pending.add(task);
          void task
            .catch(() => console.error('Account email delivery failed'))
            .finally(() => pending.delete(task));
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength,
      maxPasswordLength,
    },
    emailVerification: {
      sendOnSignUp: true,
      async sendVerificationEmail({ user, url }) {
        await sendMail(await verificationMessage(user.email, url));
      },
    },
  });
  return {
    handler: auth.handler,
    readViewer: async (headers: Headers) => {
      const session = await auth.api.getSession({
        headers,
        query: { disableRefresh: true, disableCookieCache: true },
      });
      if (!session) return null;
      const { id, email, name } = session.user;
      return { id, email, name };
    },
    async drain() {
      await Promise.allSettled(pending);
    },
  };
}
