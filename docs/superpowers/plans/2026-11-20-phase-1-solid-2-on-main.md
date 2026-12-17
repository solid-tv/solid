# Phase 1: Solid 2.0 on `main`'s Architecture Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move `@solidtv/solid` as it stands on `main` to Solid 2.0.3 and Solid Router 2.0.1, with the WebGL renderer, the DOM renderer and the Apple TV host all still working.

**Architecture:** Nothing structural changes: `ElementNode` keeps writing to `this.lng`, the DOM renderer stays where it is, and the backend is still picked by `SOLIDTV_DOM_RENDERING` plus `Config.domRendererEnabled`. The work is the Solid 2.0 API port, done by hand from three donor commits on `v2` (`2c208d2`, `4644607`, `e63c88d`) onto files that `main` has changed since.

**Tech Stack:** `solid-js` 2.0.3, `@solidjs/universal` 2.0.3, `@solidjs/router` 2.0.1, `@solidjs/vite-plugin` 3.0.1, `@solid-primitives/*` (Solid 2.0 releases), TypeScript 7, Vitest 4 on jsdom (the suite runs on the DOM renderer), `@solidtv/renderer` `^2.0.7` unchanged.

**Spec:** `docs/superpowers/specs/2026-11-20-solidtv-2.0-multi-backend-design.md` (sections 3, 8, 9 and the phase 1 row of section 10).

## Global Constraints

- Branch `solid-2.0`. Phase 0's Task 1 created it; this plan does not depend on phase 0's results.
- Exact versions: `solid-js` 2.0.3, `@solidjs/universal` 2.0.3, `@solidjs/router` 2.0.1, `@solidjs/vite-plugin` 3.0.1, `@solid-primitives/event-listener` 3.0.0, `@solid-primitives/list` 1.0.0, `@solid-primitives/mouse` 4.0.0, `@solid-primitives/scheduled` 2.0.0. Peers: `solid-js ^2.0.3`, `@solidjs/router ^2.0.1` (optional), `@solidtv/renderer ^2.0.7` (unchanged).
- Chrome 38 is the floor for everything in `src/`: no `Proxy`, `Object.assign`, `Array.from`, `includes`, generators or `async`.
- Unchanged in this phase, even though `v2` removed them: `this.lng`, `src/core/dom-renderer/*` (touch only what will not compile or run under Solid 2.0), `SOLIDTV_DOM_RENDERING`, `Config.domRendererEnabled`, the `w`, `h` and `effects` props, the `View` and `Text` components, the `./shaders` export.
- Changed for apps, because Solid 2.0 and Router 2.0 force it: `Suspense` becomes `Loading`, `SuspenseList` becomes `Reveal`, `ErrorBoundary` becomes `Errored`, `Index` becomes `<For keyed={false}>`, `HashRouter` becomes `createHashRouter`, `KeepAliveRoute` returns a route definition. No aliases for the old names.
- Port by hand. `main` has ten commits in `src/` that the donors predate, so never `git cherry-pick` a donor; read it with `git show <commit> -- <path>` and apply the same change to `main`'s file.
- Baseline before the first task: `pnpm vitest run` passes 45 files, 767 tests, 2 skipped. Every task's gate lists the files it must make green; Task 6 requires all of them.
- A one-argument `createEffect` or `createRenderEffect` is a runtime error in Solid 2.0, not a type error. Do not rely on `tsc` to find them.

## Review Focus

- A one-argument effect left in a code path no test runs: it throws only when that path runs. Pinned by `tests/effectArity.test.ts` (Task 3).
- A signal written from a key handler without `ownedWrite`: Solid 2.0 throws inside the event listener and the press silently does nothing. Pinned by `tests/ownedWrites.test.tsx` (Task 3).
- A write read back in the same tick: a key press arriving right after a focus change must see the new focus path, and `activeElement()` right after `setFocus()` must be the new node. Pinned in `tests/contract-focus.test.tsx` (Task 1).
- Static props arriving as one object: an explicit `color` must win over the "white when `src` is set" default whichever order the two are written in, on the DOM renderer too. Pinned in `tests/basic.test.tsx` (Task 1).
- A reactive spread on an engine without `Proxy`: `<view {...props} />` must still deliver every prop through SolidTV's `mergeProps` under the 2.0 compiler. Pinned in `tests/mergeProps.test.ts` (Task 1).

---

### Task 1: Toolchain and the renderer glue

**Files:**

