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

function clientRule(name, target, relative) {
  const imports = (dir) =>
    belongsTo(target, relative ? dir : workspace.get(dir)?.name);
  if (
    imports('packages/core') &&
    name !== workspace.get('packages/core')?.name + '/domain'
  ) {
    return 'Client runtime code must use the core /domain entry point';
  }
  if (imports('packages/api')) return 'Use import type for the API in clients';
  if (
    name === 'better-auth/react' ||
    belongsTo(name, 'better-auth/client') ||
    name === '@better-auth/expo/client'
  )
    return;
  if (
    ['packages/db', 'packages/auth', 'apps/server'].some(imports) ||
    isBuiltin(name) ||
    serverModules.some((module) => belongsTo(name, module))
  ) {
    return 'Keep server-only modules out of clients';
  }
}

for (const [dir, manifest] of workspace) {
  for (const field of [
    'dependencies',
    'optionalDependencies',
    'peerDependencies',
    'devDependencies',
  ]) {
    for (const name of Object.keys(manifest[field] ?? {})) {
      if (
        dir === 'packages/core' &&
        field !== 'devDependencies' &&
        name !== 'zod'
      ) {
        report(`${dir}/package.json ${field}`, name, coreRule);
      }
      if (
        dir === 'packages/api' &&
        name === workspace.get('packages/db')?.name
      ) {
        report(`${dir}/package.json ${field}`, name, apiRule);
      }
    }
  }

  const barrels = new Set(
    Object.keys(manifest.exports ?? { '.': true }).flatMap((key) => [
      join(dir, 'src', key),
      join(dir, 'dist', key),
    ]),
  );
  for (const path of globSync(
    dir + '/src/**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}',
  )) {
    const file = path.replaceAll(sep, '/');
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
      const name = specifier.text;
      const relative = name.startsWith('.');
      const target = relative ? join(dirname(file), name) : name;
      const { line } = source.getLineAndCharacterOfPosition(
        specifier.getStart(),
      );
      const location = `${file}:${line + 1}`;
      const barrel = target
        .replace(/\/$/, '')
        .replace(/\/index(?:\.[cm]?[jt]sx?)?$/, '');
      // The public entry point may compose other barrels. Its own test exercises that entry point.
      const publicExport = reexport && file === dir + '/src/index.ts';
      const entryTest = file === barrel + '/index.test.ts';
      if (
        belongsTo(name, manifest.name) ||
        (relative && barrels.has(barrel) && !publicExport && !entryTest)
      ) {
        report(
          location,
          name,
          'Import directly from the defining file within this package',
        );
      }
      if (!typeOnly && (dir === 'apps/web' || dir === 'apps/mobile')) {
        const rule = clientRule(name, target, relative);
        if (rule) report(location, name, rule);
      }
      if (
        !typeOnly &&
        belongsTo(file, 'packages/core/src/domain') &&
        belongsTo(target, 'packages/core/src/services')
      ) {
        report(
          location,
          name,
          'Keep service code out of the client-safe domain',
        );
      }
      if (
        dir === 'packages/core' &&
        !typeOnly &&
        !file.endsWith('.test.ts') &&
        !belongsTo(target, dir) &&
        !belongsTo(name, 'zod') &&
        !belongsTo(name, manifest.name)
      ) {
        report(location, name, coreRule);
      }
      if (
        dir === 'packages/api' &&
        belongsTo(
          target,
          relative ? 'packages/db' : workspace.get('packages/db')?.name,
        )
      ) {
        report(location, name, apiRule);
      }
    }
    visit(source);
  }
}
