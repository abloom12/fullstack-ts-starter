import { existsSync } from 'node:fs';

import { defineConfig } from 'drizzle-kit';
import { z } from 'zod';

const envFile = '../../apps/server/.env';
if (existsSync(envFile)) process.loadEnvFile(envFile);
const url = z
  .url({ protocol: /^postgres(ql)?$/, hostname: /.+/ })
  .safeParse(process.env.DATABASE_URL);
if (!url.success) throw new Error('Invalid DATABASE_URL');
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schemas/*.ts',
  out: './drizzle',
  dbCredentials: { url: url.data },
});
