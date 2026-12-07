import type { ElementText, TextNode } from '../core/index.js';
import {
  Config,
  ElementNode,
  activeElement,
  isElementNode,
  isFunction,
  rootNode,
} from '../index.js';
import { createSignal, getOwner, onCleanup, runWithOwner } from 'solid-js';

type CustomState = `$${string}`;

type RenderableNode = ElementNode | ElementText | TextNode;

interface MouseStateOptions {
  hoverState: CustomState;
  pressedState: CustomState;
}

interface UseMouseOptions {
  customStates?: MouseStateOptions;
  /**
   * Hit-test children that draw outside their parent's bounds. A subtree is
   * cut off only where a node has `clipping` set; otherwise the search keeps
   * descending even when the pointer misses the node itself. Off by default:
   * the default search stops at any node the pointer misses.
   */
  respectClipping?: boolean;
}

export function addCustomStateToElement(
  element: RenderableNode,
  state: CustomState,
): void {
  (element as ElementNode).states?.add(state);
}

export function removeCustomStateFromElement(
  element: RenderableNode,
  state: CustomState,
): void {
  (element as ElementNode)?.states?.remove(state);
}

export function hasCustomState(
  element: RenderableNode,
  state: CustomState,
): boolean {
  return (element as ElementNode).states?.has(state);
}

function createKeyboardEvent(
  key: string,
  keyCode: number,
  eventName: string = 'keydown',
): KeyboardEvent {
  const event = new KeyboardEvent(eventName, {
    key,
    keyCode,
    which: keyCode,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    bubbles: true,
  });

  // Chrome < 51 (LG webOS 3.x runs Chrome 38) ignores the key/keyCode/which
  // members of KeyboardEventInit, so the event arrives with key '' / keyCode 0
  // and the focusManager drops it. Force the values onto the instance so Magic
  // Remote clicks and scrolls still map to keys on those devices.
  if (event.key !== key || event.keyCode !== keyCode) {
    Object.defineProperty(event, 'key', { get: () => key });
    Object.defineProperty(event, 'keyCode', { get: () => keyCode });
    Object.defineProperty(event, 'which', { get: () => keyCode });
  }

  return event;
}

const [cursorVisible, setCursorVisible] = createSignal(false);

let listening = false;

// webOS dispatches `cursorStateChange` on `document` whenever the Magic Remote
// pointer appears or disappears; `detail.visibility` is the new state.
const handleCursorStateChange = (event: Event) => {
  setCursorVisible(
    Boolean(
      (event as CustomEvent<{ visibility?: boolean }>).detail?.visibility,
    ),
  );
};

// A single, app-lifetime listener backs every caller so a page full of rails
// does not attach one listener per rail. Attached lazily on first read.
const ensureListening = () => {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  document.addEventListener(
    'cursorStateChange',
    handleCursorStateChange,
    false,
  );
};

/**
 * Reactive accessor for webOS Magic Remote cursor visibility. `true` while the
 * pointer is on screen, `false` otherwise.
 */
export const isCursorVisible = () => {
  ensureListening();
  return cursorVisible();
};

// The wheel is throttled: its events within 250ms come to one key press,
// 250ms after the first, in the direction of the last.
let scrollThrottle: ReturnType<typeof setTimeout> | undefined;
let lastWheelDeltaY = 0;
let scrollTimeout: ReturnType<typeof setTimeout>;

const scrollByWheel = (): void => {
  scrollThrottle = undefined;
  const deltaY = lastWheelDeltaY;
  if (deltaY < 0) {
    document.body.dispatchEvent(createKeyboardEvent('ArrowUp', 38));
  } else if (deltaY > 0) {
    document.body.dispatchEvent(createKeyboardEvent('ArrowDown', 40));
  }

  // clear the last timeout if the user is still scrolling
  clearTimeout(scrollTimeout);
  // after 250ms of no scroll events, we send a keyup event to stop the scrolling
  scrollTimeout = setTimeout(() => {
    document.body.dispatchEvent(createKeyboardEvent('ArrowUp', 38, 'keyup'));
    document.body.dispatchEvent(createKeyboardEvent('ArrowDown', 40, 'keyup'));
  }, 250);
};

