import { useQuery } from '@tanstack/react-query';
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

import { useTRPC } from '../trpc';

export default function Home() {
  const trpc = useTRPC();
  const { colors } = useTheme();
  const status = useQuery(
    trpc.status.queryOptions(undefined, { retry: false }),
  );
  const message = status.isError
    ? 'Could not connect to the API. Check your connection and try again.'
    : (status.data?.message ?? 'Connecting to the API…');

  useEffect(() => {
    if (Platform.OS === 'ios')
      AccessibilityInfo.announceForAccessibility(message);
  }, [message]);

  return (
    <View style={styles.container}>
      <Text
        style={{ color: colors.text }}
        accessibilityRole={status.isError ? 'alert' : 'text'}
        accessibilityLiveRegion="polite"
      >
        {message}
      </Text>
      {status.isError && (
        <Button title="Retry" onPress={() => void status.refetch()} />
      )}
      <Button title="Register" onPress={() => router.push('/register')} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 16,
  },
});
