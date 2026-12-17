// @vitest-environment node
//
// What a bundle contains, per backend. A build has exactly one: the WebGL
// renderer with no configuration, the DOM renderer under the `@solidtv/dom`
// resolve condition (package.json `imports`, `#backend`). Nothing is set at
// run time. @solidtv/renderer is itself two builds, picked by the app's
// `__renderCanvas__` define: WebGL, or Canvas2D when it is true.
//
// The slice (fixtures/backendSlice.ts) is bundled with @solidtv/renderer in
// it, as an app's is, and not minified, so the marks below can be read.
import * as v from 'vitest';
import { build } from 'vite';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const slice = fileURLToPath(
  new URL('./fixtures/backendSlice.ts', import.meta.url),
);

/**
 * The app slice, bundled as an app resolving `conditions` and defining
 * `define` would bundle it.
 */
async function bundle(
  conditions: string[],
  define: Record<string, boolean> = {},
): Promise<string> {
  const result = await build({
    root,
    configFile: false,
    logLevel: 'silent',
    define,
    resolve: { conditions: [...conditions, '@solidtv/source', 'browser'] },
    build: {
      write: false,
      minify: false,
      lib: { entry: slice, formats: ['es'] },
      rollupOptions: { external: [/^solid-js(\/.*)?$/, /^@solidjs\//] },
    },
  });
  const outputs = Array.isArray(result) ? result : [result];
  let code = '';
  for (const output of outputs) {
    if (!('output' in output)) continue;
    for (const chunk of output.output) {
      if ('code' in chunk) code += chunk.code;
    }
  }
  return code;
}

/** Whether `code` defines the DOM renderer's class (not: mentions its name). */
const hasDomRenderer = (code: string) =>
  /\bclass DOMRendererMain\b|\bDOMRendererMain = class\b/.test(code);

/**
 * Whether `code` has the WebGL renderer: it makes its GL context from the
 * canvas, and nothing else in the slice calls getContext.
 */
const hasWebglRenderer = (code: string) => code.includes('getContext(');

/** Whether `code` has shader sources: every vertex shader writes gl_Position. */
const hasShaderSources = (code: string) => code.includes('gl_Position');

/** Whether `code` has the renderer's WebGL backend: it alone hears a lost context. */
const hasGlBackend = (code: string) => code.includes('webglcontextlost');

/** Whether `code` has the renderer's Canvas2D backend: it alone draws text with fillText. */
const hasCanvasBackend = (code: string) => code.includes('fillText');

/** Whether `code` has Solid's call that loads a font of `type` ('sdf', 'canvas'). */
const loadsFontType = (code: string, type: string) =>
  new RegExp(`loadFont\\(\\s*["']${type}["']`).test(code);

v.describe('a bundle has one backend', () => {
  v.test(
    'no configuration: the WebGL renderer, and no DOM renderer',
    async () => {
      const code = await bundle([]);
      v.expect(hasWebglRenderer(code)).toBe(true);
      v.expect(hasShaderSources(code)).toBe(true);
      v.expect(hasDomRenderer(code)).toBe(false);
    },
    60_000,
  );

  v.test(
    'the @solidtv/dom condition: the DOM renderer, no WebGL renderer and no shader sources',
    async () => {
      const code = await bundle(['@solidtv/dom']);
      v.expect(hasDomRenderer(code)).toBe(true);
      v.expect(hasWebglRenderer(code)).toBe(false);
      v.expect(hasShaderSources(code)).toBe(false);
    },
    60_000,
  );

  v.test(
    '__renderCanvas__ false: the WebGL backend and SDF fonts, no Canvas2D backend',
    async () => {
      const code = await bundle([], { __renderCanvas__: false });
      v.expect(hasGlBackend(code)).toBe(true);
      v.expect(loadsFontType(code, 'sdf')).toBe(true);
      v.expect(hasCanvasBackend(code)).toBe(false);
      v.expect(loadsFontType(code, 'canvas')).toBe(false);
    },
    60_000,
  );

  v.test(
    '__renderCanvas__ true: the Canvas2D backend and web fonts, no WebGL backend',
    async () => {
      const code = await bundle([], { __renderCanvas__: true });
      v.expect(hasCanvasBackend(code)).toBe(true);
      v.expect(loadsFontType(code, 'canvas')).toBe(true);
      v.expect(hasGlBackend(code)).toBe(false);
      v.expect(loadsFontType(code, 'sdf')).toBe(false);
      v.expect(hasDomRenderer(code)).toBe(false);
    },
    60_000,
  );
});
