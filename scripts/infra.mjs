import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

import { z } from 'zod';

if (existsSync('.env')) process.loadEnvFile();
const port = z.coerce.number().int().min(1).max(65535);
const result = z
  .object({
    POSTGRES_PORT: port,
    MAILPIT_SMTP_PORT: port,
    MAILPIT_UI_PORT: port,
  })
  .safeParse(process.env);
if (!result.success) {
  throw new Error(
    'Invalid infrastructure settings: ' +
      result.error.issues.map((issue) => issue.path.join('.')).join(', '),
  );
}
execFileSync('docker', ['compose', 'up', '-d', '--wait'], { stdio: 'inherit' });
