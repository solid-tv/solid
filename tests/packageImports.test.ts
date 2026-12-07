// @vitest-environment node
//
// The packages an app has to resolve to use the main and the primitives
// entries: everything their module graph imports from outside this package.
// Each one is a dependency or a peer in package.json, so adding one is a
// decision: the list is pinned here.
import * as v from 'vitest';
import { build } from 'vite';
import solidPlugin from '@solidjs/vite-plugin';
import { isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const src = (path: string) =>
  fileURLToPath(new URL(`../src/${path}`, import.meta.url));

/** `@scope/name/sub/path` gives `@scope/name`; `name/sub` gives `name`. */
const packageOf = (id: string) =>
  id
    .split('/')
    .slice(0, id.startsWith('@') ? 2 : 1)
    .join('/');

v.test(
  'the main and primitives entries import solid-js, @solidjs/universal and the renderer, and nothing else',
  async () => {
    const imported = new Set<string>();
    await build({
      root,
      configFile: false,
      logLevel: 'silent',
      plugins: [
        solidPlugin({
          refresh: false,
          solid: {
            moduleName: '@solidtv/solid',
            generate: 'universal',
            builtIns: [],
          },
        }),
      ],
      resolve: {
        conditions: ['@solidtv/source', 'browser'],
        alias: [
          { find: /^@solidtv\/solid$/, replacement: src('index.ts') },
          {
            find: /^@solidtv\/solid\/primitives$/,
            replacement: src('primitives/index.ts'),
          },
        ],
      },
      build: {
        write: false,
        minify: false,
        lib: {
          entry: [src('index.ts'), src('primitives/index.ts')],
          formats: ['es'],
        },
        rollupOptions: {
          // Every bare specifier is another package's: noted, and left out
          // of the bundle. This package's own files (relative, absolute,
          // `#backend`, its name through the aliases) are followed.
          external(id) {
            if (
              /^[./#\0]/.test(id) ||
              isAbsolute(id) ||
              /^@solidtv\/solid(\/|$)/.test(id)
            ) {
              return false;
            }
            imported.add(packageOf(id));
            return true;
          },
        },
      },
    });

    v.expect([...imported].sort()).toEqual([
      '@solidjs/universal',
      '@solidtv/renderer',
      'solid-js',
    ]);
  },
  60_000,
);
