import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile();

export const serverPort = Number(process.env.E2E_SERVER_PORT ?? 4174);
export const apiURL = 'http://127.0.0.1:' + serverPort;
