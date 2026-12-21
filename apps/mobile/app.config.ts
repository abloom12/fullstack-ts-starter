import type { ExpoConfig } from 'expo/config';

import { apiOrigin, scheme } from './src/env.ts';

export default function config(): ExpoConfig {
  apiOrigin();
  return {
    name: 'Fullstack Starter',
    slug: 'fullstack-starter',
    scheme,
    platforms: ['ios', 'android'],
    userInterfaceStyle: 'automatic',
    plugins: ['expo-router', 'expo-secure-store'],
  };
}