const handleScroll = (e: WheelEvent): void => {
  lastWheelDeltaY = e.deltaY;
  if (scrollThrottle === undefined) {
    scrollThrottle = setTimeout(scrollByWheel, 250);
  }
};

const PASSIVE: AddEventListenerOptions = { passive: true };

function findElementWithCustomState<TApp extends ElementNode>(
  myApp: TApp,
  x: number,
  y: number,
  customState: CustomState,
  respectClipping: boolean,
): ElementNode | undefined {
  const path = getChildrenByPosition(myApp, x, y, respectClipping);
  let element: ElementNode | undefined;
  for (let i = path.length - 1; i >= 0; i--) {
    if (hasCustomState(path[i]!, customState)) {
      element = path[i];
      break;
    }
  }
  if (!element) return undefined;

  let p = element.parent;
  while (p?.forwardStates && hasCustomState(p, customState)) {
    element = p;
    p = p.parent;
  }
  return element;
}

function findElementByActiveElement(e: MouseEvent): ElementNode | null {
  const active = activeElement();
  const precision = Config.rendererOptions?.deviceLogicalPixelRatio || 1;
  const px = e.clientX / precision;
  const py = e.clientY / precision;

  if (
    active instanceof ElementNode &&
    testCollision(
      px,
      py,
      (active.lng.absX as number) || 0,
      (active.lng.absY as number) || 0,
      active.width || 0,
      active.height || 0,
    )
  ) {
    return active;
  }

  let parent = active?.parent;
  while (parent) {
    if (
      (isFunction(parent.onMouseClick) || isFunction(parent.onEnter)) &&
      testCollision(
        px,
        py,
        (parent.lng.absX as number) || 0,
        (parent.lng.absY as number) || 0,
        parent.width || 0,
        parent.height || 0,
      )
    ) {
      return parent;
    }
    parent = parent.parent;
  }

  return null;
}

function applyPressedState(
  element: ElementNode,
  pressedState: CustomState,
): void {
  addCustomStateToElement(element, pressedState);
}

function handleElementClick(
  clickedElement: ElementNode,
  e: MouseEvent,
  customStates?: MouseStateOptions,
  pressedElementRef?: { current: ElementNode | null },
): void {
  if (customStates?.pressedState && pressedElementRef?.current) {
    removeCustomStateFromElement(
      pressedElementRef.current,
      customStates.pressedState,
    );
    pressedElementRef.current = null;
  }

  // onMouseClick is mouse-specific, so call it directly.
  if (isFunction(clickedElement.onMouseClick)) {
    clickedElement.onMouseClick(e, clickedElement);
    return;
  }

  // Otherwise focus the element and dispatch a synthetic Enter so the
  // focusManager handles it exactly like a remote/keyboard Enter press:
  clickedElement.setFocus();
  setTimeout(() => {
    document.dispatchEvent(createKeyboardEvent('Enter', 13));
    setTimeout(
      () =>
        document.body.dispatchEvent(createKeyboardEvent('Enter', 13, 'keyup')),
      1,
    );
  }, 1);
}

function createHandleClick<TApp extends ElementNode>(
  myApp: TApp,
  respectClipping: boolean,
  customStates?: MouseStateOptions,
  pressedElementRef?: { current: ElementNode | null },
) {
  return (e: MouseEvent): void => {
    const clickedElement = customStates
      ? findElementWithCustomState(
          myApp,
          e.clientX,
          e.clientY,
          customStates.hoverState,
          respectClipping,
        )
      : findElementByActiveElement(e);

    if (!clickedElement) {
      return;
    }

    handleElementClick(clickedElement, e, customStates, pressedElementRef);
  };
}

function createHandleMouseDown<TApp extends ElementNode>(
  myApp: TApp,
  respectClipping: boolean,
  customStates?: MouseStateOptions,
  pressedElementRef?: { current: ElementNode | null },
) {
  return (e: MouseEvent): void => {
    if (!customStates) {
      return;
    }

    const pressedElement = findElementWithCustomState(
      myApp,
      e.clientX,
      e.clientY,
      customStates.hoverState,
      respectClipping,
    );

    if (!pressedElement) {
      return;
    }

    applyPressedState(pressedElement, customStates.pressedState);
    if (pressedElementRef) {
      pressedElementRef.current = pressedElement;
    }
  };
}

