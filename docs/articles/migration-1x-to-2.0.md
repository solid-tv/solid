# Migration Guide: SolidTV v1.x to v2.0

SolidTV 2.0 moves the framework onto **SolidJS 2.0**. Solid 2.0 rewrote its
reactive core, split its subpath exports into separate packages, renamed most of
the control-flow components, and changed the custom-renderer contract SolidTV is
built on.

SolidTV absorbs everything it can, but Solid's renames and its new update timing
reach application code. This guide covers what you have to change.

> SolidTV 2.0 is built and tested on `solid-js` 2.0.5 and `@solidjs/router`
> 2.0.1. The 1.x line continues to receive fixes.

## Overview of steps

1. Upgrade `solid-js` to 2.0 and install the Solid 2.0 toolchain
2. Rename the control-flow components (`Suspense` → `Loading`, and friends)
3. Split every `createEffect` into a compute and an effect
4. Add `flush()` wherever you write state and then read it synchronously
5. Replace `createResource`, `batch`, `on`, and the other removed primitives
6. Move lifecycle out of `ref` callbacks
7. Rebuild your router — routes are data now, not `<Route>` components
8. Repoint JSX types at `@solidtv/solid`
9. Replace `/* @once */` and `use:` directives, which the compiler no longer has
10. Give signals written from key handlers `ownedWrite`

---

## 1. Dependencies

```jsonc
{
  "dependencies": {
    "solid-js": "^2.0.5",
    // only if you use @solidtv/solid/primitives/router
    "@solidjs/router": "^2.0.1",
    // only with the router, which imports it
    "@solidjs/web": "^2.0.5",
  },
  "devDependencies": {
    // replaces vite-plugin-solid
    "@solidjs/vite-plugin": "^3.0.1",
  },
}
```

`solid-js`'s subpaths became separate packages: `solid-js/web` is now
`@solidjs/web`, `solid-js/universal` is `@solidjs/universal`, and the store
functions (`createStore`) are exported from `solid-js` itself. Most apps do
not import the first two directly, but check any that do.

The Vite plugin is `@solidjs/vite-plugin`, and it compiles with Solid's
native compiler. `generate: 'universal'` and `moduleName: '@solidtv/solid'`
still work. The `hot` option is gone: pass `refresh: false` to turn hot
reload off.

```ts
import solidPlugin from '@solidjs/vite-plugin';

solidPlugin({
  solid: { moduleName: '@solidtv/solid', generate: 'universal', builtIns: [] },
});
```

A Babel plugin such as SolidTV's `devtools/jsx-locator` goes in the plugin's
`babel` option (`babel: { plugins: [jsxLocator] }`) and needs `@babel/core`
installed in the app.

## 2. Component renames

Solid renamed most control-flow components, and SolidTV re-exports them under
Solid's new names rather than aliasing the old ones. Every one of these fails at
build time — a missing export or an unknown JSX element — so the compiler will
find them all for you.

| v1.x                             | v2.0                  |
| -------------------------------- | --------------------- |
| `Suspense`                       | `Loading`             |
| `SuspenseList`                   | `Reveal`              |
| `ErrorBoundary`                  | `Errored`             |
| `Index`                          | `<For keyed={false}>` |
| `For`, `Show`, `Switch`, `Match` | unchanged             |

`Index` maps onto `<For keyed={false}>` with **no callback changes** — the
signature `(item: Accessor<T>, index: number)` is identical:

```diff
- <Index each={items()}>
-   {(item, index) => <text>{item().label}</text>}
- </Index>
+ <For each={items()} keyed={false}>
+   {(item, index) => <text>{item().label}</text>}
+ </For>
```

Solid also adds `Repeat`, which renders from a **count** rather than an array.
It is not a replacement for `Index`.

The Lightning-aware `Suspense` from `@solidtv/solid/primitives` is likewise now
`Loading`. Note one behaviour change: the 1.x version mounted your children into
a hidden view while suspended so the renderer could warm their textures early.
That relied on 1.x Suspense internals — in 2.0 the children do not exist until
the suspending read resolves, so the off-screen slot was removed rather than
faked.

## 3. `createEffect` takes two functions

This is the largest mechanical change. An effect is now a **tracked compute**
plus an **untracked effect**:

```diff
- createEffect(() => {
-   console.log(count());
- });
+ createEffect(
+   () => count(),
+   (value) => console.log(value),
+ );
```

The compute tracks; the effect does not. Anything the effect needs to react to
must be read in the compute.

Cleanup moved too — return it from the effect instead of calling `onCleanup`:

```diff
  createEffect(
    () => src(),
    (url) => {
      const img = load(url);
-     onCleanup(() => img.cancel());
+     return () => img.cancel();
    },
  );
```

Three rules about what an effect may do, each an error in a dev build:

