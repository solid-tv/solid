import * as s from 'solid-js';
import { ElementNode } from './core/index.js';

/**
 * Solid's `Loading`, for a renderer that destroys a node when it is removed.
 *
 * When a boundary that has shown its content goes back to its fallback (its
 * `on` value changed, or something new under it is pending), Solid takes the
 * content out of the tree and puts the same nodes back once it is ready.
 * SolidTV destroys a removed node a microtask later, so with Solid's own
 * `Loading` that content comes back with no renderer node behind it. This
 * one keeps the content's top nodes while the boundary lives.
 */
export function Loading(props: {
  fallback?: s.Element;
  on?: unknown;
  children: s.Element;
}): s.Element {
  const inner = {
    // A getter: the fallback is built only when something is pending.
    get fallback() {
      return props.fallback;
    },
    get children() {
      return keep(() => props.children);
    },
  } as Parameters<typeof s.Loading>[0];
  // Solid asks whether `on` is there at all, not for its value.
  if ('on' in props) {
    Object.defineProperty(inner, 'on', {
      get: () => props.on,
      enumerable: true,
    });
  }
  return s.Loading(inner);
}

/** Runs inside the boundary: its content, with the top nodes kept. */
function keep(fn: () => s.Element): s.Element {
  const resolved = s.children(fn);
  let kept: ElementNode[] = [];
  s.createRenderEffect(
    () => resolved.toArray(),
    (list) => {
      const next: ElementNode[] = [];
      for (let i = 0; i < list.length; i++) {
        const node = list[i];
        if (node instanceof ElementNode) {
          if (kept.indexOf(node) !== -1) {
            next.push(node);
          } else if (!node.preserve) {
            // One the app preserves is the app's to destroy.
            node.preserve = true;
            next.push(node);
          }
        }
      }
      // What the content no longer has is let go.
      for (let i = 0; i < kept.length; i++) {
        if (next.indexOf(kept[i]!) === -1) {
          release(kept[i]!);
        }
      }
      kept = next;
    },
  );
  s.onCleanup(() => {
    for (let i = 0; i < kept.length; i++) {
      release(kept[i]!);
    }
    kept = [];
  });
  return resolved as unknown as s.Element;
}

/**
 * Gives a kept node back to the rule for every other node. One that is out
 * of the tree has had its removal already, so it is destroyed here.
 */
function release(node: ElementNode): void {
  node.preserve = false;
  if (node._detached) {
    node.destroy();
  }
}
