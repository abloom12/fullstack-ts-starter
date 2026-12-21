import type { ExpoConfig } from 'expo/config';

import { apiOrigin } from './src/env.ts';

export default function config(): ExpoConfig {
  apiOrigin();
  return {
    name: 'Fullstack Starter',
    slug: 'fullstack-starter',
    scheme: 'acme',
    platforms: ['ios', 'android'],
    plugins: ['expo-router'],
  };
}
