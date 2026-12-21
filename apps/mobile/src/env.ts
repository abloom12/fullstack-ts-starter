import { z } from 'zod';

export const scheme = 'acme';

const origin = z.url({ protocol: /^https?$/, normalize: true });

export function apiOrigin() {
  const api = origin.safeParse(process.env.EXPO_PUBLIC_API_URL);
  if (!api.success || api.data !== `${new URL(api.data).origin}/`) {
    throw new Error('Invalid EXPO_PUBLIC_API_URL');
  }
  return api.data;
}
