import { execFileSync } from 'node:child_process';

import './infra.mjs';

// Only the starter database in this Compose project can be dropped.
const postgres = ['compose', 'exec', '-T', 'postgres'];
execFileSync(
  'docker',
  [...postgres, 'dropdb', '-U', 'starter', '--force', 'starter'],
  { stdio: 'inherit' },
);
execFileSync('docker', [...postgres, 'createdb', '-U', 'starter', 'starter'], {
  stdio: 'inherit',
});
execFileSync('pnpm', ['db:migrate'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    DATABASE_URL:
      'postgresql://starter:starter@127.0.0.1:' +
      process.env.POSTGRES_PORT +
      '/starter',
  },
});
