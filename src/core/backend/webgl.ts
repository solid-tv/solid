// The @solidtv/renderer backend: what `#backend` resolves to by default
// (types.ts). The renderer draws with WebGL and SDF text, or with Canvas2D
// and web fonts in a build that defines `__renderCanvas__: true`.
import {
  RendererMain,
  prefetchFont as prefetch,
  type FontLoadOptions as RendererFontLoadOptions,
  type FontPrefetchOptions,
  type RendererMainSettings,
} from '@solidtv/renderer';
import type { Backend } from './types.js';

export * as shaders from '@solidtv/renderer/webgl/shaders';

/** Whether this build draws with the DOM renderer instead of `@solidtv/renderer`. */
export const DOM_RENDERING: boolean = false;

// The renderer's own build flag, read as the renderer reads it: defined by
// the app's bundler it folds, and the other build's fonts drop out below.
const RENDER_CANVAS: boolean =
  typeof __renderCanvas__ !== 'undefined' ? __renderCanvas__ : false;

export const createRendererMain: Backend['createRendererMain'] = (
  settings,
  rootId,
) => new RendererMain(settings as RendererMainSettings, rootId);

// The download starts now; the stage-dependent half is owed (attachFont).
export const prefetchFont: Backend['prefetchFont'] = (font) => {
  prefetch(font as FontPrefetchOptions);
  return true;
};

// Each build of the renderer has one kind of font and rejects the other's:
// SDF in the WebGL build, a web font (`fontUrl`) in the Canvas2D build.
export const attachFont: Backend['attachFont'] = (renderer, font) => {
  const stage = (renderer as RendererMain).stage;
  const sdf = font.type === 'msdf' || font.type === 'ssdf';
  if (RENDER_CANVAS) {
    return sdf || font.fontUrl === undefined
      ? undefined
      : stage.loadFont('canvas', font as RendererFontLoadOptions);
  }
  return sdf
    ? stage.loadFont('sdf', font as RendererFontLoadOptions)
    : undefined;
};
