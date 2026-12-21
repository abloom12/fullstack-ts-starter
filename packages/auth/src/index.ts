import { minPasswordLength, maxPasswordLength } from '@acme/core';
import { authSchema, type createDatabase } from '@acme/db';
import { expo } from '@better-auth/expo';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';

import { verificationMessage } from './email.tsx';

export const mobileOrigin = 'acme://';

interface AuthOptions {
  database: ReturnType<typeof createDatabase>;
  secret: string;
  baseURL: string;
  mobileAPI?: string | undefined;
  socialProviders?: Partial<
    Record<'google' | 'github', { clientId: string; clientSecret: string }>
  >;
  testMode?: boolean;
  onBackgroundError?: () => void;
  sendMail: (
    message: Awaited<ReturnType<typeof verificationMessage>>,
  ) => Promise<unknown>;
}

export function createAuth({
  database,
  secret,
  baseURL,
  mobileAPI,
  socialProviders = {},
  sendMail,
  testMode = false,
  onBackgroundError,
}: AuthOptions) {
  const pending = new Set<Promise<unknown>>();
  const auth = betterAuth({
    socialProviders,
    onAPIError: { errorURL: baseURL + '/sign-in' },
    secret,
    baseURL,
    // Keep profile edits on the validated tRPC route.
    disabledPaths: ['/update-user'],
    rateLimit: {
      enabled: true,
      // Browser tests register many unrelated accounts from one loopback IP.
      ...(testMode && { customRules: { '/**': { window: 10, max: 100 } } }),
    },
    logger: { disabled: true },
    trustedOrigins: [mobileOrigin],
    plugins: [expo()],
    database: drizzleAdapter(database, {
      provider: 'pg',
      schema: authSchema,
      transaction: true,
    }),
    advanced: {
      ipAddress: { ipAddressHeaders: ['x-forwarded-for'] },
      disableOriginCheck: false,
      backgroundTasks: {
        handler(task) {
          pending.add(task);
          void task
            .catch(() => onBackgroundError?.())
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
        const link = new URL(url);
        const callback = link.searchParams.get('callbackURL');
        const destination =
          mobileAPI && callback?.startsWith(mobileOrigin)
            ? mobileAPI + link.pathname + link.search
            : url;
        await sendMail(await verificationMessage(user.email, destination));
      },
    },
  });
  return {
    providers: Object.keys(socialProviders),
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
