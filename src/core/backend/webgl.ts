// The WebGL backend: what `#backend` resolves to by default (types.ts).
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

export const createRendererMain: Backend['createRendererMain'] = (
  settings,
  rootId,
) => new RendererMain(settings as RendererMainSettings, rootId);

// The download starts now; the stage-dependent half is owed (attachFont).
export const prefetchFont: Backend['prefetchFont'] = (font) => {
  prefetch(font as FontPrefetchOptions);
  return true;
};

// SDF (renderer 2.x renders SDF text only).
export const attachFont: Backend['attachFont'] = (renderer, font) =>
  'type' in font && (font.type === 'msdf' || font.type === 'ssdf')
    ? (renderer as RendererMain).stage.loadFont(
        'sdf',
        font as RendererFontLoadOptions,
      )
    : undefined;
