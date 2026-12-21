import { profileRouter } from './routers/profile.ts';
import { protectedProcedure, publicProcedure, router } from './trpc.ts';

export type { Viewer, Services } from './trpc.ts';

export const appRouter = router({
  profile: profileRouter,
  status: publicProcedure.query(() => ({ message: 'Connected to the API' })),
  viewer: protectedProcedure.query(({ ctx }) => ctx.viewer),
});

export type AppRouter = typeof appRouter;
