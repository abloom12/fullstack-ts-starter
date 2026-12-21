import { execFileSync } from 'node:child_process';
import { randomInt, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { parseEnv } from 'node:util';

const read = (path) => readFileSync(path, 'utf8');
const output = (command, ...args) =>
  execFileSync(command, args, { encoding: 'utf8' }).trim();

function checkPrerequisites(base) {
  let sha;
  try {
    sha = output(
      'git',
      'rev-parse',
      '--verify',
      '--quiet',
      '--end-of-options',
      base + '^{commit}',
    );
  } catch {
    throw new Error(
      `Cannot resolve integration base ${base}. Fetch it or pass a local commit.`,
    );
  }
  try {
    output('git', 'merge-base', '--is-ancestor', sha, 'HEAD');
  } catch {
    throw new Error(`HEAD does not include ${base} (${sha}). Merge it first.`);
  }
  const node = read('.nvmrc').trim();
  const { packageManager } = JSON.parse(read('package.json'));
  const active = output('node', '--version');
  if (process.versions.node !== node || active !== 'v' + node) {
    throw new Error(
      `Node.js ${process.version} is running, PATH selects ${active}. Use Node.js ${node} (nvm install && nvm use) and ${packageManager}.`,
    );
  }
  let pnpm;
  try {
    pnpm = output('pnpm', '--version');
  } catch {
    throw new Error(`Install or activate ${packageManager} on PATH.`);
  }
  if ('pnpm@' + pnpm !== packageManager) {
    throw new Error(
      'Found pnpm@' + pnpm + '. Activate ' + packageManager + '.',
    );
  }
  console.log('Base ' + sha + ', Node.js ' + node + ', ' + packageManager);
  try {
    output('docker', 'compose', 'version');
    output('docker', 'info', '--format', '{{.ServerVersion}}');
  } catch {
    throw new Error('Install Docker with Compose and start the Docker Engine.');
  }
}

const stateFile = 'starter-worktree.json';

// Hold the sockets through publication. Also skip blocks reserved by siblings
// whose dev servers or containers are currently stopped.
async function allocate(directory) {
  const siblings = dirname(directory);
  for (let attempt = 0; attempt < 50; attempt++) {
    const start = randomInt(1200, 3200) * 10;
    const sockets = [];
    try {
      for (let i = 0; i < 8; i++) {
        const socket = createServer();
        sockets.push(socket);
        await once(socket.listen(start + i, '127.0.0.1'), 'listening');
      }
      const reserved = readdirSync(siblings).some((name) => {
        const file = join(siblings, name, stateFile);
        return existsSync(file) && JSON.parse(read(file)).start === start;
      });
      if (reserved) continue;
      const state = { project: 'starter-' + randomUUID(), start };
      writeFileSync(join(directory, stateFile), JSON.stringify(state), {
        flag: 'wx',
      });
      return state;
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
    } finally {
      for (const socket of sockets) socket.close();
    }
  }
  throw new Error('Could not reserve eight available loopback ports.');
}

function settings({ project, start }) {
  const api = 'http://127.0.0.1:' + (start + 3);
  return {
    '.env': {
      COMPOSE_PROJECT_NAME: project,
      POSTGRES_PORT: start,
      MAILPIT_SMTP_PORT: start + 1,
      MAILPIT_UI_PORT: start + 2,
    },
    'apps/server/.env': {
      DATABASE_URL:
        'postgresql://starter:starter@127.0.0.1:' + start + '/starter',
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: start + 1,
      PORT: start + 3,
      MOBILE_API_URL: api,
      BETTER_AUTH_URL: 'http://127.0.0.1:' + (start + 4),
    },
    'apps/web/.env': {
      API_PROXY_TARGET: api,
      WEB_PORT: start + 4,
      E2E_SERVER_PORT: start + 5,
      E2E_WEB_PORT: start + 6,
      MAILPIT_UI_PORT: start + 2,
    },
    'apps/mobile/.env': {
      EXPO_PUBLIC_API_URL: api,
      RCT_METRO_PORT: start + 7,
    },
  };
}

function configure(files) {
  const root = existsSync('.env') ? parseEnv(read('.env')) : {};
  // Setup loads the root env before migrating. A database override there
  // would take precedence over the isolated server configuration.
  for (const key of ['COMPOSE_FILE', 'COMPOSE_ENV_FILES', 'DATABASE_URL']) {
    if (key in process.env || key in root) {
      throw new Error(
        `Unset ${key} in the shell and root .env before preparing.`,
      );
    }
  }
  for (const [file, values] of Object.entries(files)) {
    const example = file + '.example';
    if (!existsSync(example)) continue;
    const existing = lstatSync(file, { throwIfNoEntry: false });
    if (existing && (!existing.isFile() || existing.nlink !== 1)) {
      throw new Error(`Use a private, unlinked copy of ${file}.`);
    }
    const current = existing ? parseEnv(read(file)) : {};
    const defaults = parseEnv(read(example));
    const additions = [];
    for (const [key, value] of Object.entries(values)) {
      if (key in process.env)
        throw new Error('Unset exported ' + key + ' first.');
      if (key in current) {
        if (current[key] !== String(value)) {
          throw new Error(
            'Conflicting ' + key + ' in ' + file + '. Expected ' + value,
          );
        }
      } else {
        additions.push(key + '=' + value);
      }
    }
    for (const [key, value] of Object.entries(defaults)) {
      if (!(key in current || key in values)) additions.push(key + '=' + value);
    }
    if (!additions.length) continue;
    writeFileSync(file, (existing ? '\n' : '') + additions.join('\n') + '\n', {
      mode: 0o600,
      flag: existing ? 'a' : 'wx',
    });
  }
}

async function main() {
  const [action, base, ...extra] = process.argv.slice(2);
  if (
    extra.length ||
    !((action === 'prepare' && base) || (action === 'cleanup' && !base))
  ) {
    throw new Error(
      'Usage: node scripts/worktree.mjs prepare <base> | cleanup',
    );
  }
  const directory = output('git', 'rev-parse', '--absolute-git-dir');
  const common = output(
    'git',
    'rev-parse',
    '--path-format=absolute',
    '--git-common-dir',
  );
  if (
    directory === common ||
    process.cwd() !== output('git', 'rev-parse', '--show-toplevel')
  ) {
    throw new Error('Run at the root of a linked Git worktree.');
  }
  const file = join(directory, stateFile);
  if (action === 'cleanup') {
    if (!existsSync(file)) return;
    const state = JSON.parse(read(file));
    // Never select the project from a potentially copied or edited .env.
    execFileSync(
      'docker',
      [
        'compose',
        '-p',
        state.project,
        '-f',
        'docker-compose.yml',
        'down',
        '--volumes',
      ],
      {
        stdio: 'inherit',
        env: { ...process.env, ...settings(state)['.env'] },
      },
    );
    return;
  }
  checkPrerequisites(base);
  const state = existsSync(file)
    ? JSON.parse(read(file))
    : await allocate(directory);
  const files = settings(state);
  configure(files);
  execFileSync('pnpm', ['install', '--frozen-lockfile'], { stdio: 'inherit' });
  execFileSync('pnpm', ['run', 'setup'], { stdio: 'inherit' });
  console.log(state.project);
  console.log('Web', files['apps/server/.env'].BETTER_AUTH_URL);
  console.log('API', files['apps/server/.env'].MOBILE_API_URL);
  console.log('Mailpit', 'http://127.0.0.1:' + files['.env'].MAILPIT_UI_PORT);
}

try {
  await main();
} catch (error) {
  console.error(
    error.code === 'ENOENT' && error.syscall?.startsWith('spawn')
      ? `Missing ${error.path} on PATH.`
      : error.message,
  );
  console.error(
    'Fix the problem and retry. Use node scripts/worktree.mjs cleanup to discard local services and data.',
  );
  process.exitCode = 1;
}
