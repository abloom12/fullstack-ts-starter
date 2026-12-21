import { createPool } from '@acme/db';

import { readSettings } from './config.ts';
import { createServer } from './server.ts';

const settings = readSettings();
const pool = createPool(settings.DATABASE_URL);
pool.on('error', () => console.error('Lost idle database connection'));
const probe = { text: 'select 1', query_timeout: 2000 };
const server = createServer(() => pool.query(probe));
server.addHook('onClose', () => pool.end());
const address = await server.listen({
  host: settings.HOST,
  port: settings.PORT,
});
console.log(`API listening at ${address}`);
