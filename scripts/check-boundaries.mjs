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

function report(location, dependency, rule) {
  console.error(`${location}: ${dependency} — ${rule}`);
  process.exitCode = 1;
}

const coreRule = 'Core may depend only on Zod at runtime';
const apiRule = 'API must use services instead of the database package';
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

// Source and compiled paths represent the same module in this workspace.
function moduleId(path) {
  return path
    .replace('/dist/', '/src/')
    .replace(/\.[cm]?[jt]sx?$/, '')
    .replace(/\/(index)?$/, '');
}

function conditionalTarget(value, mode) {
  if (typeof value === 'string') return value;
  for (const [condition, branch] of Object.entries(value ?? {})) {
    if (condition === mode || condition === 'default' || Array.isArray(value)) {
      const target = conditionalTarget(branch, mode);
      if (target) return target;
    }
  }
}

// Normalize shorthand and subpath exports once, before inspecting any importer.
const entries = new Map();
for (const [dir, manifest] of workspace) {
  const value = manifest.exports ?? manifest.main ?? './dist/index.js';
  const exports = Object.keys(value).some((key) => key.startsWith('.'))
    ? value
    : { '.': value };
  for (const [key, value] of Object.entries(exports)) {
    const targets = {};
    for (const mode of ['import', 'require', 'types']) {
      const path = conditionalTarget(value, mode);
      if (path) targets[mode] = moduleId(join(dir, path));
    }
    entries.set(manifest.name + key.slice(1), targets);
  }
}

const barrels = new Set([...entries.values()].flatMap(Object.values));
const internalImports = [];
const runtimeImports = new Map();
const clientModules = new Set();
const coreModules = new Set();
const apiModules = new Set();

const coreName = workspace.get('packages/core')?.name;
function clientRule({ name, owner, target, dir, mode }) {
  if (
    dir === 'packages/core' &&
    belongsTo(target, 'packages/core/src/services')
  ) {
    return 'Keep service code out of the client-safe domain';
  }
  if (
    dir !== owner &&
    owner === 'packages/core' &&
    (name !== coreName + '/domain' ||
      target === entries.get(coreName)?.[mode] ||
      belongsTo(target, 'packages/core/src/services'))
  ) {
    return 'Client runtime code must use the core /domain entry point';
  }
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
}

function dependencyName(dir, name, version) {
  const path = version.match(/^(?:workspace|link|file):(\..*)$/);
  if (path) return workspace.get(join(dir, path[1], '.'))?.name ?? name;
  return (
    version.match(/^npm:((?:@[^/]+\/)?[^@]+)/)?.[1] ??
    version.match(/^workspace:(.+)@/)?.[1] ??
    name
  );
}

function readImports(file) {
  const imports = [];
  using lease = parser.createSourceFile(file, readFileSync(file, 'utf8'));
  const source = lease.sourceFile;
  if (
    source.statements.length &&
    source.statements.every(
      (statement) =>
        ts.isExportDeclaration(statement) && statement.moduleSpecifier,
    )
  ) {
    barrels.add(moduleId(file));
  }
  function recordImport(specifier, options = {}) {
    if (!specifier || !ts.isStringLiteralLikeNode(specifier)) return;
    const { line } = source.getLineAndCharacterOfPosition(specifier.getStart());
    imports.push({
      specifier: specifier.text,
      location: `${file}:${line + 1}`,
      mode: 'import',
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
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword)
        recordImport(node.arguments[0]);
      if (node.expression.text === 'require')
        recordImport(node.arguments[0], { mode: 'require' });
    } else if (ts.isExternalModuleReference(node)) {
      recordImport(node.expression, {
        typeOnly: node.parent.isTypeOnly,
        mode: 'require',
      });
    }
    node.forEachChild(visit);
  }
  visit(source);
  return imports;
}

function pathResolver(dir) {
  const config = [join(dir, 'tsconfig.json'), 'tsconfig.json'].find((file) =>
    existsSync(file),
  );
  const options = config ? parser.parseConfigFile(resolve(config)).options : {};
  return parser.createModuleResolver(options);
}

