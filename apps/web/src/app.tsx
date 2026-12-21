import type { AppRouter } from '@acme/api';
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import { createTRPCClient, httpLink } from '@trpc/client';
import { createTRPCContext } from '@trpc/tanstack-react-query';
import { useState } from 'react';

const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();

function Status() {
  const trpc = useTRPC();
  const status = useQuery(
    trpc.status.queryOptions(undefined, { retry: false }),
  );
  if (status.isError) {
    return (
      <>
        <p role="alert">Could not connect to the API.</p>
        <button type="button" onClick={() => void status.refetch()}>
          Retry
        </button>
      </>
    );
  }
  return (
    <p role="status">{status.data?.message ?? 'Connecting to the API…'}</p>
  );
}

export function App() {
  const [queryClient] = useState(() => new QueryClient());
  const [trpcClient] = useState(() =>
    createTRPCClient<AppRouter>({
      links: [httpLink({ url: '/api/trpc' })],
    }),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <main>
          <h1>Fullstack Starter</h1>
          <Status />
        </main>
      </TRPCProvider>
    </QueryClientProvider>
  );
}
