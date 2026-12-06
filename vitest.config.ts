import { configDefaults, defineConfig } from 'vitest/config';
import solidPlugin from '@solidjs/vite-plugin';

export default defineConfig(() => ({
  define: {
    __DEV__: false,
    SOLIDTV_DOM_RENDERING: true,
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
    conditions: ['@solidtv/source', 'browser', 'development'],
    alias: {
      // @solidjs/router resolves to untranspiled .jsx under the
      // `@solidtv/source` condition, which vitest can't load. Tests only
      // need <Route> to exist.
      '@solidjs/router': new URL(
        './tests/stubs/solidjs-router.ts',
        import.meta.url,
      ).pathname,
    },
  },
}));
