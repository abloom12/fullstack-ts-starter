import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

import { z } from 'zod';

const local = existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')) : {};
function port(key: string, fallback: number) {
  const result = z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .safeParse(process.env[key] ?? local[key] ?? fallback);
  if (!result.success) throw new Error('Invalid ' + key);
  return result.data;
}

export const serverPort = port('E2E_SERVER_PORT', 4174);
export const webPort = port('E2E_WEB_PORT', 4173);
export const mailpit = 'http://127.0.0.1:' + port('MAILPIT_UI_PORT', 8025);
export const apiURL = 'http://127.0.0.1:' + serverPort;
