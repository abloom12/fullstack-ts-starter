import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

import { readPort } from '../port';

const local = existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')) : {};
function port(key: string, fallback: number) {
  return readPort(key, process.env[key] ?? local[key] ?? fallback);
}

export const serverPort = port('E2E_SERVER_PORT', 4174);
export const webPort = port('E2E_WEB_PORT', 4173);
export const mailpit = 'http://127.0.0.1:' + port('MAILPIT_UI_PORT', 8025);
export const apiURL = 'http://127.0.0.1:' + serverPort;
