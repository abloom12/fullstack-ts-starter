import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { useState } from 'react';

import { createClient, TRPCProvider } from '../trpc';

export default function Layout() {
  const [queryClient] = useState(() => new QueryClient());
  const [trpcClient] = useState(createClient);

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <Stack screenOptions={{ title: 'Fullstack Starter' }} />
      </TRPCProvider>
    </QueryClientProvider>
  );
}
