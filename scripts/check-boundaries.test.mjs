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
  const web = {
    ...packages,
    'apps/web/package.json': { name: '@example/web' },
  };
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
      ...packages,
      'apps/web/package.json': { name: '@example/web' },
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
    ...packages,
    'apps/web/package.json': { name: '@example/web' },
    'apps/web/src/link.ts':
      "import {observable} from '@trpc/server/observable';",
  });
});

test('follow runtime imports through shared packages and domain helpers', () => {
  const shared = {
    ...packages,
    'packages/shared/package.json': { name: '@example/shared' },
    'apps/web/package.json': { name: '@example/web' },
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
