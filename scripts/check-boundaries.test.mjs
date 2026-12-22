import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

function check(files, ...violations) {
  const cwd = mkdtempSync(join(tmpdir(), 'boundaries-'));
  try {
    for (const [file, content] of Object.entries(files)) {
      const path = join(cwd, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(
        path,
        typeof content === 'string' ? content : JSON.stringify(content),
      );
    }
    const result = spawnSync(
      process.execPath,
      [join(import.meta.dirname, 'check-boundaries.mjs')],
      { cwd, encoding: 'utf8' },
    );
    assert.equal(result.status, violations.length ? 1 : 0, result.stderr);
    for (const violation of violations) assert.match(result.stderr, violation);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test('API cannot declare a database dependency, even for development', () => {
  check(
    {
      'packages/api/package.json': {
        name: '@example/api',
        devDependencies: { '@example/db': 'workspace:*' },
      },
      'packages/db/package.json': { name: '@example/db' },
    },
    /packages\/api\/package.json.*devDependencies.*@example\/db.*API.*database/,
  );
});

test('core allows Zod and development tools but no other runtime dependencies', () => {
  const core = {
    name: '@example/core',
    dependencies: { zod: 'catalog:' },
    devDependencies: { vitest: 'catalog:' },
  };
  check({ 'packages/core/package.json': core });
  check(
    {
      'packages/core/package.json': {
        ...core,
        optionalDependencies: { pg: '*' },
        peerDependencies: { react: '*' },
      },
    },
    /core\/package.json.*optionalDependencies.*pg.*Zod/,
    /peerDependencies.*react.*Zod/,
  );
});

const packages = {
  'packages/api/package.json': {
    name: '@example/api',
    dependencies: { '@example/core': 'workspace:*' },
  },
  'packages/core/package.json': {
    name: '@example/core',
    exports: {
      '.': { default: './dist/index.js' },
      './domain': { default: './dist/domain/index.js' },
    },
  },
  'packages/db/package.json': { name: '@example/db' },
  'packages/auth/package.json': { name: '@example/auth' },
  'apps/server/package.json': { name: '@example/server' },
};

const web = { ...packages, 'apps/web/package.json': { name: '@example/web' } };

test('API imports cannot bypass the database restriction through source paths or types', () => {
  check(
    {
      ...packages,
      'packages/api/src/routers/posts.ts': `import type { Row } from '@example/db';
      export * from '../../../db/src/schema.ts';
      type Pool = import('@example/db/pool').Pool;`,
    },
    /routers\/posts.ts:1.*@example\/db.*API.*database/,
    /posts.ts:2.*db\/src\/schema.ts.*database/,
    /posts.ts:3.*@example\/db\/pool.*database/,
  );
});

test('package internals must use defining files, including for type imports', () => {
  check({
    ...packages,
    'packages/core/src/services/profile.ts': `import type {Profile} from '../domain/profile.ts';`,
    'packages/core/src/index.ts': "export * from './domain/index.ts';",
    'packages/api/src/trpc.ts':
      "import { DomainError } from '@example/core'; import { schema } from '@example/core/domain';",
    'apps/server/src/index.ts':
      "import { router } from '@example/api'; import { pool } from '@example/db';",
  });
  check(
    {
      ...packages,
      'packages/core/src/services/profile.ts': `import type { Profile } from '@example/core/domain';
      import { x } from '../index.ts';
      import { y } from '../domain';
      import { z } from '../domain/index.js';`,
      'packages/db/src/adapter.ts': "import {pool} from '@example/db';",
    },
    /@example\/core\/domain.*directly/,
    /\.\.\/index.ts.*directly/,
    /\.\.\/domain .*directly/,
    /domain\/index.js.*directly/,
    /@example\/db.*directly/,
  );
});

test('core source cannot use development tools or undeclared modules at runtime', () => {
  check({
    ...packages,
    'packages/core/src/profile.test.ts': "import {test} from 'vitest';",
    'packages/core/src/profile.ts':
      "import {z} from 'zod/v4'; import type { Options } from 'tool';",
  });
  check(
    {
      ...packages,
      'packages/core/src/profile.ts': `import {test} from 'vitest';
      const db = import('../../db/src/index.ts');
      const pg = require('pg');
      export { readFile } from 'node:fs';`,
    },
    /vitest.*Zod/,
    /db\/src\/index.ts.*Zod/,
    /pg.*Zod/,
    /node:fs.*Zod/,
  );
});

for (const client of ['web', 'mobile']) {
  test(`${client} alone can use domain values and API types but cannot load server code`, () => {
    const workspace = {
      ...packages,
      [`apps/${client}/package.json`]: {
        name: `@example/${client}`,
        dependencies: { '@example/core': 'workspace:*' },
        devDependencies: { '@example/api': 'workspace:*' },
      },
    };
    const file = `apps/${client}/src/app.tsx`;
    check({
      ...workspace,
      [file]: `import type {AppRouter} from '@example/api';
      export type {Viewer} from '@example/api';
      import {schema} from '@example/core/domain';
      import {createAuthClient} from 'better-auth/react';`,
    });
    check(
      {
        ...workspace,
        [file]: `import {type AppRouter,router} from '@example/api';
      export * from '@example/core';
      import '@example/auth';
      const db = import('../../../packages/db/src/index.ts');
      require('@example/server');
      import {service} from '@example/core/services/profile';`,
      },
      /@example\/api.*import type/,
      /@example\/core .*domain/,
      /@example\/auth.*server/,
      /db\/src\/index.ts.*server/,
      /@example\/server.*server/,
      /core\/services\/profile.*domain/,
    );
  });
}

test('clients can load authentication clients but not Node or server libraries', () => {
  check({
    ...web,
    'apps/web/src/auth.ts':
      "import 'better-auth/react'; import '@better-auth/expo/client'; import 'better-auth/client/plugins';",
  });
  check(
    {
      ...web,
      'apps/web/src/auth.ts': `import 'better-auth';
    import 'better-auth/api';
    import 'node:fs';
    import '@trpc/server';
    import 'drizzle-orm/node-postgres';
    import 'pg';`,
    },
    /better-auth .*server/,
    /better-auth\/api.*server/,
    /node:fs.*server/,
    /@trpc\/server.*server/,
    /drizzle-orm.*server/,
    /pg.*server/,
  );
});

test('the client-safe domain entry point cannot re-export core services at runtime', () => {
  check(
    {
      ...packages,
      'packages/core/src/domain/index.ts':
        "export * from '../services/profile.ts';",
    },
    /domain\/index.ts.*services\/profile.ts.*domain/,
  );
});

test('inline type modifiers still emit a runtime import under verbatimModuleSyntax', () => {
  check(
    {
      ...web,
      'apps/web/src/router.ts':
        "import { type AppRouter } from '@example/api';",
    },
    /@example\/api.*import type/,
  );
});

test('a package cannot reach its own public barrels through directory or compiled paths', () => {
  check(
    {
      ...packages,
      'packages/core/src/services/profile.ts': `import type { A } from '../domain/';
    import type { B } from '../../dist/index.js';`,
    },
    /domain\/ .*directly/,
    /dist\/index.js.*directly/,
  );
});

test('cross-package imports use public entry points instead of private files', () => {
  check(
    {
      ...packages,
      'apps/server/src/index.ts': `import {store} from '../../../packages/db/src/adapters/profile.ts';
      import type {Profile} from '@example/core/src/domain/profile';`,
    },
    /db\/src\/adapters\/profile.ts.*public entry point/,
    /core\/src\/domain\/profile.*public entry point/,
  );
});

test('aliasing the database dependency does not let the API use it', () => {
  check(
    {
      ...packages,
      'packages/api/package.json': {
        name: '@example/api',
        dependencies: {
          store: 'workspace:@example/db@*',
          local: 'workspace:../db',
        },
      },
    },
    /store.*@example\/db.*database/,
    /local.*\.\.\/db.*database/,
  );
});

test('custom client links can use the same observable helper as the tRPC client', () => {
  check({
    ...web,
    'apps/web/src/link.ts':
      "import {observable} from '@trpc/server/observable';",
  });
});

test('follow runtime imports through shared packages and domain helpers', () => {
  const shared = {
    ...web,
    'packages/shared/package.json': { name: '@example/shared' },
    'packages/shared/src/index.ts': "export * from './helper.js';",
    'packages/shared/src/helper.ts': "export * from '@example/db';",
    'packages/core/src/helper.ts': "export * from './services/profile.ts';",
  };
  check({
    ...shared,
    'apps/web/src/main.ts': "import type {Row} from '@example/shared';",
  });
  check(
    {
      ...shared,
      'apps/web/src/main.ts': "import '@example/shared';",
      'packages/core/src/domain/index.ts': "export * from '../helper.ts';",
    },
    /shared\/src\/helper.ts.*@example\/db.*server/,
    /core\/src\/helper.ts.*services.*domain/,
  );
});

test('a domain export redirected to the core root cannot expose services to web', () => {
  check(
    {
      ...web,
      'packages/core/package.json': {
        name: '@example/core',
        exports: {
          '.': './dist/index.js',
          './domain': {
            types: './dist/domain/index.d.ts',
            default: './dist/index.js',
          },
        },
      },
      'packages/core/src/index.ts': "export * from './services/profile.ts';",
      'apps/web/src/main.ts':
        "import {createProfileService} from '@example/core/domain';",
    },
    /core\/domain.*domain/,
  );
});

test('client traversal follows renamed subpath targets and rejects unexported roots', () => {
  const shared = {
    ...web,
    'packages/shared/package.json': {
      name: '@example/shared',
      exports: {
        './utils': { import: './dist/tools.js', default: './dist/fallback.js' },
      },
    },
    'packages/shared/src/tools.ts': "export * from '@example/db';",
  };
  check(
    {
      ...shared,
      'apps/web/src/main.ts':
        "import '@example/shared/utils'; import '@example/shared';",
    },
    /tools.ts.*@example\/db.*server/,
    /@example\/shared .*public entry point/,
  );
});

test('conditional root and renamed subpath exports are public barrels internally', () => {
  check(
    {
      ...packages,
      'packages/db/package.json': {
        name: '@example/db',
        exports: { types: './dist/index.d.ts', default: './dist/index.js' },
      },
      'packages/shared/package.json': {
        name: '@example/shared',
        exports: { './utils': './dist/tools.js' },
      },
      'packages/shared/src/nested.ts': "import {helper} from './tools';",
      'packages/db/src/adapter.ts': "import {pool} from './index.ts';",
    },
    /adapter.ts.*index.ts.*directly/,
    /nested.ts.*tools.*directly/,
  );
});

test('pnpm directory aliases and unversioned npm aliases cannot hide database code', () => {
  check(
    {
      ...web,
      'packages/api/package.json': {
        name: '@example/api',
        dependencies: { store: 'workspace:../db/' },
      },
      'apps/web/package.json': {
        name: '@example/web',
        dependencies: { postgres: 'npm:pg' },
      },
      'apps/web/src/main.ts': "import postgres from 'postgres';",
    },
    /store.*database/,
    /postgres.*server/,
  );
});

test('package imports map client aliases to their runtime dependencies', () => {
  const client = {
    ...web,
    'apps/web/package.json': {
      name: '@example/web',
      imports: { '#router': '@example/api' },
    },
  };
  check({
    ...client,
    'apps/web/src/main.ts': "import type {Router} from '#router';",
  });
  check(
    { ...client, 'apps/web/src/main.ts': "import '#router';" },
    /#router.*import type/,
  );
});

test('TypeScript paths inherited by the mobile client resolve to workspace modules', () => {
  check(
    {
      ...packages,
      'apps/mobile/package.json': { name: '@example/mobile' },
      'tsconfig.base.json': {
        compilerOptions: { paths: { '~/*': ['./packages/*/src/index.ts'] } },
      },
      'apps/mobile/tsconfig.json': { extends: '../../tsconfig.base.json' },
      'packages/api/src/index.ts': 'export const router = {};',
      'apps/mobile/src/screen.tsx': "import {router} from '~/api';",
    },
    /~\/api.*import type/,
  );
});

test('follow reachable helpers outside src without scanning unrelated tooling', () => {
  const files = {
    ...web,
    'apps/web/helper.ts': "import './lib';",
    'apps/web/lib/index.ts': "import '@example/api';",
    'apps/web/build.ts': "import 'node:fs';",
  };
  check({
    ...files,
    'apps/web/src/main.ts': "import type {T} from '../helper';",
  });
  check(
    { ...files, 'apps/web/src/main.ts': "import '../helper';" },
    /lib\/index.ts.*@example\/api.*import type/,
  );
});

test('runtime roots exclude tests and declarations but production imports are still checked', () => {
  const files = {
    ...web,
    'apps/web/src/app.test.tsx': "import 'node:fs';",
    'apps/web/src/types.d.ts': "import '@example/api';",
    'packages/core/src/domain/profile.test.ts': "import 'node:assert/strict';",
    'packages/core/src/domain/types.d.ts': "import 'node:util';",
  };
  check(files);
  check(
    {
      ...files,
      'apps/web/src/main.ts': "import './app.test';",
      'packages/core/src/domain/profile.ts': "import './profile.test.ts';",
    },
    /app.test.tsx.*node:fs.*server/,
    /profile.test.ts.*node:assert.*Zod/,
  );
});

test('internal imports cannot use private barrels, but can use defining modules', () => {
  const files = {
    ...packages,
    'packages/api/src/routers/all.ts': "export {posts} from './posts.ts';",
    'packages/api/src/routers/posts.ts': 'export const posts = {};',
  };
  check({
    ...files,
    'packages/api/src/other.ts': "import {posts} from './routers/posts.ts';",
  });
  check(
    {
      ...files,
      'packages/api/src/other.ts': "import {posts} from './routers/all.ts';",
    },
    /other.ts.*routers\/all.ts.*directly/,
  );
});

test('API routers cannot access database drivers directly or through shared re-exports', () => {
  const files = {
    ...packages,
    'packages/shared/package.json': {
      name: '@example/shared',
      exports: { './store': './dist/storage.js' },
    },
    'packages/shared/src/storage.ts':
      "export * from '@example/db'; export * from 'drizzle-orm';",
  };
  check({
    ...files,
    'packages/api/src/routers/posts.ts':
      "import {schema} from '@example/core/domain';",
  });
  check(
    {
      ...files,
      'packages/api/src/routers/posts.ts': `import 'pg';
    import 'drizzle-orm/node-postgres';
    import '@example/shared/store';`,
    },
    /posts.ts.*pg.*API.*database/,
    /posts.ts.*drizzle-orm.*API.*database/,
    /storage.ts.*@example\/db.*API.*database/,
    /storage.ts.*drizzle-orm.*API.*database/,
  );
});

test('nested conditions distinguish a type target, ESM and CommonJS runtime entry points', () => {
  const files = {
    ...web,
    'packages/shared/package.json': {
      name: '@example/shared',
      exports: {
        import: { types: './dist/index.d.ts', default: './dist/browser.js' },
        require: './dist/server.js',
      },
    },
    'packages/shared/src/index.ts': "export * from '@example/db';",
    'packages/shared/src/browser.ts': 'export const ok = true;',
    'packages/shared/src/server.ts': "export * from '@example/db';",
  };
  check({ ...files, 'apps/web/src/main.ts': "import '@example/shared';" });
  check(
    { ...files, 'apps/web/src/main.ts': "require('@example/shared');" },
    /server.ts.*@example\/db.*server/,
  );
});

test('a types-only API subpath is public for type imports only', () => {
  const files = {
    ...web,
    'packages/api/package.json': {
      name: '@example/api',
      exports: { './router': { import: { types: './dist/router.d.ts' } } },
    },
  };
  check({
    ...files,
    'apps/web/src/main.ts': "import type {Router} from '@example/api/router';",
  });
  check(
    { ...files, 'apps/web/src/main.ts': "import '@example/api/router';" },
    /api\/router.*import type/,
    /api\/router.*public entry point/,
  );
});

test('reachable workspace helpers above a package cannot hide database drivers', () => {
  const helper = { 'helpers/db.ts': "import 'pg';" };
  check(
    {
      ...packages,
      ...helper,
      'packages/api/src/router.ts': "import '../../../helpers/db';",
    },
    /helpers\/db.ts.*pg.*API.*database/,
  );
});

test('a renamed domain path stays client-safe even when neither client imports it', () => {
  check(
    {
      ...packages,
      'packages/core/package.json': {
        name: '@example/core',
        exports: { './domain': './dist/public.js' },
      },
      'packages/core/src/public.ts': "export * from './services/profile.ts';",
    },
    /public.ts.*services.*domain/,
  );
});

test('conditional packages resolve for the importing app, including server aliases', () => {
  const files = {
    ...web,
    'packages/shared/package.json': {
      name: '@example/shared',
      exports: {
        node: './dist/node.js',
        browser: './dist/web.js',
        default: './dist/index.js',
      },
    },
    'packages/shared/src/node.ts': "export * from 'pg';",
    'packages/shared/src/web.ts': "export * from '@example/db';",
    'packages/api/package.json': {
      name: '@example/api',
      imports: { '#store': { node: 'pg', default: 'zod' } },
    },
  };
  check(
    {
      ...files,
      'apps/web/src/main.ts': "import '@example/shared';",
      'packages/api/src/router.ts':
        "import '@example/shared'; import '#store';",
    },
    /web.ts.*@example\/db.*server/,
    /node.ts.*pg.*API.*database/,
    /#store.*API.*database/,
  );
  check({
    ...files,
    'packages/shared/src/web.ts': 'export const clean = true;',
    'apps/web/src/main.ts': "import '@example/shared';",
  });
});

test('runtime paths follow JS instead of adjacent declarations and direct exports outside src', () => {
  check(
    {
      ...web,
      'apps/web/src/main.ts': "import '../foo.js'; import '@example/shared';",
      'apps/web/foo.d.ts': 'export {};',
      'apps/web/foo.js': "import '@example/api';",
      'packages/shared/package.json': {
        name: '@example/shared',
        exports: './helper.ts',
      },
      'packages/shared/helper.ts': "import '@example/db';",
    },
    /foo.js.*@example\/api.*import type/,
    /helper.ts.*@example\/db.*server/,
  );
});

test('only the resolved public root may compose subpath barrels and tests can exercise their own entry point', () => {
  const files = {
    ...packages,
    'packages/shared/package.json': {
      name: '@example/shared',
      exports: { '.': './dist/main.js', './utils': './dist/tools.js' },
    },
    'packages/shared/src/main.ts': "export * from './tools.js';",
    'packages/shared/src/tools.test.ts': "import './tools.js';",
    'packages/shared/src/tools.ts': 'export const ok = true;',
  };
  check(files);
  check(
    {
      ...files,
      'packages/shared/src/index.ts': "export * from './tools.js';",
      'packages/shared/src/private.ts': "export * from './defining.js';",
      'packages/shared/src/main.ts': "export * from './private.js';",
    },
    /index.ts.*tools.*directly/,
    /main.ts.*private.*directly/,
  );
});

test('core checks the Zod-only rule for browser and native package imports', () => {
  const core = packages['packages/core/package.json'];
  check(
    {
      ...packages,
      'packages/core/package.json': {
        ...core,
        imports: {
          '#tool': { browser: 'lodash', default: 'zod' },
          '#native': { 'react-native': 'react', default: 'zod' },
        },
      },
      'packages/core/src/domain/index.ts': "import '#tool'; import '#native';",
    },
    /#tool.*Zod/,
    /#native.*Zod/,
  );
});

test('domain cannot point directly at a core service without a client importing it', () => {
  check(
    {
      ...packages,
      'packages/core/package.json': {
        name: '@example/core',
        exports: {
          '.': './dist/index.js',
          './domain': {
            node: './dist/services/node.js',
            browser: './dist/services/web.js',
            default: './dist/domain/index.js',
          },
        },
      },
      'packages/core/src/services/node.ts':
        'export const createService = () => ({});',
      'packages/core/src/services/web.ts':
        'export const createService = () => ({});',
    },
    /core\/package.json.*domain.*services\/node.js.*service/,
    /core\/package.json.*domain.*services\/web.js.*service/,
  );
});

test('production exports outside src start runtime checks, excluding tests and declarations', () => {
  const files = {
    ...packages,
    'packages/api/package.json': {
      name: '@example/api',
      exports: './router.ts',
    },
    'packages/core/package.json': {
      name: '@example/core',
      exports: {
        '.': './lib.ts',
        './test': './lib.test.ts',
        './types': './lib.d.ts',
      },
    },
    'packages/core/lib.test.ts': "import 'vitest';",
    'packages/core/lib.d.ts': "import 'node:fs';",
  };
  check({
    ...files,
    'packages/api/router.ts': "import '@example/core';",
    'packages/core/lib.ts': "import 'zod';",
  });
  check(
    {
      ...files,
      'packages/api/router.ts': "import 'pg';",
      'packages/core/lib.ts': "import 'react';",
    },
    /api\/router.ts.*pg.*database/,
    /core\/lib.ts.*react.*Zod/,
  );
});

test('separate ESM and CommonJS implementations with the same basename stay distinct', () => {
  const shared = {
    ...web,
    'packages/shared/package.json': {
      name: '@example/shared',
      exports: { import: './dist/index.mjs', require: './dist/index.cjs' },
    },
    'packages/shared/src/index.mts': 'export const ok = true;',
    'packages/shared/src/index.cts': "require('pg');",
  };
  check({ ...shared, 'apps/web/src/main.ts': "import '@example/shared';" });
  check(
    { ...shared, 'apps/web/src/main.ts': "require('@example/shared');" },
    /index.cts.*pg.*server/,
  );
});

test('a platform-specific public root can re-export its own public subpath', () => {
  check({
    ...web,
    'packages/shared/package.json': {
      name: '@example/shared',
      exports: {
        '.': { browser: './dist/browser.js', default: './dist/index.js' },
        './utils': {
          browser: './dist/client-utils.js',
          default: './dist/utils.js',
        },
      },
    },
    'packages/shared/src/browser.ts': "export * from './client-utils.js';",
    'packages/shared/src/client-utils.ts': 'export const value = true;',
    'apps/web/src/main.ts': "import '@example/shared';",
  });
});

test('platform-specific aliases cannot reach private files or internal barrels', () => {
  check(
    {
      ...packages,
      'packages/shared/package.json': {
        name: '@example/shared',
        imports: {
          '#other': {
            browser: '@example/core/private',
            default: '@example/core/domain',
          },
          '#self': {
            'react-native': './src/index.ts',
            default: './src/direct.ts',
          },
        },
      },
      'packages/shared/src/helper.ts': "import '#other'; import '#self';",
      'packages/shared/src/index.ts': 'export const value = true;',
      'packages/shared/src/direct.ts': 'export const direct = true;',
    },
    /#other.*public entry point/,
    /#self.*directly/,
  );
});

test('platform-specific re-exports may only compose subpaths public in that mode', () => {
  check(
    {
      ...packages,
      'packages/shared/package.json': {
        name: '@example/shared',
        exports: {
          '.': { browser: './dist/web.js', default: './dist/index.js' },
          './utils': {
            browser: { require: './dist/node.js', import: './dist/browser.js' },
            default: './dist/node.js',
          },
        },
      },
      'packages/shared/src/web.ts': "export * from './node.js';",
      'packages/shared/src/node.ts': 'export const value = true;',
    },
    /web.ts.*node.js.*directly/,
  );
});

test('API manifests reject database drivers before any imports, while allowing development tools', () => {
  const api = packages['packages/api/package.json'];
  check({
    ...packages,
    'packages/api/package.json': {
      ...api,
      devDependencies: { pg: '*', 'drizzle-orm': '*' },
    },
  });
  check(
    {
      ...packages,
      'packages/api/package.json': {
        ...api,
        dependencies: { pg: '*', 'drizzle-orm': '*' },
        optionalDependencies: { sql: 'npm:pg' },
        peerDependencies: { orm: 'npm:drizzle-orm@*' },
      },
    },
    /api\/package.json dependencies.*pg.*database/,
    /api\/package.json dependencies.*drizzle-orm.*database/,
    /optionalDependencies.*sql.*database/,
    /peerDependencies.*orm.*database/,
  );
});

test('platform-specific production exports check only their applicable dependency mappings', () => {
  check({
    ...packages,
    'packages/core/package.json': {
      name: '@example/core',
      exports: { browser: './browser.ts', default: './dist/index.js' },
      imports: { '#schema': { browser: 'zod', default: 'lodash' } },
    },
    'packages/core/browser.ts': "import '#schema';",
  });
});

test('production exports do not promote a domain declaration into a runtime root', () => {
  check({
    ...packages,
    'packages/core/package.json': {
      name: '@example/core',
      exports: { './domain': './domain.d.ts' },
    },
    'packages/core/domain.d.ts': "import 'node:fs';",
  });
});
