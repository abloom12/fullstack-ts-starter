import {
  DomainError,
  type createProfileService,
  type SocialProvider,
} from '@acme/core';
import { initTRPC, TRPCError } from '@trpc/server';

export interface Viewer {
  id: string;
  name: string;
  email: string;
}

export interface Services {
  profile: ReturnType<typeof createProfileService>;
}

const t = initTRPC
  .context<{
    providers?: SocialProvider[] | undefined;
    services?: Services | undefined;
    readViewer: () => Promise<Viewer | null>;
  }>()
  .create({ isDev: false });

const codes = {
  invalid: 'BAD_REQUEST',
  unauthorized: 'UNAUTHORIZED',
  forbidden: 'FORBIDDEN',
  not_found: 'NOT_FOUND',
  conflict: 'CONFLICT',
  unexpected: 'INTERNAL_SERVER_ERROR',
} as const;

export const router = t.router;
export const publicProcedure = t.procedure.use(async ({ next }) => {
  const result = await next();
  if (result.ok) return result;
  const { cause } = result.error;
  const code =
    cause instanceof DomainError ? codes[cause.kind] : result.error.code;
  throw new TRPCError({
    code,
    message:
      code === 'INTERNAL_SERVER_ERROR' ? 'Please try again later.' : code,
    cause,
  });
});

export const protectedProcedure = publicProcedure.use(async ({ ctx, next }) => {
  const viewer = await ctx.readViewer();
  if (!viewer || !ctx.services) throw new DomainError('unauthorized');
  return next({ ctx: { viewer, services: ctx.services } });
});
