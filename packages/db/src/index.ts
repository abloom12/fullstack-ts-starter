import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

export function createPool(connectionString: string) {
  return new pg.Pool({ connectionString, connectionTimeoutMillis: 2000 });
}

export { createProfileStore } from './adapters/profile.ts';
export * as authSchema from './schemas/auth.ts';

export function createDatabase(pool: pg.Pool) {
  return drizzle(pool);
}
