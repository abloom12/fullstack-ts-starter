import { createTransport } from 'nodemailer';

import { createApplication } from './application.ts';
import { readSettings } from './config.ts';
const settings = readSettings();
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
const { server } = createApplication(settings, (message) =>
  mailer.sendMail({ from: settings.SMTP_FROM, ...message }),
);
await server.listen({
  host: settings.HOST,
  port: settings.PORT,
});

function shutdown() {
  server.log.info('Draining requests');
  void server.close().catch(() => {
    server.log.error('Server shutdown failed');
    process.exitCode = 1;
  });
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
