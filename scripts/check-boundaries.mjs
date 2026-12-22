import { globSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { posix, sep } from 'node:path';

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

const serverModules = [
  '@trpc/server',
  'drizzle-orm',
  'pg',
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

const runtimeImports = new Map();
const clientModules = new Set();

function clientRule({ name, owner, target, dir }) {
  if (
    dir === 'packages/core' &&
    belongsTo(target, 'packages/core/src/services')
  ) {
    return 'Keep service code out of the client-safe domain';
  }
  if (
    dir !== owner &&
    owner === 'packages/core' &&
    name !== workspace.get('packages/core')?.name + '/domain'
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
  if (path) return workspace.get(join(dir, path[1]))?.name ?? name;
  return version.match(/^(?:workspace|npm):(.+)@/)?.[1] ?? name;
}

function readImports(file) {
  const imports = [];
  using lease = parser.createSourceFile(file, readFileSync(file, 'utf8'));
  const source = lease.sourceFile;
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      check(
        node.moduleSpecifier,
        node.importClause?.isTypeOnly || node.isTypeOnly,
        ts.isExportDeclaration(node),
      );
    } else if (ts.isImportTypeNode(node)) {
      check(node.argument.literal, true);
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        node.expression.text === 'require')
    ) {
      check(node.arguments[0]);
    } else if (ts.isExternalModuleReference(node)) {
      check(node.expression, node.parent.isTypeOnly);
    }
    node.forEachChild(visit);
  }

  function check(specifier, typeOnly = false, reexport = false) {
    if (!specifier || !ts.isStringLiteralLikeNode(specifier)) return;
    const { line } = source.getLineAndCharacterOfPosition(specifier.getStart());
    const location = `${file}:${line + 1}`;
    imports.push({ specifier: specifier.text, location, typeOnly, reexport });
  }
  visit(source);
  return imports;
}

function resolveImport(file, specifier, aliases) {
  const alias = [...aliases.keys()].find((key) => belongsTo(specifier, key));
  const name = alias
    ? aliases.get(alias) + specifier.slice(alias.length)
    : specifier;
  const relative = name.startsWith('.');
  const path = relative ? join(dirname(file), name) : name;
  const owner = [...workspace.keys()].find((root) =>
    belongsTo(path, relative ? root : workspace.get(root).name),
  );
  const target =
    owner && !relative
      ? join(owner, 'src', name.slice(workspace.get(owner).name.length))
      : path;
  return { name, owner, relative, target: moduleId(target) };
}

for (const [dir, manifest] of workspace) {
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

  const barrels = new Set(
    Object.keys(manifest.exports ?? { '.': true }).map((key) =>
      join(dir, 'src', key),
    ),
  );
  for (const path of globSync(
    dir + '/src/**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}',
  )) {
    const file = path.replaceAll(sep, '/');
    const id = moduleId(file);
    const edges = runtimeImports.get(id) ?? [];
    runtimeImports.set(id, edges);
    if (
      dir === 'apps/web' ||
      dir === 'apps/mobile' ||
      belongsTo(file, 'packages/core/src/domain')
    ) {
      clientModules.add(id);
    }
    for (const { specifier, location, typeOnly, reexport } of readImports(
      file,
    )) {
      const resolved = resolveImport(file, specifier, aliases);
      const { name, owner, relative, target } = resolved;
      // The public entry point may compose other barrels. Its own test exercises that entry point.
      const publicExport = reexport && file === dir + '/src/index.ts';
      const entryTest = file === target + '/index.test.ts';
      if (
        (owner === dir && !relative) ||
        (relative && barrels.has(target) && !publicExport && !entryTest)
      ) {
        report(
          location,
          specifier,
          'Import directly from the defining file within this package',
        );
      }
      if (!typeOnly) edges.push({ ...resolved, dir, location, specifier });
      if (
        dir === 'packages/core' &&
        !typeOnly &&
        !file.endsWith('.test.ts') &&
        owner !== dir &&
        !belongsTo(name, 'zod')
      ) {
        report(location, specifier, coreRule);
      }
      if (dir === 'packages/api' && owner === 'packages/db') {
        report(location, specifier, apiRule);
        continue;
      }
      if (owner && owner !== dir) {
        const other = workspace.get(owner);
        const key = '.' + name.slice(other.name.length);
        if (
          relative ||
          (key !== '.' && !Object.hasOwn(other.exports ?? {}, key))
        ) {
          report(
            location,
            specifier,
            `Use a public entry point of ${other.name}`,
          );
        }
      }
    }
  }
}

// Set iteration visits newly reached modules once, including in cycles.
for (const id of clientModules) {
  for (const edge of runtimeImports.get(id) ?? []) {
    const rule = clientRule(edge);
    if (rule) report(edge.location, edge.specifier, rule);
    else if (edge.owner) clientModules.add(edge.target);
  }
}
