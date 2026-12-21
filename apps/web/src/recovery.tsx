import {
  emailSchema,
  minPasswordLength,
  passwordSchema,
} from '@acme/core/domain';
import { useEffect, useState } from 'react';

import { auth } from './auth';
import { useAppForm } from './form';

export function Recovery() {
  const resetting = window.location.pathname === '/reset-password';
  const [token, setToken] = useState(() => {
    const query = new URLSearchParams(window.location.search);
    return resetting && !query.has('error') ? query.get('token') : null;
  });
  useEffect(() => {
    if (resetting)
      window.history.replaceState(window.history.state, '', '/reset-password');
  }, [resetting]);
  return (
    <>
      {token ? (
        <ResetPassword token={token} onInvalid={() => setToken(null)} />
      ) : (
        <RequestReset invalid={resetting} />
      )}
      <a href="/sign-in" className="mt-5 inline-block">
        Sign in
      </a>
    </>
  );
}

function RequestReset({ invalid }: { invalid: boolean }) {
  const [status, setStatus] = useState<'ready' | 'failed' | 'sent'>('ready');
  const form = useAppForm({
    defaultValues: { email: '' },
    onSubmit: async ({ value }) => {
      setStatus('ready');
      try {
        const result = await auth.requestPasswordReset({
          email: value.email.trim(),
          redirectTo: '/reset-password',
        });
        setStatus(result.error ? 'failed' : 'sent');
      } catch {
        setStatus('failed');
      }
    },
  });
  if (status === 'sent')
    return (
      <>
        <h1>Check your inbox</h1>
        <p>
          If an account exists for that address, you’ll receive a password reset
          link.
        </p>
        <button
          className="mt-5 block"
          type="button"
          onClick={() => setStatus('ready')}
        >
          Request another link
        </button>
      </>
    );
  return (
    <>
      <h1>Reset your password</h1>
      {invalid && (
        <p role="alert">That link is invalid or expired. Request a new link.</p>
      )}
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
        {status === 'failed' && (
          <p role="alert">Could not send a link. Please try again.</p>
        )}
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(pending) => (
            <button className="primary" disabled={pending} type="submit">
              {pending ? 'Sending…' : 'Send reset link'}
            </button>
          )}
        </form.Subscribe>
      </form>
    </>
  );
}

function ResetPassword({
  token,
  onInvalid,
}: {
  token: string;
  onInvalid: () => void;
}) {
  const [status, setStatus] = useState<'ready' | 'failed' | 'saved'>('ready');
  const form = useAppForm({
    defaultValues: { newPassword: '' },
    onSubmit: async ({ value }) => {
      setStatus('ready');
      try {
        const result = await auth.resetPassword({
          token,
          newPassword: value.newPassword,
        });
        if (result.error?.code === 'INVALID_TOKEN') return onInvalid();
        if (result.error) setStatus('failed');
        else {
          form.reset();
          setStatus('saved');
        }
      } catch {
        setStatus('failed');
      }
    },
  });
  if (status === 'saved') return <h1>Password changed</h1>;
  return (
    <>
      <h1>Choose a new password</h1>
      <p>Changing your password signs you out on all devices.</p>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.AppField
          name="newPassword"
          validators={{ onSubmit: passwordSchema }}
        >
          {(field) => (
            <field.TextField
              label="New password"
              type="password"
              autoComplete="new-password"
              hint={`At least ${minPasswordLength} characters`}
            />
          )}
        </form.AppField>
        {status === 'failed' && (
          <p role="alert">Could not save your password. Please try again.</p>
        )}
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(pending) => (
            <button className="primary" disabled={pending} type="submit">
              {pending ? 'Saving…' : 'Save new password'}
            </button>
          )}
        </form.Subscribe>
      </form>
    </>
  );
}
