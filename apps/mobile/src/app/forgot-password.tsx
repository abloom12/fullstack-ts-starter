import { emailSchema } from '@acme/core/domain';
import { router, useTheme } from 'expo-router';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { auth } from '../auth';
import { scheme } from '../env';
import { Alert, Screen, useAppForm } from '../form';

export default function ForgotPassword() {
  const { colors } = useTheme();
  const [status, setStatus] = useState<'ready' | 'sent' | 'failed'>('ready');
  const form = useAppForm({
    defaultValues: { email: '' },
    onSubmit: async ({ value }) => {
      setStatus('ready');
      try {
        const result = await auth.requestPasswordReset({
          email: value.email.trim(),
          redirectTo: scheme + '://reset-password',
        });
        setStatus(result.error ? 'failed' : 'sent');
      } catch {
        setStatus('failed');
      }
    },
  });
  if (status === 'sent')
    return (
      <Screen title="Check your inbox">
        <Text style={{ color: colors.text }}>
          If an account exists for that address, you’ll receive a password reset
          link.
        </Text>
        <Button
          title="Request another link"
          onPress={() => setStatus('ready')}
        />
        <Button title="Sign in" onPress={() => router.replace('/')} />
      </Screen>
    );
  return (
    <Screen title="Reset your password">
      <form.AppField name="email" validators={{ onSubmit: emailSchema }}>
        {(field) => (
          <field.TextField
            label="Email address"
            autoComplete="email"
            keyboardType="email-address"
          />
        )}
      </form.AppField>
      {status === 'failed' && (
        <Alert>Could not send a link. Please try again.</Alert>
      )}
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(pending) => (
          <Button
            title={pending ? 'Sending…' : 'Send reset link'}
            disabled={pending}
            onPress={() => void form.handleSubmit()}
          />
        )}
      </form.Subscribe>
    </Screen>
  );
}
