import { execFileSync } from 'node:child_process';
import { randomInt, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  existsSync,
  linkSync,
  lstatSync,
  readFileSync,
  readdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import util from 'node:util';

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

const blockSize = 10;
const firstBlock = 1200;
const endBlock = 3200;
const composeFile = 'docker-compose.yml';
const stateFile = 'starter-worktree.json';

function readState(directory) {
  const file = join(directory, stateFile);
  if (!existsSync(file)) return;
  const invalid = new Error(
    `Invalid worktree state. Restore ${file} from backup.`,
  );
  let state;
  try {
    state = JSON.parse(read(file));
  } catch {
    throw invalid;
  }
  if (
    !/^starter-[a-f0-9-]{36}$/.test(state?.project) ||
    !Number.isInteger(state.start) ||
    state.start % blockSize !== 0 ||
    state.start / blockSize < firstBlock ||
    state.start / blockSize >= endBlock
  ) {
    throw invalid;
  }
  return state;
}

function saveState(directory, state) {
  const temp = join(directory, state.project + '.tmp');
  writeFileSync(temp, JSON.stringify(state), { flag: 'wx' });
  try {
    // Publish the complete record without replacing a concurrent allocation.
    linkSync(temp, join(directory, stateFile));
  } finally {
    unlinkSync(temp);
  }
}

function ports(start) {
  return {
    database: start,
    smtp: start + 1,
    mailpit: start + 2,
    api: start + 3,
    web: start + 4,
    testApi: start + 5,
    testWeb: start + 6,
    metro: start + 7,
  };
}

async function withPorts(numbers, action) {
  const sockets = [];
  try {
    for (const port of numbers) {
      const socket = createServer();
      sockets.push(socket);
      await once(socket.listen(port, '127.0.0.1'), 'listening');
    }
    return action?.();
  } finally {
    for (const socket of sockets) socket.close();
  }
}

// Hold the sockets until the reservation is visible to siblings.
async function allocate(directory) {
  const siblings = dirname(directory);
  for (let attempt = 0; attempt < 50; attempt++) {
    const start = randomInt(firstBlock, endBlock) * blockSize;
    try {
      const saved = await withPorts(Object.values(ports(start)), () => {
        const reserved = readdirSync(siblings).some(
          (name) => readState(join(siblings, name))?.start === start,
        );
        if (reserved) return;
        const state = { project: 'starter-' + randomUUID(), start };
        saveState(directory, state);
        return state;
      });
      if (saved) return saved;
    } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
    }
  }
  throw new Error('Could not reserve available loopback ports.');
}

async function checkAppPorts(start) {
  const { api, web, testApi, testWeb, metro } = ports(start);
  try {
    await withPorts([api, web, testApi, testWeb, metro]);
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    throw new Error(
      `Port ${error.port} is busy. Stop the app or test server using it before preparing again.`,
    );
  }
}

function settings({ project, start }) {
  const port = ports(start);
  const api = 'http://127.0.0.1:' + port.api;
  const web = existsSync('apps/web/.env.example');
  return {
    '.env': {
      COMPOSE_PROJECT_NAME: project,
      COMPOSE_FILE: composeFile,
      POSTGRES_PORT: port.database,
      MAILPIT_SMTP_PORT: port.smtp,
      MAILPIT_UI_PORT: port.mailpit,
    },
    'apps/server/.env': {
      DATABASE_URL: `postgresql://starter:starter@127.0.0.1:${port.database}/starter`,
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: port.smtp,
      PORT: port.api,
      MOBILE_API_URL: api,
      BETTER_AUTH_URL: web ? 'http://127.0.0.1:' + port.web : api,
    },
    'apps/web/.env': {
      API_PROXY_TARGET: api,
      WEB_PORT: port.web,
      E2E_SERVER_PORT: port.testApi,
      E2E_WEB_PORT: port.testWeb,
      MAILPIT_UI_PORT: port.mailpit,
    },
    'apps/mobile/.env': {
      EXPO_PUBLIC_API_URL: api,
      RCT_METRO_PORT: port.metro,
    },
  };
}

