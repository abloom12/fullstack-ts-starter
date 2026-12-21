import { emailSchema } from '@acme/core/domain';
import { useLocalSearchParams, useTheme, router } from 'expo-router';
import { useState } from 'react';
import { Button, Text } from 'react-native';

import { auth, verificationCallback } from '../auth';
import { Alert, Screen, useAppForm } from '../form';
import { Inbox } from '../inbox';

export default function Verification() {
  const { verified, error } = useLocalSearchParams();
  const { colors } = useTheme();
  if (error === undefined && verified === '1')
    return (
      <Screen title="Email verified">
        <Text style={{ color: colors.text }}>
          Your account is ready to use.
        </Text>
        <Button title="Continue" onPress={() => router.replace('/')} />
      </Screen>
    );
  return <Resend invalid={error !== undefined} />;
}

function Resend({ invalid }: { invalid: boolean }) {
  const [email, setEmail] = useState('');
  const [failed, setFailed] = useState(false);
  const form = useAppForm({
    defaultValues: { email: '' },
    onSubmit: async ({ value }) => {
      setFailed(false);
      const email = value.email.trim();
      try {
        const result = await auth.sendVerificationEmail({
          email,
          callbackURL: verificationCallback,
        });
        if (result.error) setFailed(true);
        else setEmail(email);
      } catch {
        setFailed(true);
      }
    },
  });
  if (email) return <Inbox email={email} />;
  return (
    <Screen title="Request a new link">
      {invalid && <Alert>That verification link is invalid or expired.</Alert>}
      <form.AppField name="email" validators={{ onSubmit: emailSchema }}>
        {(field) => (
          <field.TextField
            label="Email address"
            autoComplete="email"
            keyboardType="email-address"
          />
        )}
      </form.AppField>
      {failed && (
        <Alert>
          Could not request a new link. Check your connection and try again.
        </Alert>
      )}
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(pending) => (
          <Button
            title={pending ? 'Sending…' : 'Resend email'}
            disabled={pending}
            onPress={() => void form.handleSubmit()}
          />
        )}
      </form.Subscribe>
    </Screen>
  );
}
