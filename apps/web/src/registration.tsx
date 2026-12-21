import {
  emailSchema,
  minPasswordLength,
  registrationSchema,
} from '@acme/core/domain';
import { useState } from 'react';

import { auth } from './auth';
import { useAppForm } from './form';

const callbackURL = '/verify-email?verified=1';

function Inbox({ email }: { email: string }) {
  return (
    <>
      <h1>Check your inbox</h1>
      <p>
        If <strong>{email}</strong> needs verification, look for an email with a
        link to confirm your address.
      </p>
      <a href="/verify-email" className="mt-5 inline-block">
        Request another email
      </a>
    </>
  );
}

export function Registration() {
  const [email, setEmail] = useState('');
  const [failed, setFailed] = useState(false);
  const form = useAppForm({
    defaultValues: { name: '', email: '', password: '' },
    validators: { onSubmit: registrationSchema },
    onSubmit: async ({ value }) => {
      setFailed(false);
      const account = registrationSchema.parse(value);
      try {
        const result = await auth.signUp.email({ ...account, callbackURL });
        if (result.error) setFailed(true);
        else setEmail(account.email);
      } catch {
        setFailed(true);
      }
    },
  });
  if (email) return <Inbox email={email} />;
  return (
    <>
      <h1>Create your account</h1>
      <p>Use one account on web and mobile.</p>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.AppField name="name">
          {(field) => <field.TextField label="Name" autoComplete="name" />}
        </form.AppField>
        <form.AppField name="email">
          {(field) => (
            <field.TextField
              label="Email address"
              type="email"
              autoComplete="email"
            />
          )}
        </form.AppField>
        <form.AppField name="password">
          {(field) => (
            <field.TextField
              label="Password"
              autoComplete="new-password"
              type="password"
              hint={`At least ${minPasswordLength} characters`}
            />
          )}
        </form.AppField>
        {failed && (
          <p role="alert">Could not create your account. Please try again.</p>
        )}
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(pending) => (
            <button className="primary" disabled={pending} type="submit">
              {pending ? 'Creating account…' : 'Create account'}
            </button>
          )}
        </form.Subscribe>
      </form>
      <p className="mt-5">
        Already registered? <a href="/sign-in">Sign in</a>
      </p>
    </>
  );
}

export function Verification() {
  const query = new URLSearchParams(window.location.search);
  const [email, setEmail] = useState('');
  const [failed, setFailed] = useState(false);
  const form = useAppForm({
    defaultValues: { email: '' },
    onSubmit: async ({ value }) => {
      setFailed(false);
      try {
        const result = await auth.sendVerificationEmail({
          email: value.email.trim(),
          callbackURL,
        });
        if (result.error) setFailed(true);
        else setEmail(value.email.trim());
      } catch {
        setFailed(true);
      }
    },
  });
  if (!query.has('error') && query.get('verified') === '1')
    return (
      <>
        <h1>Email verified</h1>
        <p>Your account is ready to use.</p>
        <a className="mt-5 inline-block" href="/sign-in">
          Sign in
        </a>
      </>
    );
  if (email) return <Inbox email={email} />;
  return (
    <>
      <h1>Request a new link</h1>
      <p>
        {query.has('error')
          ? 'That verification link is invalid or expired. '
          : ''}
        Enter the email address you used to register.
      </p>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.AppField name="email" validators={{ onSubmit: emailSchema }}>
          {(field) => (
            <field.TextField
              label="Email address"
              type="email"
              autoComplete="email"
            />
          )}
        </form.AppField>
        {failed && (
          <p role="alert">Could not request a new link. Please try again.</p>
        )}
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(pending) => (
            <button className="primary" disabled={pending} type="submit">
              {pending ? 'Sending…' : 'Resend email'}
            </button>
          )}
        </form.Subscribe>
      </form>
    </>
  );
}
