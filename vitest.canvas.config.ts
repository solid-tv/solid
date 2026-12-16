// The real-renderer tests (vitest.webgl.config.ts) on @solidtv/renderer's
// Canvas2D build: the 2D context and web fonts, no WebGL and no SDF text.
//
//   pnpm test:canvas   (vitest run --config=vitest.canvas.config.ts)
import { configDefaults, mergeConfig } from 'vitest/config';
import webgl from './vitest.webgl.config.js';

export default mergeConfig(webgl, {
  define: {
    // The one difference from the WebGL run, as in an app's build.
    __renderCanvas__: true,
  },
  test: {
    exclude: [
      ...configDefaults.exclude,
      // Pins text sizes to Lato's SDF metrics; tests/webgl/canvas.test.tsx
      // has this build's text layout.
      'tests/webgl/flex-text.test.tsx',
    ],
  },
});
