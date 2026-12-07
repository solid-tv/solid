// @vitest-environment node
//
// The main and primitives entries, built for production as an app builds
// them: what they import from outside this package, and what is not in them.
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

v.describe('the main and primitives entries, built for production', () => {
  const imported = new Set<string>();
  let code = '';

  v.beforeAll(async () => {
    // A production build, whatever mode the tests themselves run in: it is
    // NODE_ENV that Vite reads `import.meta.env.DEV` from.
    const nodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const result = await build({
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
      const outputs = Array.isArray(result) ? result : [result];
      for (const output of outputs) {
        if (!('output' in output)) continue;
        for (const chunk of output.output) {
          if ('code' in chunk) code += chunk.code;
        }
      }
    } finally {
      process.env.NODE_ENV = nodeEnv;
    }
  }, 60_000);

  // Each one is a dependency or a peer in package.json, so adding one is a
  // decision: the list is pinned here.
  v.test(
    'import solid-js, @solidjs/universal and the renderer, and nothing else',
    () => {
      v.expect([...imported].sort()).toEqual([
        '@solidjs/universal',
        '@solidtv/renderer',
        'solid-js',
      ]);
    },
  );

  // Debugging aids are for development builds: Config.focusDebug's outline
  // styles and Virtual's `debugInfo` log ride on `isDev`, as keyDebug and
  // focusHistoryDebug do.
  v.test('carry no debug-only code', () => {
    v.expect(code.length).toBeGreaterThan(10_000);
    v.expect(code.includes('[data-focus=')).toBe(false);
    v.expect(code.includes('[Virtual]')).toBe(false);
  });
});
