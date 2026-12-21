import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { router, useTheme } from 'expo-router';
import { Button, Text } from 'react-native';

import { auth } from '../auth';
import { Alert, Screen } from '../form';
import { endSession } from '../session';
import { useTRPC } from '../trpc';

export default function Home() {
  const { colors } = useTheme();
  const client = useQueryClient();
  const signOut = useMutation({
    mutationFn: async () => {
      const result = await auth.signOut();
      if (result.error) throw result.error;
    },
    // Expo clears the local cookie before the server responds.
    onSettled: (_, error) => endSession(client, error ? 'unconfirmed' : null),
  });
  const trpc = useTRPC();
  const viewer = useQuery(
    trpc.viewer.queryOptions(undefined, { retry: false }),
  );
  return (
    <Screen title={viewer.data ? 'Welcome, ' + viewer.data.name : 'Home'}>
      {viewer.isError ? (
        <>
          <Alert>Could not load your account.</Alert>
          <Button title="Retry" onPress={() => void viewer.refetch()} />
        </>
      ) : (
        <Text style={{ color: colors.text }}>
          {viewer.data?.email ?? 'Loading account…'}
        </Text>
      )}
      <Button title="Edit profile" onPress={() => router.push('/profile')} />
      <Button
        title="Manage sessions"
        onPress={() => router.push('/sessions')}
      />
      <Button
        title={signOut.isPending ? 'Signing out…' : 'Sign out'}
        disabled={signOut.isPending}
        onPress={() => signOut.mutate()}
      />
    </Screen>
  );
}
