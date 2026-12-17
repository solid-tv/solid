import type { RendererMain, RendererMainSettings } from '@solidtv/renderer';
import type { DOMRendererMain } from '../dom-renderer/domRenderer.js';
import type { DomRendererMainSettings } from '../dom-renderer/domRendererTypes.js';
import type { FontLoadOptions } from '../intrinsicTypes.js';

/**
 * What `#backend` exports beside `DOM_RENDERING`: webgl.ts, or dom.ts under
 * the `@solidtv/dom` resolve condition (package.json `imports`). Only
 * webgl.ts imports the renderer's `RendererMain` and only dom.ts the DOM
 * renderer, so a bundle holds one of them.
 */
export interface Backend {
  createRendererMain(
    settings: RendererMainSettings | DomRendererMainSettings,
    rootId: string | HTMLElement,
  ): RendererMain | DOMRendererMain;
  /**
   * Starts loading `font` before a renderer exists. True when `attachFont`
   * is still owed once there is one.
   */
  prefetchFont(font: FontLoadOptions): boolean;
  /**
   * Hands `font` to `renderer`. Returns the load's promise when the texts
   * that waited for the font are to be measured once it settles.
   */
  attachFont(
    renderer: RendererMain | DOMRendererMain,
    font: FontLoadOptions,
  ): Promise<unknown> | undefined;
  /**
   * The renderer's shader types, for shaders.ts. Empty in a DOM build: the
   * shader sources come in only with the backend that draws them.
   */
  shaders: typeof import('@solidtv/renderer/webgl/shaders');
}
