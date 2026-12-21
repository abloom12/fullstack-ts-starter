import { passwordSchema } from '@acme/core/domain';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams, useTheme } from 'expo-router';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { auth } from '../auth';
import { Alert, Screen, useAppForm } from '../form';
import { sessionOptions } from '../session';

export default function ResetPassword() {
  const { token, error } = useLocalSearchParams();
  if (error !== undefined || typeof token !== 'string' || !token)
    return <InvalidLink />;
  return <PasswordForm key={token} token={token} />;
}

function InvalidLink() {
  return (
    <Screen title="Reset your password">
      <Alert>That link is invalid or expired.</Alert>
      <Button
        title="Request another link"
        onPress={() => router.replace('/forgot-password')}
      />
    </Screen>
  );
}

function PasswordForm({ token }: { token: string }) {
  const { colors } = useTheme();
  const client = useQueryClient();
  const [status, setStatus] = useState<
    'ready' | 'saved' | 'failed' | 'invalid'
  >('ready');
  const form = useAppForm({
    defaultValues: { newPassword: '' },
    onSubmit: async ({ value }) => {
      setStatus('ready');
      try {
        const result = await auth.resetPassword({
          token,
          newPassword: value.newPassword,
        });
        if (result.error?.code === 'INVALID_TOKEN') setStatus('invalid');
        else if (result.error) setStatus('failed');
        else {
          form.reset();
          setStatus('saved');
          void client.invalidateQueries({ queryKey: sessionOptions.queryKey });
        }
      } catch {
        setStatus('failed');
      }
    },
  });
  if (status === 'invalid') return <InvalidLink />;
  if (status === 'saved')
    return (
      <Screen title="Password changed">
        <Button title="Sign in" onPress={() => router.dismissTo('/')} />
      </Screen>
    );
  return (
    <Screen title="Choose a new password">
      <Text style={{ color: colors.text }}>
        Changing your password signs you out on all devices.
      </Text>
      <form.AppField
        name="newPassword"
        validators={{ onSubmit: passwordSchema }}
      >
        {(field) => (
          <field.TextField
            label="New password"
            secureTextEntry
            autoComplete="new-password"
          />
        )}
      </form.AppField>
      {status === 'failed' && (
        <Alert>Could not save your password. Please try again.</Alert>
      )}
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(pending) => (
          <Button
            title={pending ? 'Saving…' : 'Save new password'}
            disabled={pending}
            onPress={() => void form.handleSubmit()}
          />
        )}
      </form.Subscribe>
    </Screen>
  );
}
