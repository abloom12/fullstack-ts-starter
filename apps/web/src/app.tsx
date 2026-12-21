import type { AppRouter } from '@acme/api';
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import { createTRPCClient, httpLink } from '@trpc/client';
import { createTRPCContext } from '@trpc/tanstack-react-query';
import { type ReactNode, useState } from 'react';

export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();

// Better Auth can report a missing session while the sign-out redirect
// is still loading. Keep the explicit result until the new page takes over.
let signedOut = false;

export function endSession(
  client: QueryClient,
  reason: 'expired' | 'signed-out',
) {
  if (signedOut) return;
  signedOut = reason === 'signed-out';
  client.clear();
  window.location.replace('/sign-in?reason=' + reason);
}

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

export function DataProvider({
  children,
  sessionId,
}: {
  children: ReactNode;
  sessionId?: string;
}) {
  const [queryClient] = useState(() => new QueryClient());
  const [trpcClient] = useState(() =>
    createTRPCClient<AppRouter>({
      links: [
        httpLink({
          url: '/api/trpc',
          headers: sessionId ? { 'x-expected-session': sessionId } : {},
          async fetch(input, init) {
            const response = await fetch(input, {
              ...init,
              signal: init?.signal ?? null,
            });
            if (sessionId && response.status === 401) {
              queryClient.clear();
              window.location.reload();
            }
            return response;
          },
        }),
      ],
    }),
  );
  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        {children}
      </TRPCProvider>
    </QueryClientProvider>
  );
}

export function App({ children }: { children?: ReactNode }) {
  return (
    <DataProvider>
      <main className="mx-auto flex min-h-dvh w-full max-w-[30rem] flex-col justify-center px-4 py-10">
        <header className="mb-7 flex items-center justify-center gap-2.5 text-lg font-semibold tracking-tight">
          <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
            <path fill="var(--accent)" d="m16 1 15 8-15 8L1 9z" />
            <path
              fill="var(--accent)"
              opacity=".72"
              d="m1 16 5-2.7 10 5.4 10-5.4 5 2.7-15 8z"
            />
            <path
              fill="var(--accent)"
              opacity=".45"
              d="m1 23 5-2.7 10 5.4 10-5.4 5 2.7-15 8z"
            />
          </svg>
          Fullstack Starter
        </header>
        <section
          aria-live="polite"
          className="rounded-2xl border bg-[var(--surface)] p-6 shadow-sm sm:p-9"
        >
          {children}
        </section>
        <footer className="mt-6 flex items-center justify-center gap-2 text-sm">
          <Status />
        </footer>
      </main>
    </DataProvider>
  );
}
