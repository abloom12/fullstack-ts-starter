import { createAuth } from '@acme/auth';
import { createProfileService } from '@acme/core';
import { createProfileStore, createDatabase, createPool } from '@acme/db';

import type { readSettings } from './config.ts';
import { createServer } from './server.ts';

export function createApplication(
  settings: ReturnType<typeof readSettings>,
  sendMail: Parameters<typeof createAuth>[0]['sendMail'],
  stream?: { write(message: string): void },
) {
  const pool = createPool(settings.DATABASE_URL);
  const probe = { text: 'select 1', query_timeout: 2000 };
  const database = createDatabase(pool);
  const auth = createAuth({
    database,
    socialProviders: settings.socialProviders,
    secret: settings.BETTER_AUTH_SECRET,
    baseURL: settings.BETTER_AUTH_URL,
    mobileAPI: settings.MOBILE_API_URL,
    testMode: settings.NODE_ENV === 'test',
    onBackgroundError: (reqId) => {
      if (reqId) server.log.error({ reqId }, 'Account email delivery failed');
      else server.log.error('Authentication background task failed');
    },
    sendMail,
  });
  const server = createServer(
    () => pool.query(probe),
    {
      origin: settings.BETTER_AUTH_URL,
      services: { profile: createProfileService(createProfileStore(database)) },
      providers: auth.providers,
      handler: auth.handler,
      readViewer: auth.readViewer,
    },
    {
      mode: settings.NODE_ENV,
      ...(stream && { stream }),
      trustedProxies: settings.TRUSTED_PROXIES,
      logLevel: settings.LOG_LEVEL,
    },
  );
  pool.on('error', () => server.log.error('Lost idle database connection'));
  server.addHook('onClose', async () => {
    await auth.drain();
    await pool.end();
  });
  return { server, drain: auth.drain };
}
