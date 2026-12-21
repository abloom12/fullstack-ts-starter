import { initTRPC } from '@trpc/server';

const t = initTRPC.create();

export const appRouter = t.router({
  status: t.procedure.query(() => ({ message: 'Connected to the API' })),
});

export type AppRouter = typeof appRouter;