- Modify: `package.json`, `pnpm-lock.yaml`, `vitest.config.ts`, `vitest.browser.config.ts`, `vitest.webgl.config.ts`, `bench/vite.config.ts`, `bench/size.mjs`, `tsconfig.json`, `vite-env.d.ts`, `jsx-runtime.d.ts`
- Modify: `src/render.ts`, `src/solidOpts.ts`, `src/types.ts`, `src/index.ts`, `src/mergeProps.ts`, `src/core/activeElement.ts`, `src/core/focusManager.ts`, `src/core/elementNode.ts`, `src/core/intrinsicTypes.ts`
- Test: `tests/basic.test.tsx`, `tests/contract-focus.test.tsx`, `tests/mergeProps.test.ts`

**Interfaces:**

- Produces:
  - `createElement(name: string, staticProps?: Record<string, unknown>): ElementNode` in `src/solidOpts.ts`. Each static prop is assigned through the node's own setter, in the object's key order.
  - `src/render.ts` destructures from `createRenderer` of `@solidjs/universal`: `effect`, `memo`, `createComponent`, `createElement`, `createTextNode`, `insertNode`, `insert`, `spread`, `setProp`, `applyRef`, `ref`. `use` is gone. `mergeProps` is still re-exported from `./mergeProps.js`. `Dynamic` uses `omit(props, 'component')` in place of `splitProps`. `View` and `Text` stay.
  - `src/index.ts` re-exports from `solid-js`: `For`, `Show`, `Switch`, `Match`, `Loading`, `Reveal`, `Errored`, `Repeat`.
  - `jsx-runtime.d.ts` declares SolidTV's own `JSX` namespace (Solid 2.0 ships none): as in `git show 2c208d2:jsx-runtime.d.ts`.
  - `focusPath` and `activeElement` are created with `{ ownedWrite: true }`. The focus manager calls `flush()` once after it writes the focus path, in place of its `batch()` call.

- [ ] **Step 1: Write the failing tests**

Append the two tests of `git show 2c208d2:tests/basic.test.tsx` (lines 49 to 85: `static JSX props reach the node (Solid 2.0 createElement staticProps)` and `static and reactive props coexist on one element`) to `tests/basic.test.tsx`, unchanged. Then add, mounting as that file's tests do:

```tsx
v.test(
  'an explicit static color wins over the src default in either order',
  () => {
    let a!: ElementNode;
    let b!: ElementNode;
    renderer.render(() => (
      <view>
        <view ref={a} src="poster.png" color={0xff0000ff} />
        <view ref={b} color={0xff0000ff} src="poster.png" />
      </view>
    ));
    v.expect(a.color).toBe(0xff0000ff);
    v.expect(b.color).toBe(0xff0000ff);
  },
);
```

In `tests/contract-focus.test.tsx`, with `mount` and `KeyTarget` from `tests/contract-focus-helpers.ts`:

```tsx
v.test(
  'a key press right after setFocus reaches the new focus path',
  async () => {
    let entered = 0;
    let second!: ElementNode;
    const { target, dispose } = await mount(() => (
      <view>
        <view autofocus />
        <view ref={second} onEnter={() => ((entered += 1), true)} />
      </view>
    ));
    second.setFocus();
    v.expect(activeElement()).toBe(second);
    target.down('Enter');
    v.expect(entered).toBe(1);
    dispose();
  },
);
```

In `tests/mergeProps.test.ts`, a case named `a reactive spread reaches the node without Proxy`: build props with `mergeProps({ x: 1 }, { get y() { return n(); } })` while `Proxy` is stubbed to `undefined` as that file's other cases do, render `<view ref={node} {...props} />`, and expect `node.x` to be `1`, `node.y` to be `n()`'s value, and `node.y` to follow a later `setN` after `flush()`.

- [ ] **Step 2: Run them to make sure they fail**

Run: `pnpm vitest run tests/basic.test.tsx tests/contract-focus.test.tsx tests/mergeProps.test.ts`
Expected: the new tests FAIL (static props are dropped by a one-argument `createElement`; the focus test passes or fails depending on batching, and must pass after Step 4).

- [ ] **Step 3: Move the toolchain**

Set the versions of Global Constraints in `package.json`, replace `vite-plugin-solid` with `@solidjs/vite-plugin` in `devDependencies`, in every Vite and Vitest config and in `bench/size.mjs` (same options: `hot: false`, `solid: { moduleName: '@solidtv/solid', generate: 'universal', builtIns: [] }`), mark `@solidjs/router` optional in `peerDependenciesMeta`, and run `pnpm install`. Apply `git show 2c208d2 -- tsconfig.json vite-env.d.ts jsx-runtime.d.ts` by hand.

