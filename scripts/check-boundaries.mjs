import { existsSync, globSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { posix, sep, resolve, relative } from 'node:path';

import * as ts from 'typescript/ast';
import { API } from 'typescript/sync';

const { dirname, join } = posix;
const workspace = new Map();
for (const file of globSync('{packages,apps}/*/package.json')) {
  workspace.set(
    dirname(file.replaceAll(sep, '/')),
    JSON.parse(readFileSync(file, 'utf8')),
  );
}

const diagnostics = new Set();
function report(location, dependency, rule) {
  diagnostics.add(`${location}: ${dependency} — ${rule}`);
  process.exitCode = 1;
}

const coreRule = 'Core may depend only on Zod at runtime';
const apiRule =
  'API must use services instead of the database package or drivers';
using parser = new API();

function belongsTo(path, root) {
  return path === root || path.startsWith(root + '/');
}

const databaseDrivers = ['pg', 'drizzle-orm'];
const serverModules = [
  '@trpc/server',
  ...databaseDrivers,
  'fastify',
  '@fastify',
  'nodemailer',
  'better-auth',
  '@better-auth/expo',
];

// Package exports point at build output. Check the corresponding source even
// before the first build, keeping foo.ts distinct from foo/index.ts.
function moduleId(path) {
  return path
    .replace('/dist/', '/src/')
    .replace(/\.([cm])ts$/, '.$1js')
    .replace(/(?:\.d)?\.[jt]sx?$/, '');
}

const entries = new Map();
for (const [dir, manifest] of workspace) {
  checkDependencies(dir, manifest);
  for (const [key, entry] of Object.entries(manifest.exports ?? {})) {
    const file = typeof entry === 'string' ? entry : entry?.default;
    if (file)
      entries.set(manifest.name + key.slice(1), moduleId(join(dir, file)));
  }
}
const barrels = new Set(entries.values());
const coreName = workspace.get('packages/core')?.name;
const domainName = coreName + '/domain';
const domain = entries.get(domainName);
const services = 'packages/core/src/services';
if (
  domain &&
  (domain === entries.get(coreName) || belongsTo(domain, services))
) {
  report(
    'packages/core/package.json exports',
    domainName,
    'The domain entry point must not expose core services',
  );
}

function checkDependencies(dir, manifest) {
  for (const field of [
    'dependencies',
    'optionalDependencies',
    'peerDependencies',
    'devDependencies',
  ]) {
    const runtime = field !== 'devDependencies';
    for (const name of Object.keys(manifest[field] ?? {})) {
      const location = `${dir}/package.json ${field}`;
      if (dir === 'packages/core' && runtime && name !== 'zod')
        report(location, name, coreRule);
      if (
        dir === 'packages/api' &&
        (name === workspace.get('packages/db')?.name ||
          (runtime && databaseDrivers.includes(name)))
      )
        report(location, name, apiRule);
    }
  }
}

function readImports(file) {
  const imports = [];
  using lease = parser.createSourceFile(file, readFileSync(file, 'utf8'));
  const source = lease.sourceFile;
  function recordImport(specifier, options = {}) {
    if (!specifier || !ts.isStringLiteralLikeNode(specifier)) return;
    const { line } = source.getLineAndCharacterOfPosition(specifier.getStart());
    imports.push({
      specifier: specifier.text,
      location: `${file}:${line + 1}`,
      ...options,
    });
  }

  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      recordImport(node.moduleSpecifier, {
        typeOnly: node.importClause?.isTypeOnly || node.isTypeOnly,
        reexport: ts.isExportDeclaration(node),
      });
    } else if (ts.isImportTypeNode(node)) {
      recordImport(node.argument.literal, { typeOnly: true });
    } else if (ts.isCallExpression(node)) {
      if (
        node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        node.expression.text === 'require'
      )
        recordImport(node.arguments[0]);
    } else if (ts.isExternalModuleReference(node)) {
      recordImport(node.expression, { typeOnly: node.parent.isTypeOnly });
    }
    node.forEachChild(visit);
  }
  visit(source);
  return imports;
}

