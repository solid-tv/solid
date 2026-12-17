// The backend is the build's choice. This run resolves `#backend` under the
// `@solidtv/dom` condition (vitest.config.ts), so the renderer is the DOM one
// with nothing set at run time; tests/webgl runs the default, WebGL.
import * as v from 'vitest';
import * as lng from '@solidtv/solid';
import { renderer } from './setup.js';

v.describe('backend: a build under the @solidtv/dom condition', () => {
  v.test(
    'createRenderer makes the DOM renderer, with no run-time switch',
    () => {
      v.expect('domRendererEnabled' in lng.Config).toBe(false);
      v.expect(renderer.renderer).toBeInstanceOf(lng.DOMRendererMain);
    },
  );

  v.test(
    'DOM_RENDERING, isDomRendererActive and isDomRenderer report it',
    () => {
      v.expect(lng.DOM_RENDERING).toBe(true);
      v.expect(lng.isDomRendererActive()).toBe(true);
      v.expect(lng.isDomRenderer(renderer.renderer)).toBe(true);
    },
  );
});