function testCollision(
  px: number,
  py: number,
  cx: number,
  cy: number,
  cw: number = 0,
  ch: number = 0,
): boolean {
  return px >= cx && px <= cx + cw && py >= cy && py <= cy + ch;
}

function isNodeAtPosition(
  node: ElementNode | ElementText | TextNode,
  x: number,
  y: number,
): node is ElementNode {
  if (!isElementNode(node)) {
    return false;
  }

  return (
    node.alpha !== 0 &&
    !node.skipFocus &&
    testCollision(
      x,
      y,
      (node.lng.absX as number) || 0,
      (node.lng.absY as number) || 0,
      node.width || 0,
      node.height || 0,
    )
  );
}

// Depth-first search for the topmost hit, used when `respectClipping` is on.
// Descends through nodes the pointer misses unless they clip; pushes only
// nodes the pointer is over onto `path` (ancestors first). Returns whether
// anything in this subtree was hit.
function collectHitPath(
  node: ElementNode | ElementText | TextNode,
  px: number,
  py: number,
  path: ElementNode[],
): boolean {
  if (!isElementNode(node) || node.alpha === 0 || node.skipFocus) {
    return false;
  }

  const hit = testCollision(
    px,
    py,
    (node.lng.absX as number) || 0,
    (node.lng.absY as number) || 0,
    node.width || 0,
    node.height || 0,
  );
  if (!hit && node.clipping) return false;
  if (hit) path.push(node);

  // Topmost first: higher zIndex, then later sibling (as in the default
  // search). Index tiebreak, since old webOS engines have no stable sort.
  const children = node.children;
  const order: number[] = [];
  for (let i = children.length - 1; i >= 0; i--) order.push(i);
  order.sort(
    (a, b) =>
      ((children[b] as ElementNode).zIndex ?? -1) -
        ((children[a] as ElementNode).zIndex ?? -1) || b - a,
  );
  for (const i of order) {
    if (collectHitPath(children[i]!, px, py, path)) return true;
  }

  return hit;
}

function getChildrenByPosition<TElement extends ElementNode = ElementNode>(
  node: TElement,
  x: number,
  y: number,
  respectClipping = false,
): TElement[] {
  const result: TElement[] = [];
  const precision = Config.rendererOptions?.deviceLogicalPixelRatio || 1;
  const px = x / precision;
  const py = y / precision;

  if (respectClipping) {
    collectHitPath(node, px, py, result);
    return result;
  }

  let current: ElementNode | ElementText | TextNode | undefined = node;
  while (current && isNodeAtPosition(current, px, py)) {
    result.push(current as TElement);

    let best: ElementNode | undefined;
    let bestZ = -Infinity;
    for (const child of current.children) {
      if (!isNodeAtPosition(child, px, py)) continue;
      const z = child.zIndex ?? -1;
      if (z >= bestZ) {
        bestZ = z;
        best = child;
      }
    }
    if (!best) break;
    current = best;
  }

  return result;
}