- [ ] **Step 4: Port the glue**

Apply by hand, file by file, what `git show 2c208d2 -- src/render.ts src/solidOpts.ts src/types.ts src/index.ts src/mergeProps.ts src/core/activeElement.ts src/core/focusManager.ts src/core/elementNode.ts src/core/intrinsicTypes.ts` changed, to the interfaces above. Leave out the donor's removal of `View` and `Text`, and its changes to `src/core/flex.ts` and `flexLayout.ts` (`main` already has one flex engine).

- [ ] **Step 5: Run the gate**

Run: `pnpm vitest run tests/basic.test.tsx tests/contract-nodes.test.tsx tests/contract-styles.test.tsx tests/contract-states.test.tsx tests/contract-focus.test.tsx tests/contract-keys.test.tsx tests/contract-flex.test.tsx tests/contract-text.test.tsx tests/contract-row-column.test.tsx tests/mergeProps.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add package.json pnpm-lock.yaml vitest.config.ts vitest.browser.config.ts vitest.webgl.config.ts bench/vite.config.ts bench/size.mjs tsconfig.json vite-env.d.ts jsx-runtime.d.ts src/render.ts src/solidOpts.ts src/types.ts src/index.ts src/mergeProps.ts src/core tests/basic.test.tsx tests/contract-focus.test.tsx tests/mergeProps.test.ts
git commit -m "feat!: the renderer glue and focus manager on Solid 2.0.3"
```

---

### Task 2: `createEffectOn` and the effects outside Grid and Virtual

**Files:**

- Create: `src/primitives/utils/createEffectOn.ts`
- Modify: `src/primitives/Lazy.tsx`, `src/primitives/Marquee.tsx`, `src/primitives/portal.tsx`, `src/primitives/useMouse.ts`, `src/primitives/Image.tsx`, `src/primitives/Visible.tsx`, `src/primitives/Preserve.tsx`, `src/primitives/createFocusStack.tsx`, `src/primitives/announcer/index.ts`
- Test: `tests/createEffectOn.test.ts`

**Interfaces:**

- Produces: `createEffectOn<S, R>(deps: Accessor<S> | ReadonlyArray<Accessor<unknown>>, fn: (input: S, prevInput: S | undefined, prevValue: R | undefined) => R, options?: { defer?: boolean }): void`. It is Solid 1.x's `createEffect(on(deps, fn, options))`: `defer` skips the first run without seeding `prevInput` or `prevValue`, and `fn`'s return is the next call's `prevValue`. Internal: not exported from `src/primitives/index.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/createEffectOn.test.ts
import * as v from 'vitest';
import { createRoot, createSignal, flush } from 'solid-js';
import { createEffectOn } from '../src/primitives/utils/createEffectOn.js';

v.test('passes the input, the previous input and the previous return', () => {
  const calls: unknown[][] = [];
  const [n, setN] = createSignal(1);
  createRoot(() => {
    createEffectOn(n, (input, prevInput, prevValue: number | undefined) => {
      calls.push([input, prevInput, prevValue]);
      return input * 10;
    });
  });
  flush();
  setN(2);
  flush();
  v.expect(calls).toEqual([
    [1, undefined, undefined],
    [2, 1, 10],
  ]);
});

v.test('defer skips the first run and seeds nothing', () => {
  const calls: unknown[][] = [];
  const [n, setN] = createSignal(1);
  createRoot(() => {
    createEffectOn(
      n,
      (input, prevInput) => {
        calls.push([input, prevInput]);
      },
      { defer: true },
    );
  });
  flush();
  v.expect(calls).toEqual([]);
  setN(2);
  flush();
  v.expect(calls).toEqual([[2, undefined]]);
});

