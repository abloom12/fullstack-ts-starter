import { supportedProviders, type SocialProvider } from '@acme/core/domain';
import { useMutation, useQuery } from '@tanstack/react-query';

import { useTRPC } from './app';
import { auth } from './auth';

export function SocialSignIn() {
  const trpc = useTRPC();
  const status = useQuery(
    trpc.status.queryOptions(undefined, { retry: false }),
  );
  const signIn = useMutation({
    mutationFn: async (provider: SocialProvider) => {
      const result = await auth.signIn.social({
        provider,
        callbackURL: '/home',
        errorCallbackURL: '/sign-in',
      });
      if (result.error) throw result.error;
    },
  });
  const failed =
    signIn.isError || new URLSearchParams(window.location.search).has('error');
  return (
    <>
      {failed && (
        <p role="alert" className="mt-4">
          Sign-in did not finish. Please try again or use your password.
        </p>
      )}
      {supportedProviders.map(
        ({ id: provider, label }) =>
          status.data?.providers?.includes(provider) && (
            <button
              className="mt-3 w-full rounded-lg border border-[var(--line)] p-3"
              type="button"
              key={provider}
              disabled={signIn.isPending}
              onClick={() => signIn.mutate(provider)}
            >
              Continue with {label}
            </button>
          ),
      )}
    </>
  );
}
