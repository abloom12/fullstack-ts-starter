import { expoClient } from '@better-auth/expo/client';
import { createAuthClient } from 'better-auth/react';
import * as SecureStore from 'expo-secure-store';

import { apiOrigin, scheme } from './env';

export const auth = createAuthClient({
  baseURL: apiOrigin(),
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