v.test('an array of accessors passes an array of values', () => {
  const calls: unknown[] = [];
  const [a] = createSignal('a');
  const [b] = createSignal(2);
  createRoot(() => {
    createEffectOn([a, b], (input) => {
      calls.push(input);
    });
  });
  flush();
  v.expect(calls).toEqual([['a', 2]]);
});
```

- [ ] **Step 2: Run them to make sure they fail**

Run: `pnpm vitest run tests/createEffectOn.test.ts`
Expected: FAIL, the module does not exist.

- [ ] **Step 3: Add `createEffectOn`**

`git show 2c208d2:src/primitives/utils/createEffectOn.ts > src/primitives/utils/createEffectOn.ts`, with `Array.isArray(deps) ? () => deps.map(…)` kept as it is (`Array.prototype.map` is available on Chrome 38).

- [ ] **Step 4: Port each listed primitive**

Every `createEffect(fn)` becomes `createEffect(compute, effect)` with the tracked reads in `compute` and the node writes in `effect`; every `createEffect(on(deps, fn, opts))` becomes `createEffectOn(deps, fn, opts)`; every `createRenderEffect(fn)` becomes the two-function form. The donor shows the split for each file: `git show 2c208d2 -- <path>`. Call sites on `main`: Lazy (two effects, one render effect), Marquee (one), portal (one), useMouse (one), Image (one render effect), announcer (one effect over `on`).

- [ ] **Step 5: Run the gate**

Run: `pnpm vitest run tests/createEffectOn.test.ts tests/lazy.test.tsx tests/contract-lazy.test.tsx tests/useMouse.test.tsx tests/focusStack.test.tsx tests/announcer-aria.spec.ts tests/announcer-speech-errors.spec.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/primitives tests/createEffectOn.test.ts
git commit -m "feat!: primitives' effects on the Solid 2.0 compute and effect split"
```

---

### Task 3: Grid, Virtual and VirtualGrid

**Files:**

- Modify: `src/primitives/Grid.tsx`, `src/primitives/Virtual.tsx`, `src/primitives/VirtualGrid.tsx`
- Modify: `tests/contract-virtual-grid.test.tsx`
- Test: `tests/effectArity.test.ts`, `tests/ownedWrites.test.tsx`

**Interfaces:**

- Consumes: `createEffectOn` (Task 2).
- Produces: no new names. Behaviour kept: every assertion of `contract-grid`, `contract-virtual` and `contract-virtual-grid` except the one below.

- [ ] **Step 1: Write the failing tests**

`tests/effectArity.test.ts`: read every `.ts` and `.tsx` file under `src/`, find each call of `createEffect(` and `createRenderEffect(`, take its argument list by matching parentheses, split it on top-level commas, and expect at least two arguments. One `v.test` named `every effect in src has a compute and an effect function`, whose failure message lists `file:line` of each offender.

`tests/ownedWrites.test.tsx`: one `v.test.each` over `Row`, `Column`, `Grid`, `Virtual` and `VirtualGrid`, each mounted through `mount` from `tests/contract-focus-helpers.ts` with six focusable children, pressing the primitive's forward key twice with `target.down(...)`:

```tsx
const errors: unknown[] = [];
const onError = (e: ErrorEvent) => errors.push(e.error);
window.addEventListener('error', onError);
// mount, press twice, await flush()
v.expect(errors).toEqual([]);
v.expect(container.selected).toBe(2);
window.removeEventListener('error', onError);
```

In `tests/contract-virtual-grid.test.tsx`, apply the one expectation change of `git show e63c88d -- tests/contract-virtual-grid.test.tsx`: `onSelectedChanged` fires once for a pending selection, not twice.

- [ ] **Step 2: Run them to make sure they fail**

Run: `pnpm vitest run tests/effectArity.test.ts tests/ownedWrites.test.tsx tests/contract-grid.test.tsx tests/contract-virtual.test.tsx tests/contract-virtual-grid.test.tsx`
Expected: FAIL. `effectArity` lists the effect sites of the three files; the others fail on a one-argument effect or on `REACTIVE_WRITE_IN_OWNED_SCOPE`.

- [ ] **Step 3: Port the effects**

As Task 2's Step 4, for Grid (two effects, one render effect), Virtual (three effects, three `on`, one render effect) and VirtualGrid (two effects, two `on`, one render effect).

- [ ] **Step 4: Apply the batching rules of `e63c88d`**

The signals written from key handlers take `{ ownedWrite: true }`: Grid's `focusedIndex`; Virtual's `cursor`, `wrapUnlocked` and `sliceItems`; VirtualGrid's `cursor` and `slice`. Code that wrote a signal and read it (or a memo of it) back in the same handler uses the value it wrote instead: Grid passes the new index to `focus()`; VirtualGrid derives the window from the new cursor and keeps the last written cursor for the items effect that runs in the same flush. `main`'s versions of these files differ from the donor's base (fixes #82, #83 and #86), so apply the rules, not the diff.

- [ ] **Step 5: Run the gate**

Run: `pnpm vitest run tests/effectArity.test.ts tests/ownedWrites.test.tsx tests/contract-grid.test.tsx tests/contract-virtual.test.tsx tests/contract-virtual-grid.test.tsx tests/contract-row-column.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/primitives/Grid.tsx src/primitives/Virtual.tsx src/primitives/VirtualGrid.tsx tests/effectArity.test.ts tests/ownedWrites.test.tsx tests/contract-virtual-grid.test.tsx
git commit -m "fix(primitives)!: Grid, Virtual and VirtualGrid under Solid 2.0 batching"
```

---

### Task 4: Async primitives

**Files:**

- Create: `src/primitives/Loading.tsx`
- Delete: `src/primitives/Suspense.tsx`
- Modify: `src/primitives/index.ts:19`, `src/primitives/createInfiniteItems.ts`, `src/primitives/utils/createBlurredImage.ts`, `src/primitives/LazyImport.ts`
- Test: `tests/loading.test.tsx`, `tests/createInfiniteItems.test.ts`, `tests/lazyImport.spec.ts`

**Interfaces:**

- Produces:
  - `Loading(props: { fallback?: Element; children: Element }): Element`, exported from `@solidtv/solid/primitives` in place of `Suspense`. The 1.x off-screen texture warm-up is gone: under Solid 2.0 the children do not exist until the pending read resolves.
  - `createInfiniteItems<T>(…)` keeps its signature and its returned tuple. Inside, `createResource(page, fetcher)` becomes an async memo read with `latest`, `createComputed` becomes a two-function effect, and `batch` is deleted.
  - `createBlurredImage(…)` returns a plain accessor of the blurred source (`undefined` until the first blur resolves) instead of a `Resource`; `.loading`, `.error` and `.state` no longer exist.

- [ ] **Step 1: Write the failing tests**

`git show 2c208d2:tests/loading.test.tsx > tests/loading.test.tsx` (two tests: `shows fallback while pending, then the children`, `renders children directly when nothing is pending`).

```ts
// tests/createInfiniteItems.test.ts
import * as v from 'vitest';
import { createRoot, flush } from 'solid-js';
import { createInfiniteItems } from '../src/primitives/createInfiniteItems.js';

v.test('pages accumulate in order as each fetch resolves', async () => {
  const fetcher = (page: number) => Promise.resolve([page * 10, page * 10 + 1]);
  let result!: ReturnType<typeof createInfiniteItems<number>>;
  createRoot(() => {
    result = createInfiniteItems<number>(fetcher);
  });
  const [items, { setPage }] = result;
  await new Promise((resolve) => setTimeout(resolve, 0));
  flush();
  v.expect(items()).toEqual([0, 1]);
  setPage(1);
  await new Promise((resolve) => setTimeout(resolve, 0));
  flush();
  v.expect(items()).toEqual([0, 1, 10, 11]);
});
```

The page starts at 0 and each resolved page is appended, as on `main` (`src/primitives/createInfiniteItems.ts:41-53`).

- [ ] **Step 2: Run them to make sure they fail**

Run: `pnpm vitest run tests/loading.test.tsx tests/createInfiniteItems.test.ts`
Expected: FAIL (`Loading` is not exported; `createResource` is not a function).

- [ ] **Step 3: Port the four files**

`Loading.tsx` is `git show 2c208d2:src/primitives/Loading.tsx`. For the other three apply by hand what `git show 2c208d2 -- <path>` did. `main`'s `LazyImport.ts` has the retry feature the donor predates: keep it, and drop only the `sharedConfig` hydration branch and the `createResource` use.

- [ ] **Step 4: Run the gate**

Run: `pnpm vitest run tests/loading.test.tsx tests/createInfiniteItems.test.ts tests/lazyImport.spec.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/primitives tests/loading.test.tsx tests/createInfiniteItems.test.ts
git commit -m "feat!: Loading replaces Suspense; async primitives without createResource"
```

---

### Task 5: The router entry

**Files:**

- Modify: `src/primitives/router.ts`, `src/primitives/KeepAlive.tsx`, `vitest.config.ts`
- Delete: `tests/stubs/solidjs-router.ts`
- Test: `tests/router.test.tsx`, `tests/keepAlive.test.tsx`

**Interfaces:**

- Produces:
  - `createHashRouter<R extends readonly RouteDefinition[]>(config: HashRouterConfig<R>)`, built on the router's `createRouter` and `hashHistory()`. `HashRouterConfig` is the router's own config plus `forceProxy?: boolean` and `queryParams?: string[]`. When `forceProxy` is true or `Proxy` is missing, the history adapter's `utils.queryWrapper` and `utils.paramsWrapper` are the Proxy-free versions.
  - Still exported: `hashParser`, `bindEvent`, `SUPPORTS_PROXY`, `createMemoWithoutProxy`, `collectDynamicParams`, `Branch`. `HashRouter` is gone.
  - `KeepAliveRoute(props): RouteDefinition`; the routed component's props are `RouteSectionProps` with `isAlive` injected. `KeepAlive` is unchanged.

- [ ] **Step 1: Check the donor's names against Router 2.0.1**

The donor targeted 2.0.0-next.17. Run: `node -e "import('@solidjs/router').then(m => console.log(['createRouter','hashHistory'].map(k => k + ':' + typeof m[k]).join(' ')))"`
Expected: `createRouter:function hashHistory:function`. If a name moved, use 2.0.1's name and keep this task's interface.

- [ ] **Step 2: Write the failing tests**

`git show 4644607:tests/router.test.tsx > tests/router.test.tsx` (five tests under `router`). Apply `git show 4644607 -- tests/keepAlive.test.tsx`. Delete `tests/stubs/solidjs-router.ts` and its alias in `vitest.config.ts`, and add the exact-match alias the donor's config has: `{ find: /^@solidtv\/solid$/, replacement: new URL('./src/index.ts', import.meta.url).pathname }`.

- [ ] **Step 3: Run them to make sure they fail**

Run: `pnpm vitest run tests/router.test.tsx tests/keepAlive.test.tsx`
Expected: FAIL, `createHashRouter` is not exported.

- [ ] **Step 4: Port `router.ts` and `KeepAlive.tsx`**

From `git show 4644607 -- src/primitives/router.ts src/primitives/KeepAlive.tsx`, by hand. The donor's `createHashRouter` uses object rest and spread; write those copies as key-by-key loops (Chrome 38).

- [ ] **Step 5: Run the gate**

Run: `pnpm vitest run tests/router.test.tsx tests/keepAlive.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/primitives/router.ts src/primitives/KeepAlive.tsx vitest.config.ts tests/router.test.tsx tests/keepAlive.test.tsx tests/stubs
git commit -m "feat(router)!: the router entry on @solidjs/router 2.0.1"
```

---

### Task 6: The whole suite, types, lint and the public surface

**Files:**

- Modify: `tests/publicApi.test.ts`, `tests/contract-types.tsx`, and whatever Steps 2 to 5 show still failing

**Interfaces:**

- Produces: a green `solid-2.0` branch, which Tasks 7 to 10 build from.

- [ ] **Step 1: Pin the export names**

In `tests/publicApi.test.ts` remove `Suspense`, `SuspenseList`, `Index`, `ErrorBoundary` and `HashRouter` from the expected names and add `Loading`, `Reveal`, `Errored`, `Repeat` and `createHashRouter`. In `tests/contract-types.tsx` apply the type-name changes of `git diff 2a8f737 e63c88d -- tests/contract-types.tsx`.

- [ ] **Step 2: Run the jsdom suite (the DOM renderer)**

Run: `pnpm test`
Expected: every file passes: the 45 baseline files minus none, plus `createEffectOn`, `effectArity`, `ownedWrites`, `loading`, `createInfiniteItems` and `router`.

- [ ] **Step 3: Types and lint**

Run: `pnpm tsc && pnpm lint`
Expected: both exit 0.

- [ ] **Step 4: The real renderer**

Run: `pnpm test:webgl`
Expected: PASS (headless Chromium through WebGL).

- [ ] **Step 5: The browser run of the jsdom suite**

Run: `pnpm test:browser`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add tests src
git commit -m "test: the public surface and the full suite on Solid 2.0"
```

---

### Task 7: The bench on Solid 2.0, and arm S

**Files:**

- Modify: `bench/src/scenarios/nav/poster.tsx`
- Create: `docs/perf/results/2026-11-phase1/README.md`, `compare-m-s.md`, `S/pass{1,2,3}/summary.md`, `M/pass{1,2,3}/summary.md`

**Interfaces:**

- Consumes: `bench/compare.mjs` and the `phase0-arm-m` tag (phase 0, Tasks 3 and 5).
- Produces: arm S, this branch after Task 6, measured against arm M: what moving to Solid 2.0 costs or saves with the architecture held fixed.

- [ ] **Step 1: Make the bench app build**

Task 1 already moved `bench/vite.config.ts` to `@solidjs/vite-plugin`. In `bench/src/scenarios/nav/poster.tsx` remove the three `batch(` calls as `git show origin/v2:bench/src/scenarios/nav/poster.tsx` did.

Run: `node bench/run.mjs --arms C --scenarios smoke --runs 1 --quick --modes time --out bench/.results-tmp/smoke`
Expected: exit 0.

- [ ] **Step 2: Check out arm M beside this tree**

```bash
git worktree add --detach ../phase1-arms/main phase0-arm-m
pnpm --dir ../phase1-arms/main install --frozen-lockfile
```

- [ ] **Step 3: Run three passes, M then S**

As phase 0's Task 5, Step 2, with `OUT=$(pwd)/docs/perf/results/2026-11-phase1`, arm M from `../phase1-arms/main` and arm S from this tree, both `--arms C --modes time,alloc,count --runs 1`.

- [ ] **Step 4: Join and record**

```bash
node bench/compare.mjs --a docs/perf/results/2026-11-phase1/M/pass1,docs/perf/results/2026-11-phase1/M/pass2,docs/perf/results/2026-11-phase1/M/pass3 --b docs/perf/results/2026-11-phase1/S/pass1,docs/perf/results/2026-11-phase1/S/pass2,docs/perf/results/2026-11-phase1/S/pass3 --labels M,S --out docs/perf/results/2026-11-phase1/compare-m-s.md
```

`README.md` holds the environment, the table, and one paragraph per section 7 row saying whether S is at, above or below M. It sets no gate: this phase's gate is functional. A row where S is more than 10% worse than M is listed for the user.

- [ ] **Step 5: Commit**

```bash
git add bench/src docs/perf/results/2026-11-phase1
git commit -m "perf: phase 1 results, main's architecture on Solid 1.9 and on 2.0"
```

---

### Task 8: The demo app

Work in `../solid-demo-app`, on a new branch `solid-2.0` from its `main`.

**Files:**

- Modify: `package.json`, `vite.config.js`, `vite.config.tizen.js`, `src/**`

**Interfaces:**

- Consumes: this repository's `dist` after Task 6 (`pnpm build`), through `"@solidtv/solid": "link:../solid"`.
- Produces: the acceptance app on Solid 2.0, which Task 9 and Task 10's device check use.

- [ ] **Step 1: Dependencies**

`solid-js` 2.0.3, `@solidjs/router` 2.0.1, `@solidjs/vite-plugin` 3.0.1 in place of `vite-plugin-solid`, `@solidtv/solid` as the link above, `@solidtv/renderer` unchanged. Run `pnpm install`.

- [ ] **Step 2: List the sites**

Run: `rg -n "createEffect\(|createRenderEffect\(|createResource|createComputed|\bbatch\(|onMount|splitProps|mergeProps|\bon\(|<Suspense|<ErrorBoundary|<Index|\.Provider|<HashRouter|<Route\b|KeepAliveRoute|/\*@once\*/" src`
Expected: the list to work through. Each pattern's replacement is in `v2`'s migration guide (`git -C ../solid show origin/v2:docs/articles/migration-1x-to-2.0.md`, sections 2 to 8 and "Routing").

- [ ] **Step 3: Port each site**

Record every change that the guide does not cover in a file `MIGRATION-NOTES.md` at the demo's root, one line each. Task 10 folds them into the guide.

- [ ] **Step 4: Build and check every route on WebGL**

Run: `pnpm build && node ../solid/bench/demo/check-routes.mjs dist --tmdb fixtures`
Expected: the build succeeds and `check-routes` exits 0 (no console error, page error or failed request on any route).

- [ ] **Step 5: Build and check every route on the DOM renderer**

Build into `dist-dom` with `SOLIDTV_DOM_RENDERING: true` in Vite's `define` and `Config.domRendererEnabled = true` set before `createRenderer`, as `docs/articles/domrenderer.md` describes.

Run: `node ../solid/bench/demo/check-routes.mjs dist-dom --tmdb fixtures`
Expected: exits 0.

- [ ] **Step 6: Commit in the demo repository**

```bash
git add -A
git commit -m "feat!: the demo app on SolidTV's Solid 2.0 branch"
```

---

### Task 9: The NativeScript host

Work in `../nativescript`, on a new branch `solid-2.0` from its `main`.

**Files:**

- Modify: `package.json`, `webpack.cjs:154-180`, `README.md`
- Modify (demo): `../solid-demo-app/nativescript/package.json`

**Interfaces:**

- Consumes: Task 8's demo branch.
- Produces: `@solidtv/nativescript` with peer `solid-js ^2.0.3`, whose `chainSolidTV` compiles JSX with the Solid 2.0 compiler. Its platform, shims, key bridge and lifecycle code are not changed.

- [ ] **Step 1: Peer and compiler**

In `package.json` set the `solid-js` peer to `^2.0.3` and replace `babel-preset-solid` with `@solidjs/babel-plugin` 2.0.2. In `webpack.cjs`, the JSX rule loads that plugin with the options it loads the preset with today: `{ moduleName, generate: 'universal', builtIns: [] }`. Confirm the option names against the package's own types before running.

- [ ] **Step 2: The host's tests**

Run: `pnpm install && pnpm test`
Expected: PASS, every existing test file.

- [ ] **Step 3: The demo's tvOS project**

In `../solid-demo-app/nativescript/package.json` set `solid-js` to `^2.0.3` and `@solidjs/router` to `^2.0.1`. Its three `link:` entries name sibling folders `nativescript`, `renderer` and `solid`; on this machine the renderer checkout is `solid-renderer`, so point that one link there. Build this repository and `../nativescript` with `pnpm build`, then in `../solid-demo-app/nativescript`:

Run: `pnpm install && pnpm build:tvos`
Expected: the build succeeds and the app lands in `platforms/tvos/build/`.

- [ ] **Step 4: Run it (operator)**

Run: `pnpm tvos` with an Apple TV simulator booted.
Expected: the Browse page draws, the arrow keys move focus, Return opens a title, and Escape on the root screen leaves the app. This needs Xcode with the tvOS platform and is run with the user.

- [ ] **Step 5: Commit in both repositories**

```bash
git -C ../nativescript add -A && git -C ../nativescript commit -m "feat!: Solid 2.0 peer and compiler"
git -C ../solid-demo-app add nativescript && git -C ../solid-demo-app commit -m "chore(nativescript): Solid 2.0"
```

---

### Task 10: Docs, and the Chrome 38 check

**Files:**

- Create: `docs/articles/migration-1x-to-2.0.md`
- Modify: `docs/_sidebar.md`, `docs/primitives/router.md`, `docs/primitives/KeepAlive.md`, `docs/articles/basics.md`, `docs/deploy/appletv.md`, `CLAUDE.md`, and every doc Step 2 lists

**Interfaces:**

- Consumes: `MIGRATION-NOTES.md` from Task 8.

- [ ] **Step 1: Bring the migration guide over**

`git show origin/v2:docs/articles/migration-1x-to-2.0.md > docs/articles/migration-1x-to-2.0.md`, then remove what this phase does not do: the whole "Renderer binding (2.0 on @solidtv/renderer 2.1)" section, and under "SolidTV-specific changes" the bullets about `View` and `Text`, the `./shaders` subpath and `VITE_USE_NEW_FLEX`. Update every version to Global Constraints'. Add the lines of `MIGRATION-NOTES.md`. Link it from `docs/_sidebar.md`.

- [ ] **Step 2: Fix the docs that show removed APIs**

Run: `rg -ln "Suspense|ErrorBoundary|<Index|HashRouter|<Route |createResource|onMount|splitProps|solid-js/universal|vite-plugin-solid" docs CLAUDE.md README.md`
Expected: after editing, only `docs/articles/migration-1x-to-2.0.md` and the 1.x migration files are listed.

- [ ] **Step 3: Verify formatting**

Run: `pnpm lint:prettier`
Expected: exit 0.

- [ ] **Step 4: The legacy bundle on the Chrome 38 TV (operator)**

Build Task 8's demo for LG (`pnpm build:lg` in `../solid-demo-app`) and install it on LGWhite as `BENCHMARKING.md` describes.
Expected: the Browse page draws and the remote moves focus. A blank screen or a script error here is a Chrome 38 failure in Solid 2.0.3 or in this port and blocks the phase; report the error text from the TV's console.

- [ ] **Step 5: Commit**

```bash
git add docs CLAUDE.md README.md
git commit -m "docs: the 1.x to 2.0 migration guide and Solid 2.0 names throughout"
```

- [ ] **Step 6: Stop for the user**

Report: the suite's totals, Task 7's table, the two `check-routes` results, and the Apple TV and LGWhite outcomes. Whether this branch is published as an alpha is the user's decision; nothing in this plan publishes.
