import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { useState } from 'react';
import { useColorScheme } from 'react-native';

import { createClient, TRPCProvider } from '../trpc';

export default function Layout() {
  const [queryClient] = useState(() => new QueryClient());
  const [trpcClient] = useState(createClient);

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <ThemeProvider
          value={useColorScheme() === 'dark' ? DarkTheme : DefaultTheme}
        >
          <Stack screenOptions={{ title: 'Fullstack Starter' }} />
        </ThemeProvider>
      </TRPCProvider>
    </QueryClientProvider>
  );
}