- **A render effect's callback cannot write a signal** (`createRenderEffect`'s
  second function runs inside its owner). Derive the value with `createMemo`
  instead, or use `createEffect`, whose callback can.
- **An effect callback cannot create a memo, an effect or a root** unless you
  give it an owner: capture `getOwner()` in the component and wrap the
  creation in `runWithOwner(owner, ...)`.
- **A signal read in an effect callback warns** (`STRICT_READ_UNTRACKED`): it
  is not tracked there. Read it in the compute, or wrap a deliberate one-time
  read in `untrack`. The same warning covers a reactive prop read directly in
  a component body.

`createTrackedEffect`, the single-function form, exists but is deprecated in
Solid 2.0: prefer the split. Inside it you cannot call `onCleanup` or create
any reactive primitive.

> A one-argument `createEffect` throws `[MISSING_EFFECT_FN]` at **runtime**, not
> at compile time. TypeScript types the single-argument overload as `never`,
> which is still valid as a statement — so the typechecker will not find these
> for you. Grep for them.

### `createMemo` lost its initial value

`createMemo(fn, initialValue, options)` is now `createMemo(fn, options)`. The
compute's `prev` parameter simply starts as `undefined`:

```diff
- const seen = createMemo((p) => p || props.active, false);
+ const seen = createMemo((p) => p || props.active);
```

Passing the old second argument is a type error (`Expected 1-2 arguments`), so
the compiler finds these. `equals` and `name` still live in `options`.

## 4. Updates are batched — the one silent change

Solid 2.0 batches writes to a microtask. A write is **not visible to a
synchronous read** until it flushes:

```js
setCount(1);
count(); // → still the old value
flush();
count(); // → 1
```

Nothing errors. Code that writes state and then immediately reads it back — or
reads a DOM/node property that a write was expected to have updated — silently
changes behaviour. This is the change most likely to bite, and the only one with
no compiler or runtime signal.

Where you need a synchronous settle point, call `flush()`:

```diff
+ import { flush } from 'solid-js';

  setSelected(3);
+ flush();
  doSomethingWith(container.children[3]);
```

`batch()` is gone — batching is automatic, so delete the call. There is no
`flushSync`; the function is named `flush`.

SolidTV already flushes internally where the framework itself depends on
synchronous visibility — most importantly the focus path, so a keypress landing
immediately after a focus change still sees the new path. You only need `flush()`
in your own write-then-read sequences.

Two more silent changes to signals:

- **`createSignal(fn)` is a derived signal.** A function passed as the initial
  value is run as a compute, not stored. To keep a function in a signal, hold
  it in an object: `createSignal({ handler })`.
- **A promise that resolves to a function has that function called.** An async
  memo treats it as an updater. Resolve to an object that holds it.

## 5. Removed primitives

| Removed                                                                              | Replacement                                                     |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| `batch`                                                                              | nothing — batching is automatic; use `flush()` for a sync point |
| `createResource`                                                                     | an async compute: `createMemo(() => fetchThing())`              |
| `on(deps, fn)`                                                                       | the compute/effect split                                        |
| `createComputed`                                                                     | `createRenderEffect` or `createEffect`                          |
| `mergeProps`                                                                         | `merge`                                                         |
| `splitProps`                                                                         | `omit`                                                          |
| `unwrap`                                                                             | `snapshot`                                                      |
| `onMount`                                                                            | `onSettled`                                                     |
| `produce`, `createMutable`                                                           | store setters mutate a draft directly                           |
| `createSelector`, `createDeferred`, `startTransition`, `useTransition`, `catchError` | see Solid's migration guide                                     |
| `/*@once*/`                                                                          | compute the value before the JSX and pass it by name (below)    |
| `use:` directives                                                                    | a `ref` callback: `ref={(el) => myDirective(el, () => value)}`  |

### Async data

`createResource` is replaced by returning a promise from a compute. Reading the
result suspends to the nearest `<Loading>` boundary:

```diff
- const [data] = createResource(userId, fetchUser);
+ const data = createMemo(() => fetchUser(userId()));

  <Loading fallback={<text>Loading…</text>}>
    <text>{data().name}</text>
  </Loading>
```

A pending read inside an effect's compute does not show the fallback: the
effect waits and runs once with the value. For the 1.x resource behaviour of
`undefined` while loading, with no boundary involved, write a signal from an
effect:

```ts
const [user, setUser] = createSignal<User>();
createEffect(userId, (id) => {
  fetchUser(id).then(setUser);
});
```

### `/* @once */` is gone

The compiler ignores the annotation. A prop expression that contains a call
or a member read is now reactive: on an element with a spread it is read
again every time any prop of that element changes. A handler built inline is
then a new function each time, and a `style` built inline is set again.

