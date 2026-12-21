import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

for (const folder of ['.', 'apps/server', 'apps/web', 'apps/mobile']) {
  const file = folder + '/.env';
  const example = file + '.example';
  if (!existsSync(example)) continue;
  const exists = existsSync(file);
  let content = readFileSync(exists ? file : example, 'utf8');
  if (folder === 'apps/server' && !parseEnv(content).BETTER_AUTH_SECRET) {
    const secret = randomBytes(32).toString('hex');
    const blank = /^BETTER_AUTH_SECRET=$/m;
    content = blank.test(content)
      ? content.replace(blank, 'BETTER_AUTH_SECRET=' + secret)
      : content + '\nBETTER_AUTH_SECRET=' + secret + '\n';
  } else if (exists) continue;
  writeFileSync(file, content, { mode: 0o600 });
}

await import('./infra.mjs');
execFileSync(
  'pnpm',
  ['exec', 'turbo', 'run', 'build', '--filter=./packages/*'],
  { stdio: 'inherit' },
);
execFileSync('pnpm', ['db:migrate'], { stdio: 'inherit' });