export function useMouse<TApp extends ElementNode = ElementNode>(
  myApp: TApp = rootNode as TApp,
  throttleBy: number = 100,
  options?: UseMouseOptions,
): void {
  let previousElement: ElementNode | null = null;
  const pressedElementRef: { current: ElementNode | null } = { current: null };
  const customStates = options?.customStates;
  const hoverState = customStates?.hoverState;
  const respectClipping = options?.respectClipping ?? false;
  const handleClick = createHandleClick(
    myApp,
    respectClipping,
    customStates,
    pressedElementRef,
  );
  const handleMouseDown = createHandleMouseDown(
    myApp,
    respectClipping,
    customStates,
    pressedElementRef,
  );
  const owner = getOwner();
  const handleClickContext = (e: MouseEvent) => {
    runWithOwner(owner, () => handleClick(e));
  };
  const handleMouseDownContext = (e: MouseEvent) => {
    runWithOwner(owner, () => handleMouseDown(e));
  };

  const focusKey = Config.focusStateKey;

  // The element under the pointer takes the hover state, or the focus.
  const hover = (): void => {
    const path = getChildrenByPosition(
      myApp,
      pointerX,
      pointerY,
      respectClipping,
    );
    let activeElm: ElementNode | undefined;
    for (let i = path.length - 1; i >= 0; i--) {
      const el = path[i]!;
      if (
        el.onEnter ||
        el.onMouseClick ||
        el.onFocus ||
        el[focusKey] ||
        (hoverState && el[hoverState])
      ) {
        activeElm = el;
        break;
      }
    }

    if (!activeElm) {
      if (previousElement && hoverState) {
        removeCustomStateFromElement(previousElement, hoverState);
        previousElement = null;
      }
      return;
    }

    let p = activeElm.parent;
    while (p?.forwardStates) {
      activeElm = p;
      p = p.parent;
    }

    // Update Row & Column Selected property
    const activeElmParent = activeElm.parent;
    if (activeElmParent?.selected !== undefined) {
      activeElmParent.selected = activeElmParent.children.indexOf(activeElm);
    }

    if (previousElement && previousElement !== activeElm && hoverState) {
      removeCustomStateFromElement(previousElement, hoverState);
    }

    if (hoverState) {
      addCustomStateToElement(activeElm, hoverState);
    } else {
      activeElm.setFocus();
    }

    previousElement = activeElm;
  };

  // When the pointer's moves come to a hover. As it was with
  // @solid-primitives' createScheduled over a throttle, state for state:
  //  - a window is open (`hoverTimer`): moves only record the position, and
  //    the window's end hovers at the last one;
  //  - a window has just ended (`hoverAtOnce`): the next move hovers at once;
  //  - otherwise the next move opens a window of `throttleBy` ms.
  // The first window opens here, so the first hover comes `throttleBy` ms
  // from now, wherever the pointer then is (the origin, if it has not moved).
  let pointerX = 0;
  let pointerY = 0;
  let hoverAtOnce = false;
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;

  const endHoverWindow = (): void => {
    hoverTimer = undefined;
    hoverAtOnce = true;
    hover();
  };

  const pointerAt = (x: number, y: number): void => {
    if (x === pointerX && y === pointerY) {
      return;
    }
    pointerX = x;
    pointerY = y;
    if (hoverTimer !== undefined) {
      return;
    }
    if (hoverAtOnce) {
      hoverAtOnce = false;
      hover();
    } else {
      hoverTimer = setTimeout(endHoverWindow, throttleBy);
    }
  };

  // The mouse reports page coordinates, a touch its client ones (as
  // @solid-primitives/mouse read them).
  const handleMouseMove = (e: MouseEvent): void => {
    pointerAt(e.pageX, e.pageY);
  };
  const handleTouch = (e: TouchEvent): void => {
    const touch = e.touches[0];
    if (touch !== undefined) {
      pointerAt(touch.clientX, touch.clientY);
    }
  };

  window.addEventListener('wheel', handleScroll);
  window.addEventListener('click', handleClickContext);
  window.addEventListener('mousedown', handleMouseDownContext);
  window.addEventListener('mousemove', handleMouseMove, PASSIVE);
  window.addEventListener('dragover', handleMouseMove, PASSIVE);
  window.addEventListener('touchstart', handleTouch, PASSIVE);
  window.addEventListener('touchmove', handleTouch, PASSIVE);
  hoverTimer = setTimeout(endHoverWindow, throttleBy);

  if (owner) {
    onCleanup(() => {
      clearTimeout(hoverTimer);
      window.removeEventListener('wheel', handleScroll);
      window.removeEventListener('click', handleClickContext);
      window.removeEventListener('mousedown', handleMouseDownContext);
      window.removeEventListener('mousemove', handleMouseMove, PASSIVE);
      window.removeEventListener('dragover', handleMouseMove, PASSIVE);
      window.removeEventListener('touchstart', handleTouch, PASSIVE);
      window.removeEventListener('touchmove', handleTouch, PASSIVE);
    });
  }
}
