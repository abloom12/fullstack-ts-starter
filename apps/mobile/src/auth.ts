import { expoClient } from '@better-auth/expo/client';
import { createAuthClient } from 'better-auth/react';
import * as SecureStore from 'expo-secure-store';

import { apiOrigin, scheme } from './env';

export const auth = createAuthClient({
  baseURL: apiOrigin(),
  // Keep the allowlisted origin stable even when Expo adds a development host.
  fetchOptions: { headers: { origin: scheme + '://' } },
  plugins: [
    expoClient({
      scheme,
      storagePrefix: scheme,
      storage: SecureStore,
      disableCache: true,
    }),
  ],
});

export const verificationCallback = `${scheme}://verify-email?verified=1`;
