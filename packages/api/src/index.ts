import { protectedProcedure, publicProcedure, router } from './trpc.ts';

export type { Viewer } from './trpc.ts';

export const appRouter = router({
  status: publicProcedure.query(() => ({ message: 'Connected to the API' })),
  viewer: protectedProcedure.query(({ ctx }) => ctx.viewer),
});

export type AppRouter = typeof appRouter;
