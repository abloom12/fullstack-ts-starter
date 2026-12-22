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

const rootExport = {
  '.': { types: './dist/index.d.ts', default: './dist/index.js' },
};
const packages = {
  'packages/api/package.json': {
    name: '@example/api',
    exports: rootExport,
    dependencies: { '@example/core': 'workspace:*' },
  },
  'packages/core/package.json': {
    name: '@example/core',
    exports: {
      ...rootExport,
      './domain': {
        types: './dist/domain/index.d.ts',
        default: './dist/domain/index.js',
      },
    },
  },
  'packages/db/package.json': { name: '@example/db', exports: rootExport },
  'packages/auth/package.json': { name: '@example/auth', exports: rootExport },
  'apps/server/package.json': { name: '@example/server' },
};
const web = { ...packages, 'apps/web/package.json': { name: '@example/web' } };

test('API manifests reject the database package and runtime drivers', () => {
  const api = packages['packages/api/package.json'];
  check({
    ...packages,
    'packages/api/package.json': { ...api, devDependencies: { pg: '*' } },
  });
  check(
    {
      ...packages,
      'packages/api/package.json': {
        ...api,
        dependencies: { pg: '*', 'drizzle-orm': '*' },
        devDependencies: { '@example/db': 'workspace:*' },
      },
    },
    /api\/package.json dependencies.*pg.*database/,
    /api\/package.json dependencies.*drizzle-orm.*database/,
    /api\/package.json devDependencies.*@example\/db.*API.*database/,
  );
});

test('core allows Zod and development tools but no other runtime dependencies', () => {
  const core = {
    ...packages['packages/core/package.json'],
    dependencies: { zod: 'catalog:' },
    devDependencies: { vitest: 'catalog:' },
  };
  check({ 'packages/core/package.json': core });
  check(
    {
      'packages/core/package.json': {
        ...core,
        dependencies: { ...core.dependencies, fastify: '*' },
        optionalDependencies: { pg: '*' },
        peerDependencies: { react: '*' },
      },
    },
    /core\/package.json dependencies.*fastify.*Zod/,
    /core\/package.json.*optionalDependencies.*pg.*Zod/,
    /peerDependencies.*react.*Zod/,
  );
});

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
    'packages/api/src/index.test.ts': "import { appRouter } from './index.ts';",
    'packages/api/src/trpc.ts':
      "import { DomainError } from '@example/core'; import { schema } from '@example/core/domain';",
    'apps/server/src/index.ts':
      "import { router } from '@example/api'; import { pool } from '@example/db';",
  });
  check(
    {
      ...packages,
      'packages/core/src/domain/index.ts': "export * from './profile.ts';",
      'packages/core/src/services/profile.ts': `import type { Profile } from '@example/core/domain';
      import { x } from '../index.ts';
      import { y } from '../domain';
      import { z } from '../domain/index.js';
      import type { A } from '../domain/';
      import type { B } from '../../dist/index.js';`,
      'packages/db/src/adapter.ts': "import {pool} from '@example/db';",
    },
    /@example\/core\/domain.*directly/,
    /\.\.\/index.ts.*directly/,
    /\.\.\/domain .*directly/,
    /domain\/index.js.*directly/,
    /domain\/ .*directly/,
    /dist\/index.js.*directly/,
    /@example\/db.*directly/,
  );
});

test('a direct file import is distinct from the public directory index', () => {
  check({
    ...packages,
    'packages/core/src/domain/index.ts': "export * from './profile.ts';",
    'packages/core/src/domain.ts': 'export const name = "profile";',
    'packages/core/src/services/profile.ts':
      "import { name } from '../domain.ts';",
  });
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
    'apps/web/src/auth.ts': `import 'better-auth/react';
      import '@better-auth/expo/client';
      import 'better-auth/client/plugins';
      import '@trpc/server/observable';`,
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

test('follow runtime imports through shared packages and domain helpers', () => {
  const shared = {
    ...web,
    'packages/shared/package.json': {
      name: '@example/shared',
      exports: rootExport,
    },
    'packages/shared/src/index.ts': "export * from './link.mjs';",
    'packages/shared/src/link.mjs': "export * from './helper.js';",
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
          ...rootExport,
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

test('API routers cannot access database drivers directly or through auth re-exports', () => {
  const files = {
    ...packages,
    'packages/auth/src/index.ts':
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
    import '@example/auth';`,
    },
    /posts.ts.*pg.*API.*database/,
    /posts.ts.*drizzle-orm.*API.*database/,
    /auth\/src\/index.ts.*@example\/db.*API.*database/,
    /auth\/src\/index.ts.*drizzle-orm.*API.*database/,
  );
});
