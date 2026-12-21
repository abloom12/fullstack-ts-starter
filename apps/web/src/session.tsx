import { signInSchema } from '@acme/core/domain';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Outlet } from '@tanstack/react-router';
import { createContext, use, useState, useEffect } from 'react';

import { DataProvider, useTRPC, endSession } from './app';
import { auth } from './auth';
import { useAppForm } from './form';
import { SocialSignIn } from './social';

export function SignIn() {
  const [error, setError] = useState('');
  const reason = new URLSearchParams(window.location.search).get('reason');
  const form = useAppForm({
    defaultValues: { email: '', password: '' },
    validators: { onSubmit: signInSchema },
    onSubmit: async ({ value }) => {
      setError('');
      try {
        const result = await auth.signIn.email(signInSchema.parse(value));
        if (!result.error) window.location.replace('/home');
        else setError(result.error.code ?? 'unknown');
      } catch {
        setError('network');
      }
    },
  });
  return (
    <>
      <h1>Sign in</h1>
      {!error && reason === 'expired' && (
        <p role="alert">No active session. Sign in again to continue.</p>
      )}
      {reason === 'signed-out' && <p role="status">You have signed out.</p>}
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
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
              type="password"
              autoComplete="current-password"
            />
          )}
        </form.AppField>
        {error && (
          <p role="alert">
            {error === 'INVALID_EMAIL_OR_PASSWORD' ? (
              'Incorrect email address or password.'
            ) : error === 'EMAIL_NOT_VERIFIED' ? (
              <>
                Verify your email first.{' '}
                <a href="/verify-email">Request another email</a>
              </>
            ) : (
              'Could not sign in. Please try again.'
            )}
          </p>
        )}
        <form.AppForm>
          <form.Submit label="Sign in" pendingLabel="Signing in…" />
        </form.AppForm>
      </form>
      <SocialSignIn />
      <div className="mt-5 flex flex-wrap justify-between gap-3">
        <a href="/forgot-password">Forgot password?</a>
        <a href="/">Create an account</a>
      </div>
    </>
  );
}

const SignOut = createContext<(() => void) | undefined>(undefined);

export function Authenticated() {
  const session = auth.useSession();
  const queryClient = useQueryClient();
  const sessionId = session.data?.session.id;
  // Keep the action alive even if a session refresh removes the current user.
  const [signOutState, setSignOutState] = useState<{
    sessionId: string;
    status: 'pending' | 'failed';
  }>();
  async function signOut() {
    if (!sessionId) return;
    setSignOutState({ sessionId, status: 'pending' });
    const result = await auth.signOut().catch(() => null);
    if (result?.data?.success) endSession(queryClient, 'signed-out');
    else setSignOutState({ sessionId, status: 'failed' });
  }
  const signingOut = signOutState?.status === 'pending';
  const ended =
    !signingOut &&
    !session.isPending &&
    !session.data &&
    (!session.error || session.error.status === 401);
  useEffect(() => {
    if (ended) endSession(queryClient, 'expired');
  }, [ended, queryClient]);
  const expiresAt = session.data?.session.expiresAt.getTime();
  const { refetch } = session;
  useEffect(() => {
    if (!expiresAt) return;
    const timer = window.setTimeout(
      () => void refetch(),
      expiresAt - Date.now(),
    );
    return () => window.clearTimeout(timer);
  }, [expiresAt, refetch]);

  if (signingOut) return <p role="status">Signing out…</p>;
  if (signOutState?.status === 'failed' && signOutState.sessionId === sessionId)
    return (
      <>
        <p role="alert">Could not sign out. Please try again.</p>
        <button type="button" onClick={() => void signOut()}>
          Sign out
        </button>
        <a href="/home" className="mt-5 block w-fit">
          Back to home
        </a>
      </>
    );
  if (session.error && !ended)
    return (
      <>
        <p role="alert">Could not check your session.</p>
        <button type="button" onClick={() => void session.refetch()}>
          Retry
        </button>
      </>
    );
  if (!sessionId) return <p role="status">Checking session…</p>;
  return (
    <DataProvider key={sessionId} sessionId={sessionId}>
      <SignOut value={() => void signOut()}>
        <Outlet />
      </SignOut>
    </DataProvider>
  );
}

export function Home() {
  const signOut = use(SignOut);
  const trpc = useTRPC();
  const viewer = useQuery(
    trpc.viewer.queryOptions(undefined, { retry: false }),
  );
  if (viewer.isError)
    return (
      <>
        <p role="alert">Could not load your account.</p>
        <button type="button" onClick={() => void viewer.refetch()}>
          Retry
        </button>
      </>
    );
  if (!viewer.data) return <p role="status">Loading account…</p>;
  return (
    <>
      <h1>Welcome, {viewer.data.name}</h1>
      <p>{viewer.data.email}</p>
      <a href="/profile" className="mt-5 block w-fit">
        Edit profile
      </a>
      <a href="/sessions" className="mt-3 block w-fit">
        Manage sessions
      </a>
      <button type="button" className="mt-5" onClick={signOut}>
        Sign out
      </button>
    </>
  );
}
