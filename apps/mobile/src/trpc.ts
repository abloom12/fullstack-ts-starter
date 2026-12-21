import type { AppRouter } from '@acme/api';
import { createTRPCClient, httpLink } from '@trpc/client';
import { createTRPCContext } from '@trpc/tanstack-react-query';

import { auth } from './auth';
import { apiOrigin, scheme } from './env';

export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();

export function createClient(onUnauthorized: () => void) {
  return createTRPCClient<AppRouter>({
    links: [
      httpLink({
        url: `${apiOrigin()}api/trpc`,
        async headers() {
          const cookie = await auth.getCookie();
          return { origin: scheme + '://', ...(cookie && { cookie }) };
        },
        async fetch(input, init) {
          const response = await fetch(input, {
            ...init,
            credentials: 'omit',
            signal: init?.signal ?? null,
          });
          if (response.status === 401) onUnauthorized();
          return response;
        },
      }),
    ],
  });
}