function resolveImport(
  { dir, aliases, resolver },
  file,
  { specifier, mode, typeOnly },
) {
  const mapped = conditionalTarget(
    workspace.get(dir).imports?.[specifier],
    mode,
  );
  if (mapped)
    specifier = mapped.startsWith('.')
      ? './' + posix.relative(dirname(file), join(dir, mapped))
      : mapped;
  const alias = [...aliases.keys()].find((key) => belongsTo(specifier, key));
  const name = alias
    ? aliases.get(alias) + specifier.slice(alias.length)
    : specifier;

  // TypeScript handles relative files and inherited paths. Workspace exports
  // must work before the first build, when dist and its declarations are absent.
  const { resolvedModule } = resolver.resolveModuleName(
    name,
    resolve(dirname(file)),
  );
  if (
    name.startsWith('.') ||
    (resolvedModule && !resolvedModule.isExternalLibraryImport)
  ) {
    const localFile =
      resolvedModule &&
      relative(process.cwd(), resolvedModule.resolvedFileName).replaceAll(
        sep,
        '/',
      );
    const path = localFile ?? join(dirname(file), name);
    const owner = [...workspace.keys()].find((root) => belongsTo(path, root));
    return { name, owner, localFile, target: moduleId(path), relative: true };
  }
  const owner = [...workspace.keys()].find((root) =>
    belongsTo(name, workspace.get(root).name),
  );
  const entry = entries.get(name);
  const target = (typeOnly && entry?.types) || entry?.[mode];
  return { name, owner, target: target ?? name, publicEntry: !!target };
}

function checkDependencies(dir, manifest) {
  const aliases = new Map();
  for (const field of [
    'dependencies',
    'optionalDependencies',
    'peerDependencies',
    'devDependencies',
  ]) {
    for (const [name, version] of Object.entries(manifest[field] ?? {})) {
      const dependency = dependencyName(dir, name, version);
      if (name !== dependency) aliases.set(name, dependency);
      if (
        dir === 'packages/core' &&
        field !== 'devDependencies' &&
        (name !== 'zod' || dependency !== 'zod')
      ) {
        report(`${dir}/package.json ${field}`, name, coreRule);
      }
      if (
        dir === 'packages/api' &&
        dependency === workspace.get('packages/db')?.name
      ) {
        report(`${dir}/package.json ${field}`, `${name} (${version})`, apiRule);
      }
    }
  }

  return aliases;
}

for (const [dir, manifest] of workspace) {
  using resolver = pathResolver(dir);
  const context = { dir, resolver, aliases: checkDependencies(dir, manifest) };
  const files = new Set(
    globSync(dir + '/src/**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}').map((path) =>
      path.replaceAll(sep, '/'),
    ),
  );
  for (const file of files) {
    const id = moduleId(file);
    const edges = runtimeImports.get(id) ?? [];
    runtimeImports.set(id, edges);
    const production =
      belongsTo(file, dir + '/src') &&
      !/(?:\.(?:test|spec|d)\.[cm]?[jt]sx?$|\/__tests__\/)/.test(file);
    if (production) {
      if (dir === 'packages/core') coreModules.add(id);
      if (dir === 'packages/api') apiModules.add(id);
      if (
        dir === 'apps/web' ||
        dir === 'apps/mobile' ||
        belongsTo(file, 'packages/core/src/domain')
      )
        clientModules.add(id);
    }
    for (const item of readImports(file)) {
      const { specifier, location, typeOnly, reexport } = item;
      const resolved = resolveImport(context, file, item);
      const { owner, relative, target, localFile } = resolved;
      // The public entry point may compose other barrels. Its own test exercises that entry point.
      const publicExport = reexport && file === dir + '/src/index.ts';
      const entryTest = file === target + '/index.test.ts';
      if (owner === dir && (!relative || (!publicExport && !entryTest))) {
        internalImports.push({ relative, target, location, specifier });
      }
      if (!typeOnly) {
        edges.push({ ...resolved, dir, ...item });
        if (owner === dir && localFile && /\.[cm]?[jt]sx?$/.test(localFile))
          files.add(localFile);
      }

      if (dir === 'packages/api' && owner === 'packages/db') {
        if (typeOnly || !production) report(location, specifier, apiRule);
        continue;
      }
      if (owner && owner !== dir && !resolved.publicEntry) {
        report(
          location,
          specifier,
          `Use a public entry point of ${workspace.get(owner).name}`,
        );
      }
    }
  }
}

for (const { relative, target, location, specifier } of internalImports) {
  if (!relative || barrels.has(target))
    report(
      location,
      specifier,
      'Import directly from the defining file within this package',
    );
}

// Set iteration visits newly reached modules once, including in cycles.
function checkRuntime(roots, ruleFor) {
  for (const id of roots) {
    for (const edge of runtimeImports.get(id) ?? []) {
      const rule = ruleFor(edge);
      if (rule) report(edge.location, edge.specifier, rule);
      else if (edge.owner) roots.add(edge.target);
    }
  }
}

checkRuntime(clientModules, clientRule);
checkRuntime(apiModules, ({ owner, name }) => {
  if (
    owner === 'packages/db' ||
    databaseDrivers.some((driver) => belongsTo(name, driver))
  )
    return apiRule;
});
checkRuntime(coreModules, ({ owner, name }) => {
  if (owner !== 'packages/core' && !belongsTo(name, 'zod')) return coreRule;
});
