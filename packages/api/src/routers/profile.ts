import { profileUpdateSchema } from '@acme/core/domain';

import { protectedProcedure, router } from '../trpc.ts';

export const profileRouter = router({
  get: protectedProcedure.query(({ ctx }) =>
    ctx.services.profile.get(ctx.viewer.id),
  ),
  update: protectedProcedure
    .input(profileUpdateSchema)
    .mutation(({ ctx, input }) =>
      ctx.services.profile.update(ctx.viewer.id, input),
    ),
});
