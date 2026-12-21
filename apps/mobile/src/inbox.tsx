import { router, useTheme } from 'expo-router';
import { Button, Text } from 'react-native';

import { Screen } from './form';

export function Inbox({ email }: { email: string }) {
  const { colors } = useTheme();
  return (
    <Screen title="Check your inbox">
      <Text style={{ color: colors.text }}>
        If {email} needs verification, follow the link we sent to that address.
      </Text>
      <Button
        title="Request another email"
        onPress={() => router.push('/verify-email')}
      />
    </Screen>
  );
}