```diff
+ const onLeft = chainFunctions(props.onLeft, moveLeft);
+ const style = combineStyles(props.style, RowStyles);
  <view
    {...props}
-   onLeft={/* @once */ chainFunctions(props.onLeft, moveLeft)}
-   style={/* @once */ combineStyles(props.style, RowStyles)}
+   onLeft={onLeft}
+   style={style}
  />
```

A plain identifier, a literal or an object literal of those is static, as
before. Wrap the one-time read of `props` in `untrack` to mark it deliberate.

### `ref` with a spread

With `{...props}` and an explicit `ref` on one element, both the explicit ref
and `props.ref` are applied, the explicit one first. Do not chain them
yourself (`ref={chainRefs(own, props.ref)}`): the app's ref would run twice.

### `omit` is not `splitProps`

`omit` takes **rest arguments**, not an array, and returns a **single object**
rather than a `[picked, rest]` tuple. Passing an array silently returns the
props unchanged:

```diff
- const [local, others] = splitProps(props, ['component']);
+ const others = omit(props, 'component');   // read props.component directly
```

### Context

`Context.Provider` is gone — the context object is itself the provider:

```diff
- <MyContext.Provider value={value}>{props.children}</MyContext.Provider>
+ <MyContext value={value}>{props.children}</MyContext>
```

## 6. Refs are no longer owned

`getOwner()` returns `null` inside a `ref` callback, so `onCleanup()` there
**silently stops working**. Move that lifecycle to `onSettled` or to the
component body.

## 7. Writing signals from key handlers

In a dev build Solid 2.0 rejects a write to reactive state from inside an
owned scope with `[REACTIVE_WRITE_IN_OWNED_SCOPE]`. SolidTV's focus manager
runs key handlers (`onEnter`, `onLeft`, `onSelectedChanged` during
navigation, and the rest) inside the owner `useFocusManager` was called in,
and `useMouse` does the same for clicks. So a signal your handler writes
needs the opt-in, or the error is thrown inside the key listener and the
press does nothing:

```ts
const [count, setCount] = createSignal(0, { ownedWrite: true });

<view onEnter={() => setCount((c) => c + 1)} />;
```

