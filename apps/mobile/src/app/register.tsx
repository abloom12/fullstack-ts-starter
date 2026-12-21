import { registrationSchema } from '@acme/core/domain';
import { useState } from 'react';
import { Button } from 'react-native';

import { auth, verificationCallback } from '../auth';
import { Alert, Screen, useAppForm } from '../form';
import { Inbox } from '../inbox';

export default function Register() {
  const [failed, setFailed] = useState(false);
  const [email, setEmail] = useState('');
  const form = useAppForm({
    defaultValues: { name: '', email: '', password: '' },
    validators: { onSubmit: registrationSchema },
    onSubmit: async ({ value }) => {
      setFailed(false);
      const account = registrationSchema.parse(value);
      try {
        const result = await auth.signUp.email({
          ...account,
          callbackURL: verificationCallback,
        });
        if (result.error) setFailed(true);
        else {
          form.reset();
          setEmail(account.email);
        }
      } catch {
        setFailed(true);
      }
    },
  });
  if (email) return <Inbox email={email} />;
  return (
    <Screen title="Create your account">
      <form.AppField name="name">
        {(field) => (
          <field.TextField
            label="Name"
            autoComplete="name"
            autoCapitalize="words"
          />
        )}
      </form.AppField>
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
            autoComplete="new-password"
            secureTextEntry
          />
        )}
      </form.AppField>
      {failed && (
        <Alert>
          Could not create your account. Check your connection and try again.
        </Alert>
      )}
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(pending) => (
          <Button
            title={pending ? 'Creating account…' : 'Create account'}
            disabled={pending}
            onPress={() => void form.handleSubmit()}
          />
        )}
      </form.Subscribe>
    </Screen>
  );
}
