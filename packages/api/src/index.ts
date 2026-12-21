import { initTRPC, TRPCError } from '@trpc/server';

export interface Viewer {
  id: string;
  name: string;
  email: string;
}

const t = initTRPC
  .context<{ readViewer: () => Promise<Viewer | null> }>()
  .create();

const protectedProcedure = t.procedure.use(async ({ ctx, next }) => {
  const viewer = await ctx.readViewer();
  if (!viewer) throw new TRPCError({ code: 'UNAUTHORIZED' });
  return next({ ctx: { viewer } });
});

export const appRouter = t.router({
  status: t.procedure.query(() => ({ message: 'Connected to the API' })),
  viewer: protectedProcedure.query(({ ctx }) => ctx.viewer),
});

export type AppRouter = typeof appRouter;
