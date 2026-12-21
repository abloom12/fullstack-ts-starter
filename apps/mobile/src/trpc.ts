import type { AppRouter } from '@acme/api';
import { createTRPCClient, httpLink } from '@trpc/client';
import { createTRPCContext } from '@trpc/tanstack-react-query';

import { apiOrigin } from './env';

export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();

export function createClient() {
  return createTRPCClient<AppRouter>({
    links: [httpLink({ url: `${apiOrigin()}api/trpc` })],
  });
}
