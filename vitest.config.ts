import { configDefaults, defineConfig } from 'vitest/config';
import solidPlugin from '@solidjs/vite-plugin';

export default defineConfig(() => ({
  define: {
    __DEV__: false,
  },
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
  test: {
    watch: false,
    // Real-renderer tests run in a browser: vitest.webgl.config.ts.
    exclude: [
      ...configDefaults.exclude,
      'tests/webgl/**',
      'bench/**',
      // .claude/** holds nested git worktrees with their own copies of tests.
      '.claude/**',
    ],
    isolate: false,
    passWithNoTests: true,
    environment: 'jsdom',
    server: {
      deps: {
        // Every Solid package goes through Vite, so they share one module
        // graph and one set of resolve conditions (the browser development
        // builds), and vi.resetModules() re-evaluates all of them together:
        // tests/mergeProps.test.ts loads them again with Proxy stubbed away.
        inline: [/solid-js/, /@solidjs[\\/+]/, /@solid-primitives[\\/+]/],
      },
    },
  },
  resolve: {
    // '@solidtv/dom': these tests run on the DOM renderer (package.json
    // `imports`, `#backend`). tests/webgl runs the default, WebGL.
    conditions: ['@solidtv/dom', '@solidtv/source', 'browser', 'development'],
    alias: [
      // @solidjs/router ships its factory as untranspiled .jsx under the
      // `solid` condition, so the Solid plugin compiles it with our
      // moduleName. Its JSX is all component tags, which compile to
      // renderer-agnostic createComponent calls, but under pnpm's strict
      // layout the router cannot resolve `@solidtv/solid` from inside
      // node_modules. Point it at the source.
      {
        find: /^@solidtv\/solid$/,
        replacement: new URL('./src/index.ts', import.meta.url).pathname,
      },
    ],
  },
}));
