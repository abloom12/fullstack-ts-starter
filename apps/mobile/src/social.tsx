import { supportedProviders, type SocialProvider } from '@acme/core/domain';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from 'react-native';

import { auth } from './auth';
import { scheme } from './env';
import { Alert } from './form';
import { sessionOptions } from './session';

export function SocialSignIn({ providers }: { providers: string[] }) {
  const client = useQueryClient();
  const signIn = useMutation({
    mutationFn: async (provider: SocialProvider) => {
      // The browser returns to the same app link on success and denial.
      // Only the existing session guard can open home.
      const callbackURL = scheme + '://';
      const result = await auth.signIn.social({
        provider,
        callbackURL,
        errorCallbackURL: callbackURL,
      });
      if (result.error || !(await client.fetchQuery(sessionOptions)))
        throw new Error('Sign-in incomplete');
    },
  });
  return (
    <>
      {signIn.isError && (
        <Alert>
          Sign-in did not finish. Please try again or use your password.
        </Alert>
      )}
      {supportedProviders.map(
        ({ id: provider, label }) =>
          providers.includes(provider) && (
            <Button
              key={provider}
              disabled={signIn.isPending}
              onPress={() => signIn.mutate(provider)}
              title={'Continue with ' + label}
            />
          ),
      )}
    </>
  );
}
