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

// Source and compiled paths represent the same module in this workspace.
// Keep ESM (.mts/.mjs) separate from CommonJS (.cts/.cjs).
function moduleId(path) {
  return path
    .replace('/dist/', '/src/')
    .replace(/\.([cm])ts$/, '.$1js')
    .replace(/\.[jt]sx?$/, '')
    .replace(/\/(index)?$/, '');
}

function conditionalTarget(value, conditions) {
  if (typeof value === 'string') return value;
  for (const [condition, branch] of Object.entries(value ?? {})) {
    if (
      conditions.includes(condition) ||
      condition === 'default' ||
      Array.isArray(value)
    ) {
      const target = conditionalTarget(branch, conditions);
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
    entries.set(manifest.name + key.slice(1), { dir, value, files: new Set() });
  }
}

function entryFile(name, platform, mode, typeOnly = false) {
  const entry = entries.get(name);
  if (!entry) return;
  const conditions = typeOnly ? [platform, mode, 'types'] : [platform, mode];
  const path = conditionalTarget(entry.value, conditions);
  if (path) return join(entry.dir, path);
}

function entryTarget(...args) {
  const file = entryFile(...args);
  return file && moduleId(file);
}

const coreName = workspace.get('packages/core')?.name;
const platforms = ['node', 'browser', 'react-native'];
const exportModes = new Map();
const sourceFile = /\.[cm]?[jt]sx?$/;
for (const [name, entry] of entries) {
  for (const platform of platforms) {
    for (const mode of ['import', 'require']) {
      const file = entryFile(name, platform, mode);
      if (!file) continue;
      const id = moduleId(file);
      const modes = exportModes.get(id) ?? {};
      (modes[platform] ??= new Set()).add(mode);
      exportModes.set(id, modes);
      if (
        name === coreName + '/domain' &&
        (belongsTo(id, 'packages/core/src/services') ||
          id === entryTarget(coreName, platform, mode))
      ) {
        report(
          'packages/core/package.json exports',
          `./domain → ${file}`,
          'The domain entry point must not expose core services',
        );
      }
      if (
        belongsTo(file, entry.dir) &&
        !belongsTo(file, entry.dir + '/dist') &&
        sourceFile.test(file) &&
        existsSync(file)
      )
        entry.files.add(file);
    }
  }
}
function appliesTo(id, platform) {
  const modes = exportModes.get(id);
  return !modes || !!modes[platform];
}

const barrels = new Set(exportModes.keys());
const internalImports = [];
const runtimeImports = new Map();
const webModules = new Set();
const mobileModules = new Set();
const coreModules = new Set();
const apiModules = new Set();

function clientRule({ name, owner, target, dir, mode }, platform) {
  const service = belongsTo(target, 'packages/core/src/services');
  if (dir === 'packages/core' && service)
    return 'Keep service code out of the client-safe domain';
  if (
    dir !== owner &&
    owner === 'packages/core' &&
    (name !== coreName + '/domain' ||
      service ||
      target === entryTarget(coreName, platform, mode))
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
        ts.isExportDeclaration(statement) &&
        statement.moduleSpecifier?.text.startsWith('.'),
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
  platform,
) {
  const mapped = conditionalTarget(workspace.get(dir).imports?.[specifier], [
    platform,
    mode,
  ]);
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
    let localFile =
      resolvedModule &&
      relative(process.cwd(), resolvedModule.resolvedFileName).replaceAll(
        sep,
        '/',
      );
    if (!typeOnly && localFile && /\.d\.[cm]?ts$/.test(localFile)) {
      const js = localFile.replace(/\.d\.([cm]?)ts$/, '.$1js');
      if (existsSync(js)) localFile = js;
    }
    const path = localFile ?? join(dirname(file), name);
    const owner = [...workspace.keys()].find((root) => belongsTo(path, root));
    return {
      name,
      owner,
      localFile,
      target: moduleId(path),
      resolvedByPath: true,
    };
  }
  const owner = [...workspace.keys()].find((root) =>
    belongsTo(name, workspace.get(root).name),
  );
  const target = entryTarget(name, platform, mode, typeOnly);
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
        (dependency === workspace.get('packages/db')?.name ||
          (field !== 'devDependencies' && databaseDrivers.includes(dependency)))
      ) {
        report(`${dir}/package.json ${field}`, `${name} (${version})`, apiRule);
      }
    }
  }

  return aliases;
}

