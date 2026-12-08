export type * from '@solidtv/solid/jsx-runtime';
export * from './core/index.js';
export type * from './core/index.js';
export type {
  KeyEventLike,
  KeyEventTarget,
  KeyHandler,
  KeyMap,
} from './core/focusManager.js';
export { activeElement, setActiveElement } from './core/activeElement.js';
export { setActiveElementCore } from './core/focusManager.js';
export * from './utils.js';
export * from './render.js';
export * from './types.js';
// Solid 2.0 names. `Suspense`, `SuspenseList` and `ErrorBoundary` are now
// `Loading`, `Reveal` and `Errored`, and `Index` is `<For keyed={false}>`.
// There are no aliases for the old names.
export { For, Show, Switch, Match, Reveal, Errored, Repeat } from 'solid-js';
// Not Solid's own: it keeps its content while the fallback shows again.
export { Loading } from './Loading.js';
