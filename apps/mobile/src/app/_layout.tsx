import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { useState } from 'react';
import { Button, useColorScheme } from 'react-native';

import { Alert, Screen } from '../form';
import { useMobileSession, endSession } from '../session';
import { createClient, TRPCProvider } from '../trpc';

export default function Layout() {
  const [queryClient] = useState(() => new QueryClient());
  const [trpcClient] = useState(() =>
    createClient(() => endSession(queryClient)),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        <ThemeProvider
          value={useColorScheme() === 'dark' ? DarkTheme : DefaultTheme}
        >
          <Routes />
        </ThemeProvider>
      </TRPCProvider>
    </QueryClientProvider>
  );
}

function Routes() {
  const session = useMobileSession();
  if (session.isPending) return <Screen title="Checking session…" />;
  if (session.isError)
    return (
      <Screen title="Connection problem">
        <Alert>
          Could not check your session. Check your connection and try again.
        </Alert>
        <Button title="Retry" onPress={() => void session.refetch()} />
      </Screen>
    );
  const active = session.data === 'unconfirmed' ? null : session.data;
  return (
    <Stack key={active?.id} screenOptions={{ title: 'Fullstack Starter' }}>
      <Stack.Protected guard={!active}>
        <Stack.Screen name="index" />
        <Stack.Screen name="register" />
      </Stack.Protected>
      <Stack.Protected guard={!!active}>
        <Stack.Screen name="home" />
        <Stack.Screen name="profile" />
        <Stack.Screen name="sessions" />
      </Stack.Protected>
    </Stack>
  );
}