function checkImport(dir, file, item, resolved, platform) {
  const { owner, target, resolvedByPath } = resolved;
  const { specifier, location, mode, reexport } = item;
  if (owner === dir) {
    const root = entryTarget(workspace.get(dir).name, platform, mode);
    const subject = file.replace(/\.(?:test|spec)(?=\.[cm]?[jt]sx?$)/, '');
    const composing = reexport && moduleId(file) === root;
    const entryTest = subject !== file && moduleId(subject) === target;
    if (
      resolvedByPath &&
      (composing || entryTest) &&
      exportModes.get(target)?.[platform]?.has(mode)
    )
      return;
    internalImports.push({ resolvedByPath, target, location, specifier });
  } else if (dir === 'packages/api' && owner === 'packages/db') {
    report(location, specifier, apiRule);
  } else if (owner && !resolved.publicEntry) {
    report(
      location,
      specifier,
      `Use a public entry point of ${workspace.get(owner).name}`,
    );
  }
}

const roots = new Map([
  ['apps/web', webModules],
  ['apps/mobile', mobileModules],
  ['packages/core', coreModules],
  ['packages/api', apiModules],
]);
const clientPlatforms = {
  'apps/web': 'browser',
  'apps/mobile': 'react-native',
};
for (const [dir, manifest] of workspace) {
  using resolver = pathResolver(dir);
  const supported = clientPlatforms[dir]
    ? [clientPlatforms[dir]]
    : dir.startsWith('apps/')
      ? ['node']
      : platforms;
  const aliases = checkDependencies(dir, manifest);
  const files = new Set(
    globSync(dir + '/src/**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}').map((path) =>
      path.replaceAll(sep, '/'),
    ),
  );
  for (const entry of entries.values()) {
    if (entry.dir !== dir) continue;
    for (const file of entry.files) files.add(file);
  }
  // Seed production sources and explicit exports before following local helpers.
  for (const file of files) {
    if (!/\.(?:test|spec|d)\.[cm]?[jt]sx?$|\/__tests__\//.test(file)) {
      roots.get(dir)?.add(moduleId(file));
    }
  }
  const context = { dir, resolver, aliases };
  for (const file of files) {
    const id = moduleId(file);
    const edges = runtimeImports.get(id) ?? [];
    runtimeImports.set(id, edges);
    for (const item of readImports(file)) {
      for (const platform of supported) {
        const resolved = resolveImport(context, file, item, platform);
        if (appliesTo(id, platform)) {
          checkImport(dir, file, item, resolved, platform);
        }
        if (item.typeOnly) continue;
        edges.push({ dir, platform, ...item, ...resolved });
        const { localFile, owner } = resolved;
        if (
          localFile &&
          (!owner || owner === dir) &&
          !localFile.startsWith('../') &&
          !localFile.includes('node_modules/') &&
          sourceFile.test(localFile)
        ) {
          files.add(localFile);
        }
      }
    }
  }
}

// A private barrel may appear later in the scan than the file importing it.
for (const { resolvedByPath, target, location, specifier } of internalImports) {
  if (!resolvedByPath || barrels.has(target))
    report(
      location,
      specifier,
      'Import directly from the defining file within this package',
    );
}

// Set iteration visits newly reached modules once, including in cycles.
function checkRuntime(roots, platform, ruleFor) {
  const reachable = new Set([...roots].filter((id) => appliesTo(id, platform)));
  for (const id of reachable) {
    for (const edge of runtimeImports.get(id) ?? []) {
      if (edge.platform !== platform) continue;
      const rule = ruleFor(edge, platform);
      if (rule) report(edge.location, edge.specifier, rule);
      else if (edge.owner || edge.localFile) reachable.add(edge.target);
    }
  }
}

for (const [client, platform] of Object.entries(clientPlatforms)) {
  const modules = roots.get(client);
  for (const mode of ['import', 'require']) {
    const domain = entryTarget(coreName + '/domain', platform, mode);
    if (coreModules.has(domain)) modules.add(domain);
  }
  checkRuntime(modules, platform, clientRule);
}
checkRuntime(apiModules, 'node', ({ owner, name }) => {
  if (
    owner === 'packages/db' ||
    databaseDrivers.some((driver) => belongsTo(name, driver))
  )
    return apiRule;
});
for (const platform of platforms) {
  checkRuntime(coreModules, platform, ({ owner, name }) => {
    if (owner !== 'packages/core' && !belongsTo(name, 'zod')) return coreRule;
  });
}

for (const message of diagnostics) console.error(message);