Production builds do not make the check. `onFocus`, `onBlur`, `onCreate`,
`onRender`, `onRemove`, `onDestroy` and `onLayout` run outside an owner and
need nothing. The signals SolidTV hands you (`useFocusStack`,
`createInfiniteItems`, the router's `navigate`) are already opted in.

## 8. TypeScript: JSX types come from SolidTV now

Solid 2.0 no longer ships a `JSX` namespace — each renderer declares its own,
and SolidTV declares the one for `<view>` / `<text>` / `<node>`. Type-only
imports from `solid-js` therefore move:

```diff
- import type { JSX, JSXElement } from 'solid-js';
+ import type { JSX } from '@solidtv/solid';
```

`JSX.Element` keeps working through `@solidtv/solid`. Solid's own renderer-
agnostic equivalent is now the top-level `Element` type, so
`import type { Element } from 'solid-js'` also works if you prefer it — just
note it shadows the DOM `Element` global.

No change is needed to `jsxImportSource: "@solidtv/solid"` in your tsconfig.

## SolidTV-specific changes

Beyond Solid itself:

- **`borderBox` is removed**, with `BorderBoxStyle`. It was a `use:`
  directive, and the compiler no longer has those.
- **`createBlurredImage`** returns a plain accessor rather than a
  `Resource`, since Solid removed the `Resource` type. Reads behave as before
  (`undefined` until the first blur resolves, never suspending), but
  `.loading`, `.error` and `.state` are gone, and a blur that fails is an
  unhandled rejection where 1.x threw on read.
- **`createInfiniteItems`** no longer puts a `<Loading>` boundary above it on
  its fallback while a page is fetched.
- **A style or `$state` block from a Solid store** is still read live on each
  apply, as in 1.8.
- **The DOM renderer is chosen by a resolve condition.** The
  `SOLIDTV_DOM_RENDERING` define and `Config.domRendererEnabled` are removed.
  A DOM build sets the `@solidtv/dom` condition instead
  ([DOM Renderer](/articles/domrenderer.md)); a WebGL build sets nothing and
  no longer contains the DOM renderer, and a DOM build no longer contains
  the WebGL one. One bundle cannot switch between the two at run time.
- **The task queue runs one task per `Config.taskDelay`.** `scheduleTask`
  used to start a timer for every call, so tasks ran in bursts, and one whose
  timer was already running ran even after a key press paused the queue. A
  `LazyRow` or `LazyColumn` with `eagerLoad` now mounts one item per
  `taskDelay`. The default is 16ms, one task per frame, where it was 50ms;
  raise `Config.taskDelay` if that is too much for a slow device.
  The DOM renderer now reports `idle` as the WebGL renderer does, so the
  queue, and `eagerLoad` with it, runs on a DOM build too: before, it never
  started there.
- **`Config.focusDebug` and `Virtual`'s `debugInfo` are for development
  builds.** A production build no longer carries the focus outline styles or
  the log, as it already carried no `keyDebug` or `focusHistoryDebug` output.
- **`useMouse` hovers at once, then at most once per `throttleBy`.** A move
  after the pointer has rested is handled immediately, where every other one
  used to wait `throttleBy` first, and nothing is hovered until the pointer
  first moves: before, the element at the top left corner could take the
  focus `throttleBy` ms after `useMouse` was called.
- **`MarqueeText` makes its two scrolling copies only for a text that was
  cut.** A focused text that fits its clip gets no extra nodes, and a text
  within 10px of the clip's width no longer scrolls. The marquee's own props
  (`marquee`, `clipWidth`, `speed`, `delay`, `scrollGap`, `easing`) are no
  longer set on the text nodes.
- **`mergeProps`** is still exported under that name — the JSX compiler uses
  it for a spread on a component — and still carries SolidTV's Proxy-free fix
  for [solidjs/solid#2282](https://github.com/solidjs/solid/issues/2282).

## Routing

`@solidtv/solid/primitives/router` requires `@solidjs/router@^2.0.1`.
Solid Router 2.0 is a redesign: a router is built from a **route tree plus a
history adapter**, and `<Route>` components no longer exist — routes are plain
data.

### `HashRouter` → `createHashRouter`

Because the route tree is supplied when the router is created, the 1.x
`<HashRouter>` component becomes a factory. Solid Router now ships
`hashHistory()` itself, so all SolidTV adds is the Proxy-free params/query path
for Chrome 38.

```diff
- <HashRouter root={App}>
-   <Route path="/" component={Home} />
-   <Route path="/show/:id" component={Show} />
- </HashRouter>
+ const Router = createHashRouter({
+   routes: [
+     { path: '/', component: Home },
+     { path: '/show/:id', component: Show },
+   ],
+ });
+
+ render(() => <Router>{(props) => <App>{props.children}</App>}</Router>);
```

`forceProxy` and `queryParams` are unchanged and still control the Proxy-free
path. `hashParser`, `bindEvent`, `SUPPORTS_PROXY`, `createMemoWithoutProxy`,
and `collectDynamicParams` are all still exported.

### `KeepAliveRoute` returns a route definition

It previously returned `<Route>` JSX; it now returns a `RouteDefinition` object
to place in a `routes` array. Its options are otherwise unchanged.

```diff
- <KeepAliveRoute path="/browse" component={Browse} />
+ createHashRouter({
+   routes: [KeepAliveRoute({ path: '/browse', component: Browse })],
+ });
```

The component's props are now typed `RouteSectionProps` (Solid Router's new
name) rather than `RouteProps`, and `isAlive` is still injected.

`KeepAlive` itself — the non-route component — has the same props.

### What is kept alive, and what it can see

In Solid 2.0 a reactive root belongs to the component that created it and is
disposed with it. A kept subtree has to outlive its route, so SolidTV roots
it under an owner that `createHashRouter` makes where your root layout
renders `props.children`. Two consequences:

- A kept page sees the router and every provider **above** that point in the
  root layout. It does not see a provider that sits in a nested layout
  between the root layout and the route.
- `KeepAlive` and `KeepAliveRoute` need a router made with
  `createHashRouter`. Without one mounted, a kept subtree still lives, but
  with no context at all.

Kept subtrees are cleared when the root layout is disposed.

> One packaging note: `@solidjs/router` ships its factory as untranspiled
> `.jsx` under the `solid` export condition, so your bundler compiles it with
> whatever `moduleName` you configured. That is fine for SolidTV — the router's
> JSX is entirely component tags, which compile to renderer-agnostic
> `createComponent` calls.

## Legacy device support

Chrome 38 (LG webOS 3.x, older Tizen, PS4) remains the floor. Solid 2.0
keeps its `SUPPORTS_PROXY` feature detection and has a path without `Proxy`
for props, spreads and `omit`. Build the legacy bundle as in the
[legacy build setup](/deploy/legacy.md): Solid 2.0 and its router use APIs
newer than Chrome 38 (`Object.assign`, `Array.prototype.includes`,
`Array.prototype.flat`), so check that your legacy build polyfills them.

Without `Proxy`:

- A spread on a component (`<Comp {...fn()} />`) goes through SolidTV's
  `mergeProps`, which the compiler wires up when `moduleName` is
  `@solidtv/solid`. A spread on an element goes through the renderer's own
  `spread`. Both keep every prop.
- The router's `params` and `query` objects are built from a fixed key list:
  pass `queryParams` to `createHashRouter` for the query keys you read.
