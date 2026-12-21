import { useQuery } from '@tanstack/react-query';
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
        accessibilityRole={status.isError ? 'alert' : 'text'}
        accessibilityLiveRegion="polite"
      >
        {message}
      </Text>
      {status.isError && (
        <Button title="Retry" onPress={() => void status.refetch()} />
      )}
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
