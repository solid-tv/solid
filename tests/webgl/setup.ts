/// <reference types="vite/client" />
// Shared setup for the real-renderer tests: one @solidtv/renderer instance
// per test file. vitest.webgl.config.ts runs them on the WebGL build, with
// the Lato MSDF font loaded before anything renders; vitest.canvas.config.ts
// on the Canvas2D build, with the browser's own sans-serif.
import { RendererMain } from '@solidtv/renderer';
import { Config, createRenderer, loadFonts } from '@solidtv/solid';
import latoData from './fonts/Lato-Regular.msdf.json?url';
import latoAtlas from './fonts/Lato-Regular.msdf.png?url';

// The renderer's build flag: each config defines it.
declare const __renderCanvas__: boolean;

/** Whether this run draws with the renderer's Canvas2D build. */
export const CANVAS: boolean = __renderCanvas__;

// The Canvas2D build has no SDF text; `sans-serif` is there without a load.
export const FONT_FAMILY = CANVAS ? 'sans-serif' : 'Lato';

/** The font every test lays text out with. */
export function latoFont(fontFamily: string) {
  return {
    type: 'msdf' as const,
    fontFamily,
    atlasDataUrl: latoData,
    atlasUrl: latoAtlas,
  };
}

// Read once, at the first text render: set before anything renders.
Config.fontSettings = { fontFamily: FONT_FAMILY, fontSize: 30 };

const root = document.createElement('div');
document.body.appendChild(root);

// The build picks the engine and the text engine: none to pass.
Config.rendererOptions = {
  appWidth: 1920,
  appHeight: 1080,
};

// Called before createRenderer, as apps do: the download overlaps the boot.
// The Canvas2D run lists it too, as an app built for both does: Solid skips
// an SDF font there, and the promise resolves all the same.
const fontsReady = loadFonts([latoFont('Lato')]);

const created = createRenderer(Config.rendererOptions, root);

// The point of these tests: @solidtv/renderer, not the DOM renderer, and the
// build of it this run's config asked for.
if (!(created.renderer instanceof RendererMain)) {
  throw new Error('tests/webgl must run on @solidtv/renderer, not the DOM');
}
const renderMode = created.renderer.getCapabilities().renderMode;
if (renderMode !== (CANVAS ? 'canvas' : 'webgl')) {
  throw new Error(
    `__renderCanvas__ is ${CANVAS}, but the renderer draws with ${renderMode}`,
  );
}

export const render = created.render;
export const renderer: RendererMain = created.renderer;

// Resolves once the description and the atlas are in (FontRegistry); at once
// in the Canvas2D run.
await fontsReady;

let frames = 0;
renderer.on('frameTick', () => {
  frames++;
});

/** Frames the renderer has run since it started (its `frameTick` events). */
export const frameCount = () => frames;

const nextFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      // A macrotask after the frame: Solid's post-mutation microtask and
      // anything the frame's events queued have run by then.
      setTimeout(resolve, 0);
    });
  });

/**
 * Wait until layout has settled: no frame requested (renderer 2.x's
 * frameRequested: a dirty node, a pending reprocessUpdates callback, a
 * requested render) for two animation frames in a row. Text lays out in the
 * renderer's frame, its `loaded` event runs Solid's flex, and the writes it makes
 * mark nodes dirty again, so "no update pending" means nothing is.
 */
export async function settle(maxFrames = 300): Promise<void> {
  let quiet = 0;
  for (let i = 0; i < maxFrames; i++) {
    await nextFrame();
    if (!renderer.frameRequested) {
      if (++quiet === 2) {
        return;
      }
    } else {
      quiet = 0;
    }
  }
  throw new Error(`layout did not settle in ${maxFrames} frames`);
}