function resolveImport(resolver, file, name) {
  if (!name.startsWith('.')) {
    const owner = [...workspace.keys()].find((dir) =>
      belongsTo(name, workspace.get(dir).name),
    );
    return { owner, target: entries.get(name) };
  }
  const { resolvedModule } = resolver.resolveModuleName(
    name,
    resolve(dirname(file)),
  );
  const path = resolvedModule
    ? relative(process.cwd(), resolvedModule.resolvedFileName).replaceAll(
        sep,
        '/',
      )
    : join(dirname(file), name);
  const owner = [...workspace.keys()].find((dir) => belongsTo(path, dir));
  const index = join(path, 'index');
  const target = !resolvedModule && barrels.has(index) ? index : moduleId(path);
  return { owner, target };
}

function checkImport(
  id,
  { dir, specifier, location, reexport, owner, target },
) {
  const local = specifier.startsWith('.');
  if (dir === 'packages/api' && owner === 'packages/db') {
    report(location, specifier, apiRule);
  } else if (owner === dir) {
    // The root composes public subpaths. Colocated tests exercise their entry.
    const composing = reexport && id === entries.get(workspace.get(dir).name);
    const entryTest = id === target + '.test' || id === target + '.spec';
    if (!local || (barrels.has(target) && !composing && !entryTest)) {
      report(
        location,
        specifier,
        'Import directly from the defining file within this package',
      );
    }
  } else if (owner && (local || !target)) {
    report(
      location,
      specifier,
      `Use a public entry point of ${workspace.get(owner).name}`,
    );
  }
}

const runtimeImports = new Map();
const clients = new Set();
if (domain) clients.add(domain);
const core = new Set();
const api = new Set();
const roots = new Map([
  ['apps/web', clients],
  ['apps/mobile', clients],
  ['packages/core', core],
  ['packages/api', api],
]);

for (const dir of workspace.keys()) {
  const config = resolve(dir, 'tsconfig.json');
  const options = existsSync(config)
    ? parser.parseConfigFile(config).options
    : {};
  using resolver = parser.createModuleResolver(options);
  for (const path of globSync(
    dir + '/src/**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}',
  )) {
    const file = path.replaceAll(sep, '/');
    const id = moduleId(file);
    const declaration = /\.d\.[cm]?ts$/.test(file);
    if (
      !declaration &&
      !/\.(test|spec)\.[cm]?[jt]sx?$|\/__tests__\//.test(file)
    ) {
      roots.get(dir)?.add(id);
    }
    const edges = [];
    if (!declaration) runtimeImports.set(id, edges);
    for (const item of readImports(file)) {
      const edge = {
        dir,
        ...item,
        ...resolveImport(resolver, file, item.specifier),
      };
      checkImport(id, edge);
      if (!item.typeOnly) edges.push(edge);
    }
  }
}

// Set iteration visits newly reached modules once, including in cycles.
function checkRuntime(reachable, ruleFor) {
  for (const id of reachable) {
    for (const edge of runtimeImports.get(id) ?? []) {
      const rule = ruleFor(edge);
      if (rule) report(edge.location, edge.specifier, rule);
      else if (edge.target) reachable.add(edge.target);
    }
  }
}

checkRuntime(clients, ({ specifier: name, owner, target, dir }) => {
  if (dir === 'packages/core' && target && belongsTo(target, services))
    return 'Keep service code out of the client-safe domain';
  if (dir !== owner && owner === 'packages/core' && name !== domainName)
    return 'Client runtime code must use the core /domain entry point';
  if (owner === 'packages/api') return 'Use import type for the API in clients';
  if (
    name === '@trpc/server/observable' ||
    name === 'better-auth/react' ||
    belongsTo(name, 'better-auth/client') ||
    name === '@better-auth/expo/client'
  )
    return;
  if (
    ['packages/db', 'packages/auth', 'apps/server'].includes(owner) ||
    isBuiltin(name) ||
    serverModules.some((module) => belongsTo(name, module))
  ) {
    return 'Keep server-only modules out of clients';
  }
});

checkRuntime(api, ({ owner, specifier }) => {
  if (
    owner === 'packages/db' ||
    databaseDrivers.some((driver) => belongsTo(specifier, driver))
  )
    return apiRule;
});
checkRuntime(core, ({ owner, specifier }) => {
  if (owner !== 'packages/core' && !belongsTo(specifier, 'zod'))
    return coreRule;
});

for (const message of diagnostics) console.error(message);
