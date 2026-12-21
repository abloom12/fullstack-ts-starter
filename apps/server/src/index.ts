import { createAuth } from '@acme/auth';
import { createProfileService } from '@acme/core';
import { createProfileStore, createDatabase, createPool } from '@acme/db';
import { createTransport } from 'nodemailer';

import { readSettings } from './config.ts';
import { createServer } from './server.ts';

const settings = readSettings();
const pool = createPool(settings.DATABASE_URL);
pool.on('error', () => console.error('Lost idle database connection'));
const probe = { text: 'select 1', query_timeout: 2000 };
const mailer = createTransport({
  host: settings.SMTP_HOST,
  port: settings.SMTP_PORT,
  secure: settings.SMTP_SECURE,
  ...(settings.SMTP_USER &&
    settings.SMTP_PASSWORD && {
      requireTLS: !settings.SMTP_SECURE,
      auth: { user: settings.SMTP_USER, pass: settings.SMTP_PASSWORD },
    }),
});
const database = createDatabase(pool);
const auth = createAuth({
  database,
  socialProviders: settings.socialProviders,
  secret: settings.BETTER_AUTH_SECRET,
  baseURL: settings.BETTER_AUTH_URL,
  mobileAPI: settings.MOBILE_API_URL,
  sendMail: (message) =>
    mailer.sendMail({ from: settings.SMTP_FROM, ...message }),
});
const server = createServer(() => pool.query(probe), {
  origin: settings.BETTER_AUTH_URL,
  services: { profile: createProfileService(createProfileStore(database)) },
  providers: auth.providers,
  handler: auth.handler,
  readViewer: auth.readViewer,
});
server.addHook('onClose', async () => {
  await auth.drain();
  await pool.end();
});
const address = await server.listen({
  host: settings.HOST,
  port: settings.PORT,
});
console.log(`API listening at ${address}`);
