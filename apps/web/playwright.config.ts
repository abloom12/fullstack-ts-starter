import { defineConfig } from '@playwright/test';

const webPort = Number(process.env.E2E_WEB_PORT ?? 4173);
const serverPort = Number(process.env.E2E_SERVER_PORT ?? 4174);
const baseURL = 'http://127.0.0.1:' + webPort;
const apiURL = 'http://127.0.0.1:' + serverPort;

export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  use: { baseURL },
  webServer: process.env.E2E_DEPLOYMENT
    ? []
    : [
        {
          command: 'pnpm --filter @acme/server start',
          env: {
            NODE_ENV: 'test',
            PORT: String(serverPort),
            BETTER_AUTH_URL: baseURL,
            MOBILE_API_URL: apiURL,
            GITHUB_CLIENT_ID: 'test-github',
            GITHUB_CLIENT_SECRET: 'test-only',
          },
          url: apiURL + '/health/ready',
        },
        {
          command: `pnpm exec vite preview --host 127.0.0.1 --port ${webPort} --strictPort`,
          env: { API_PROXY_TARGET: apiURL },
          url: baseURL,
        },
      ],
});
