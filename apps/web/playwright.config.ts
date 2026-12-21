import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  use: { baseURL },
  webServer: [
    {
      command: 'pnpm --filter @acme/server start',
      url: 'http://127.0.0.1:3000/api/trpc/status',
    },
    {
      command:
        'pnpm exec vite preview --host 127.0.0.1 --port 4173 --strictPort',
      url: baseURL,
    },
  ],
});
