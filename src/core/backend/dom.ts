// The DOM backend: what `#backend` resolves to under the `@solidtv/dom`
// resolve condition (types.ts).
import { DOMRendererMain, loadFontToDom } from '../dom-renderer/domRenderer.js';
import type { Backend } from './types.js';

/** Whether this build draws with the DOM renderer instead of `@solidtv/renderer`. */
export const DOM_RENDERING: boolean = true;

export const shaders = {} as Backend['shaders'];

export const createRendererMain: Backend['createRendererMain'] = (
  settings,
  rootId,
) => new DOMRendererMain(settings, rootId);

// Fonts go to the document, never to a stage: nothing is owed for later, and
// the DOM renderer measures its texts again itself when one loads.
export const prefetchFont: Backend['prefetchFont'] = (font) => {
  if ('fontUrl' in font) {
    loadFontToDom(font);
  }
  return false;
};

export const attachFont: Backend['attachFont'] = (_renderer, font) => {
  if ('fontUrl' in font) {
    loadFontToDom(font);
  }
  return undefined;
};
