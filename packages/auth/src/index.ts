import {
  minPasswordLength,
  maxPasswordLength,
  registrationSchema,
  supportedProviders,
  type SocialProvider,
} from '@acme/core';
import { authSchema, type createDatabase } from '@acme/db';
import { expo } from '@better-auth/expo';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';

import { accountMessage } from './email.tsx';

export const mobileOrigin = 'acme://';

interface AuthOptions {
  database: ReturnType<typeof createDatabase>;
  secret: string;
  baseURL: string;
  mobileAPI?: string | undefined;
  socialProviders?: Partial<
    Record<SocialProvider, { clientId: string; clientSecret: string }>
  >;
  testMode?: boolean;
  onBackgroundError?: (requestId?: string | null) => void;
  sendMail: (
    message: Awaited<ReturnType<typeof accountMessage>>,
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
  function sendLink(kind: 'verify' | 'reset') {
    return async (
      { user, url }: { user: { email: string }; url: string },
      request?: Request,
    ) => {
      const link = new URL(url);
      const callback = link.searchParams.get('callbackURL');
      const destination =
        mobileAPI && callback?.startsWith(mobileOrigin)
          ? mobileAPI + link.pathname + link.search
          : url;
      try {
        await sendMail(await accountMessage(kind, user.email, destination));
      } catch {
        // Better Auth consumes rejections before passing tasks to the handler.
        onBackgroundError?.(request?.headers.get('x-request-id'));
      }
    };
  }
  const auth = betterAuth({
    socialProviders,
    onAPIError: { errorURL: baseURL + '/sign-in' },
    secret,
    baseURL,
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== '/sign-up/email') return;
        const name = registrationSchema.shape.name.safeParse(ctx.body?.name);
        if (!name.success)
          throw new APIError('BAD_REQUEST', {
            code: 'INVALID_NAME',
            message: 'Check your name and try again.',
          });
        return { context: { body: { ...ctx.body, name: name.data } } };
      }),
    },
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
      sendResetPassword: sendLink('reset'),
      revokeSessionsOnPasswordReset: true,
    },
    emailVerification: {
      sendOnSignUp: true,
      sendVerificationEmail: sendLink('verify'),
    },
  });
  return {
    providers: supportedProviders
      .filter(({ id }) => socialProviders[id])
      .map(({ id }) => id),
    handler: auth.handler,
    readViewer: async (headers: Headers) => {
      const session = await auth.api.getSession({
        headers,
        query: { disableRefresh: true, disableCookieCache: true },
      });
      if (!session) return null;
      const expected = headers.get('x-expected-session');
      if (expected !== null && expected !== session.session.id) return null;
      const { id, email, name } = session.user;
      return { id, email, name };
    },
    drain: async () => {
      await Promise.allSettled(pending);
    },
  };
}