function readLocalEnv(file) {
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return;
  if (!stat.isFile() || stat.nlink !== 1) {
    throw new Error(`Use a private, unlinked copy of ${file}.`);
  }
  return util.parseEnv(read(file));
}

function configure(files) {
  const { parseEnv } = util;
  const local = Object.fromEntries(
    Object.keys(files).map((file) => [file, readLocalEnv(file)]),
  );
  // Setup loads the root env before Drizzle reads dotenv. An override can
  // replace even the DATABASE_URL passed explicitly to setup.
  for (const [source, env] of [
    ['shell', process.env],
    ['root .env', local['.env'] ?? {}],
  ]) {
    for (const key of [
      'COMPOSE_ENV_FILES',
      'DATABASE_URL',
      'DOTENV_CONFIG_PATH',
      'DOTENV_CONFIG_OVERRIDE',
    ]) {
      if (key in env)
        throw new Error(`Unset ${key} in the ${source} before preparing.`);
    }
  }
  const db = 'packages/db/.env';
  if (existsSync(db)) {
    checkOverrides(db, parseEnv(read(db)), {
      DATABASE_URL: files['apps/server/.env'].DATABASE_URL,
    });
  }
  const server = 'apps/server/.env';
  for (const [source, env] of [
    ['shell', process.env],
    [server, local[server] ?? {}],
  ]) {
    for (const key of ['SMTP_USER', 'SMTP_PASSWORD']) {
      if (key in env)
        throw new Error(
          `Conflicting ${key} in ${source}. Mailpit requires no credentials.`,
        );
    }
    if (
      'SMTP_SECURE' in env &&
      !/^(false|0|no|off|disabled|n)$/i.test(env.SMTP_SECURE)
    ) {
      throw new Error(
        `Conflicting SMTP_SECURE in ${source}. Mailpit requires SMTP_SECURE=false.`,
      );
    }
  }
  for (const [file, values] of Object.entries(files)) {
    const example = file + '.example';
    if (!existsSync(example)) continue;
    const existing = local[file];
    const current = existing ?? {};
    if (file === 'apps/web/.env' || file === 'apps/mobile/.env') {
      for (const suffix of [
        'local',
        'development',
        'development.local',
        'production',
        'production.local',
      ]) {
        const override = file + '.' + suffix;
        if (existsSync(override)) {
          checkOverrides(override, parseEnv(read(override)), values);
        }
      }
    }
    checkOverrides(file, current, values);
    const exported = Object.keys(values).find((key) => key in process.env);
    if (exported) throw new Error(`Unset exported ${exported} first.`);
    const additions = Object.entries({ ...parseEnv(read(example)), ...values })
      .filter(([key]) => !(key in current))
      .map(([key, value]) => key + '=' + value);
    if (!additions.length) continue;
    writeFileSync(file, (existing ? '\n' : '') + additions.join('\n') + '\n', {
      mode: 0o600,
      flag: existing ? 'a' : 'wx',
    });
  }
}

function checkOverrides(file, current, values) {
  for (const [key, value] of Object.entries(values)) {
    if (key in current && current[key] !== String(value)) {
      throw new Error(`Conflicting ${key} in ${file}. Expected ${value}`);
    }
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
  const saved = readState(directory);
  if (action === 'cleanup') {
    if (!saved) return;
    // Never select the project from a potentially copied or edited .env.
    execFileSync(
      'docker',
      [
        'compose',
        '-p',
        saved.project,
        '-f',
        composeFile,
        'down',
        '--volumes',
        '--remove-orphans',
      ],
      {
        stdio: 'inherit',
        env: { ...process.env, ...settings(saved)['.env'] },
      },
    );
    return;
  }
  checkPrerequisites(base);
  if (saved) await checkAppPorts(saved.start);
  const state = saved ?? (await allocate(directory));
  const files = settings(state);
  configure(files);
  execFileSync('pnpm', ['install', '--frozen-lockfile'], { stdio: 'inherit' });
  execFileSync('pnpm', ['run', 'setup'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: files['apps/server/.env'].DATABASE_URL,
    },
  });
  console.log(state.project);
  if (existsSync('apps/web/.env.example'))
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
