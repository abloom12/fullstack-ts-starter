import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useTheme } from 'expo-router';
import { useEffect } from 'react';
import {
  AccessibilityInfo,
  Button,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { auth } from '../auth';
import { Alert, Screen } from '../form';
import { sessionOptions, endSession } from '../session';

export default function Sessions() {
  const { colors } = useTheme();
  const client = useQueryClient();
  const session = client.getQueryData(sessionOptions.queryKey);
  const current = session && session !== 'unconfirmed' && session.id;
  const sessions = useQuery({
    queryKey: ['sessions', current],
    enabled: !!current,
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await auth.listSessions();
      if (error?.status === 401) endSession(client);
      if (error) throw error;
      return data;
    },
  });
  const revoke = useMutation({
    gcTime: 0,
    mutationFn: async (token: string) => {
      const { data, error } = await auth.revokeSession({ token });
      if (error?.status === 401) endSession(client);
      if (error || !data.status) throw new Error('Revocation failed');
    },
    onSuccess: () => sessions.refetch(),
  });
  const message = sessions.isPending
    ? 'Loading sessions…'
    : revoke.isPending
      ? 'Revoking session…'
      : revoke.isSuccess
        ? 'Session revoked.'
        : null;
  useEffect(() => {
    if (message && Platform.OS === 'ios')
      AccessibilityInfo.announceForAccessibility(message);
  }, [message]);

  return (
    <Screen title="Active sessions">
      {message && (
        <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>
          {message}
        </Text>
      )}
      {sessions.isError &&
        ('code' in sessions.error &&
        sessions.error.code === 'SESSION_NOT_FRESH' ? (
          <Alert>Sign out and sign in again to manage sessions.</Alert>
        ) : (
          <>
            <Alert>Could not load sessions.</Alert>
            <Button title="Retry" onPress={() => void sessions.refetch()} />
          </>
        ))}
      {revoke.isError && (
        <Alert>Could not revoke session. Please try again.</Alert>
      )}
      {sessions.isSuccess &&
        sessions.data.map(({ id, userAgent, createdAt, token }) => {
          const device = userAgent || 'Unknown device';
          const time = createdAt.toLocaleString();
          return (
            <View style={styles.item} key={id}>
              {id === current && (
                <Text style={{ color: colors.text }} accessibilityRole="header">
                  Current session
                </Text>
              )}
              <Text style={{ color: colors.text }}>{device}</Text>
              <Text style={{ color: colors.text }}>Signed in {time}</Text>
              {id !== current && (
                <Button
                  title="Revoke session"
                  accessibilityLabel={`Revoke session for ${device} signed in ${time}`}
                  disabled={revoke.isPending}
                  onPress={() => revoke.mutate(token)}
                />
              )}
            </View>
          );
        })}
      <Button title="Back to home" onPress={() => router.dismissTo('/home')} />
    </Screen>
  );
}

const styles = StyleSheet.create({ item: { gap: 8 } });
