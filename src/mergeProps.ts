import { merge } from 'solid-js';

/**
 * Whether the host engine implements ES2015 `Proxy`. Chrome < 49 — notably the
 * Chrome 38 engine on LG webOS 3.x and older Tizen — does not, which changes how
 * solid-js merges props (see {@link mergeProps}).
 *
 * Solid keeps the same check internally (`@solidjs/signals`) but does not
 * export it from `solid-js`, so this mirrors the expression.
 */
export const SUPPORTS_PROXY = typeof Proxy === 'function';

/**
 * Mirror of solid-js's internal `resolveSource`: a reactive spread source is
 * handed to `merge` as a thunk; calling it yields the object to merge.
 */
function resolveSource(source: unknown): unknown {
  const value =
    typeof source === 'function' ? (source as () => unknown)() : source;
  return value == null ? {} : value;
}

/**
 * Proxy-free-safe `merge`, re-exported by the renderer under the name
 * `mergeProps` because that is what the JSX compiler emits for a spread on a
 * component (`moduleName: '@solidtv/solid'` gives
 * `import { mergeProps } from '@solidtv/solid'`). A spread on an element does
 * not come through here: the compiler hands its sources to `spread`.
 *
 * With `Proxy` this is solid-js's `merge` unchanged. Without `Proxy`
 * (Chrome 38 / webOS 3), `merge` wraps each function source in `createMemo`
 * and then enumerates each source with `Object.getOwnPropertyNames`. A
 * reactive spread — e.g. `<Comp {...someFn()} />`, which the compiler passes
 * as a *function* — reaches that enumeration as the memo accessor, so it
 * yields `['length','name']` instead of the object's props, and every
 * spread-provided prop is silently dropped.
 *
 * Resolving function sources to their objects first lets the fallback enumerate
 * real props. Getters are preserved, so values stay reactive; only a source
 * whose object *identity* changes over time won't re-track — an accepted limit
 * of running without `Proxy`.
 *
 * Checked against solid-js 2.0.5: the 1.x bug shape is unchanged there, and
 * so is this fix.
 *
 * @see https://github.com/solidjs/solid/issues/2282
 */
export const mergeProps = (
  SUPPORTS_PROXY
    ? // solid-js's merge itself: every component spread calls this, and a
      // wrapper would make an argument array per call.
      merge
    : (...sources: unknown[]) =>
        merge(
          ...(sources.map((source) =>
            typeof source === 'function' ? resolveSource(source) : source,
          ) as Parameters<typeof merge>),
        )
) as typeof merge;
