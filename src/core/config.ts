import type { RendererMain, RendererMainSettings } from '@solidtv/renderer';
import type {
  TextProps,
  AnimationSettings,
  DollarString,
  StyleEffects,
} from './intrinsicTypes.js';
import {
  type ElementNode,
  convertToShader as defaultConvertToShader,
} from './elementNode.js';
import { setActiveElement as setActiveElementSignal } from './activeElement.js';
import type { DOMRendererMain } from './dom-renderer/domRenderer.js';
import {
  DomRendererMainSettings,
  IRendererShader,
} from './dom-renderer/domRendererTypes.js';

/**
  STATIC LIGHTNING CONFIGURATION \
  Replace the values below with in your build system, \
  or set them in the global scope before importing lightning-core.
  See `vite-env.d.ts` for environment variable type definitions.
*/

export { isDev, DOM_RENDERING, SHADERS_ENABLED } from './env.js';
import { DOM_RENDERING } from './env.js';

/**
 * Whether this build draws with the DOM renderer: `DOM_RENDERING`, as a call.
 *
 * NOTE: inside the package, test `DOM_RENDERING` itself. Bundlers fold the
 * constant and drop the branch of the other backend; they don't inline this
 * call.
 */
export const isDomRendererActive = () => DOM_RENDERING;

/**
 * Whether `renderer` is the DOM renderer. A build has one backend, so every
 * renderer of a DOM build is one and none of a WebGL build is: this does not
 * refer to the class, which would bring the DOM renderer into a WebGL bundle.
 */
export function isDomRenderer(
  _renderer: RendererMain | DOMRendererMain,
): _renderer is DOMRendererMain {
  return DOM_RENDERING;
}

/**
  RUNTIME LIGHTNING CONFIGURATION \
  This configuration can be set at runtime, but it is recommended to set it
  before running any Lightning modules to ensure consistent behavior across the application.
*/
export interface Config {
  debug: boolean;
  focusDebug: boolean;
  keyDebug: boolean;
  focusHistoryDebug: number;
  animationSettings?: AnimationSettings;
  animationsEnabled: boolean;
  fontSettings: Partial<TextProps>;
  /**
   * Renderer settings. Typed as an intersection rather than a union so a single
   * config object can be authored without narrowing per renderer: which fields
   * are honored depends on the active renderer (WebGL/Canvas vs DOM), and every
   * field is optional.
   */
  rendererOptions?: Partial<RendererMainSettings> & DomRendererMainSettings;
  /**
   * Hook the focus manager calls to publish the active element. Defaults to
   * writing the {@link activeElement} signal directly; a custom focus manager
   * (or the built-in `useFocusManager`) may reassign this — e.g. to run the
   * write inside a captured Solid owner context. This is the seam that keeps
   * the `activeElement` signal decoupled from focus-manager logic.
   */
  setActiveElement: (elm: ElementNode) => void;
  focusStateKey: DollarString;
  lockStyles?: boolean;
  fontWeightAlias?: Record<string, number | string>;
  throttleInput?: number;
  /**
   * For devices that never set `KeyboardEvent.repeat`: while a key is held
   * they send a stream of `repeat=false` key-downs, and one key-up on release.
   * With this set (in ms), a key-down of a key that has had no key-up since
   * its previous key-down, arriving within this many ms of it, is marked as a
   * repeat (`repeat` reads `true`) before anything handles it. It must cover
   * the device's initial auto-repeat delay. A key-up that never arrives stops
   * mattering once the window passes. Off by default: on a key that swallows
   * key-up (webOS OK), a second tap inside the window would read as a repeat.
   */
  inferKeyRepeat?: number;
  /**
   * Call `preventDefault()` on every key event the app consumed: a handler
   * returned `true`, or the focus manager dropped the press itself (a
   * throttled press, a suppressed repeat). A host that hands the system
   * whatever the app leaves unhandled, such as the Menu button on tvOS,
   * reads it to tell the two apart. Off by default: in a browser it would
   * also stop the default action of every handled key.
   */
  preventDefaultOnHandledKeys: boolean;
  /** Ms between two tasks of the task queue (scheduleTask). Default: 16. */
  taskDelay?: number;
  convertToShader: (_node: ElementNode, v: StyleEffects) => IRendererShader;
  stateOrder?: DollarString[];
}

export const Config: Config = {
  debug: false,
  focusDebug: false,
  keyDebug: false,
  focusHistoryDebug: 0,
  animationsEnabled: true,
  animationSettings: {
    duration: 250,
    easing: 'ease-in-out',
  },
  convertToShader: defaultConvertToShader,
  setActiveElement: (elm) => setActiveElementSignal(elm),
  fontSettings: {
    fontFamily: 'Ubuntu',
    fontSize: 100,
  },
  fontWeightAlias: {
    thin: 100,
    light: 300,
    regular: '',
    400: '',
    medium: 500,
    bold: 700,
    black: 900,
  },
  focusStateKey: '$focus',
  lockStyles: true,
  preventDefaultOnHandledKeys: false,
  rendererOptions: {},
  stateOrder: [],
};
