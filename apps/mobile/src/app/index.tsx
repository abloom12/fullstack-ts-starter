import { signInSchema } from '@acme/core/domain';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useTheme } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Button, Platform, Text } from 'react-native';

import { auth } from '../auth';
import { Alert, Screen, useAppForm } from '../form';
import { sessionOptions } from '../session';
import { SocialSignIn } from '../social';
import { useTRPC } from '../trpc';

function Status() {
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
    <>
      <SocialSignIn providers={status.data?.providers ?? []} />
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
    </>
  );
}

export default function SignIn() {
  const client = useQueryClient();
  const [error, setError] = useState('');
  const form = useAppForm({
    defaultValues: { email: '', password: '' },
    validators: { onSubmit: signInSchema },
    onSubmit: async ({ value }) => {
      setError('');
      try {
        const result = await auth.signIn.email(signInSchema.parse(value));
        if (result.error) setError(result.error.code ?? 'unknown');
        else if (!(await client.fetchQuery(sessionOptions)))
          setError('unknown');
      } catch {
        setError('network');
      }
    },
  });
  return (
    <Screen title="Sign in">
      {!error &&
        client.getQueryData(sessionOptions.queryKey) === 'unconfirmed' && (
          <Alert>
            Signed out locally. Could not confirm sign-out on the server.
          </Alert>
        )}
      <form.AppField name="email">
        {(field) => (
          <field.TextField
            label="Email address"
            autoComplete="email"
            keyboardType="email-address"
          />
        )}
      </form.AppField>
      <form.AppField name="password">
        {(field) => (
          <field.TextField
            label="Password"
            autoComplete="current-password"
            secureTextEntry
          />
        )}
      </form.AppField>
      {error && (
        <Alert>
          {error === 'INVALID_EMAIL_OR_PASSWORD'
            ? 'Incorrect email address or password.'
            : error === 'EMAIL_NOT_VERIFIED'
              ? 'Verify your email first.'
              : 'Could not sign in. Check your connection and try again.'}
        </Alert>
      )}
      {error === 'EMAIL_NOT_VERIFIED' && (
        <Button
          title="Request another email"
          onPress={() => router.push('/verify-email')}
        />
      )}
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(pending) => (
          <Button
            title={pending ? 'Signing in…' : 'Sign in'}
            disabled={pending}
            onPress={() => void form.handleSubmit()}
          />
        )}
      </form.Subscribe>
      <Button
        title="Forgot password?"
        onPress={() => router.push('/forgot-password')}
      />
      <Button title="Register" onPress={() => router.push('/register')} />
      <Status />
    </Screen>
  );
}
