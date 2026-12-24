import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from '@tanstack/react-query';
import { Stack, DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { useMemo, useState } from 'react';
import { Button, useColorScheme } from 'react-native';

import { Alert, Screen } from '../form';
import { useMobileSession, endSessionIfCurrent } from '../session';
import { createClient, TRPCProvider } from '../trpc';

export default function Layout() {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider
        value={useColorScheme() === 'dark' ? DarkTheme : DefaultTheme}
      >
        <Routes />
      </ThemeProvider>
    </QueryClientProvider>
  );
}

function Routes() {
  const queryClient = useQueryClient();
  const session = useMobileSession();
  const sessionId =
    session.data === 'unconfirmed' ? undefined : session.data?.id;
  const trpcClient = useMemo(
    () => createClient(() => endSessionIfCurrent(queryClient, sessionId)),
    [queryClient, sessionId],
  );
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
  return (
    <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
      <Stack key={sessionId} screenOptions={{ title: 'Fullstack Starter' }}>
        <Stack.Protected guard={!sessionId}>
          <Stack.Screen name="index" />
          <Stack.Screen name="register" />
        </Stack.Protected>
        <Stack.Protected guard={!!sessionId}>
          <Stack.Screen name="home" />
          <Stack.Screen name="profile" />
          <Stack.Screen name="sessions" />
        </Stack.Protected>
      </Stack>
    </TRPCProvider>
  );
}
