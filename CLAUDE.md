# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Is

SolidTV (`@solidtv/solid`) — a SolidJS-based UI framework for building TV applications over WebGL/Canvas (not DOM). Navigation is directional (arrow keys/remote), not pointer-based. UI is built with `<view>`, `<text>`, `<Row>`, `<Column>` — never DOM elements like `<div>`.

## Code Writing Rules

1. Don’t assume. Don’t hide confusion. Surface tradeoffs.
2. Minimum code that solves the problem. Nothing speculative.
3. Touch only what you must. Clean up only your own mess.
4. Define success criteria. Loop until verified.

## Commands

```sh
npm run build          # Clean build (rm -rf dist && tsc + copy jsx-runtime.d.ts)
npm run tsc            # TypeScript compile only
npm test               # Run vitest (jsdom, non-watch)
npm run test:browser   # Run vitest in Playwright/Chromium
npm run test:webgl     # tests/webgl on the real renderer (headless Chromium, WebGL build)
npm run test:canvas    # The same tests on the renderer's Canvas2D build
npm run lint           # Prettier check + oxlint
npm run lint:fix       # Auto-fix both
npm run release        # release-it (bumps version, tags, publishes to npm, creates GitHub release)
```

Run a single test file: `npx vitest tests/flex.spec.ts`

## Architecture

### Rendering Pipeline

- `src/render.ts` — Creates a SolidJS universal renderer (`solid-js/universal`) with custom node operations (`solidOpts.ts`). Exports `Dynamic`, `createRenderer`, and re-exports SolidJS flow components (`For`, `Show`, `Switch`, etc.). The core `<view>` and `<text>` intrinsic elements are registered with the renderer.
- `src/core/elementNode.ts` — `ElementNode` is the core node abstraction. Manages properties, children, flex layout, focus, states, animations, and syncs to the underlying `@solidtv/renderer` INode.
- `src/core/focusManager.ts` — Handles keyboard/remote input, focus path traversal, and key mapping. Focus walks the component tree via `onUp`/`onDown`/`onLeft`/`onRight`/`onEnter` handlers.
- `src/core/config.ts` — Runtime `Config` object (debug flags, animation settings, font defaults, focus state key).
- `src/core/flexLayout.ts` — The flex layout engine (one pass over one container). `elementNode.ts` runs it from a depth-ordered layout queue in the post-mutation pass.

### Build-Time Globals

- `SOLIDTV_DISABLE_SHADERS` — disables shader processing
- `__renderCanvas__` — `@solidtv/renderer`'s build flag: `true` is its Canvas2D build (2D context, web fonts), anything else WebGL and SDF text. The renderer reads it; in this package only `src/core/backend/webgl.ts` does, to hand `loadFonts`' web fonts (`fontUrl`) or SDF fonts to the renderer. An app defines it in its bundler (`docs/articles/canvasrenderer.md`).
- `__DEV__` — `@solidtv/renderer`'s development flag (inspector on by default, `?` for a missing glyph, assertions). This package's source does not read it: its own `isDev` is `import.meta.env.DEV` (`src/core/env.ts`). Apps, tests and the bench still define it, for the renderer.

### Entry Points (package exports)

- `@solidtv/solid` — main: `<view>`/`<text>` intrinsic elements, renderer, core node types
- `@solidtv/solid/primitives` — layout components (Row, Column, Grid, Virtual, VirtualGrid), focus utilities, announcer, router helpers, Lazy/KeepAlive
- `@solidtv/solid/devtools` — devtools integration
- `@solidtv/solid/shaders` — shader exports

### Peer Dependencies

- `solid-js` — reactivity and component model
- `@solidtv/renderer` — WebGL/Canvas rendering engine (INode, ITextNode, animations)
- `@solidjs/router` — optional, for routing primitives

### Test Setup

Tests use jsdom with the `@solidtv/dom` resolve condition (DOM renderer). `tests/setup.ts` creates a renderer with mocked `ResizeObserver`/`MutationObserver`/`document.fonts`. Vitest uses `vite-plugin-solid` with `generate: 'universal'` to compile JSX.

### Custom Conditions

The `@solidtv/source` custom import condition resolves to source `.ts` files instead of compiled `.js` — used in vitest and vite configs for dev/test.

The `@solidtv/dom` condition builds for the DOM renderer instead of WebGL. `#backend` (package.json `imports`) resolves to `src/core/backend/dom.ts` under it and to `webgl.ts` otherwise, so a bundle holds one backend; `DOM_RENDERING` is that module's constant. There is no run-time switch. `webgl.ts` is the `@solidtv/renderer` backend, whichever of the renderer's two builds (`__renderCanvas__`) the app bundles.

## Framework Rules (from AI_CODING_GUIDELINES.md)

- All nodes are `position: absolute` by default. Position with `x`, `y`, `width`, `height`.
- Colors must be 8-char hex strings (e.g., `"#ff0000ff"`). No named colors.
- Use `color` not `background`. Use object structures for `border`/`shadow`.
- No `style={{}}`, no CSS classes, no DOM elements.
- Flex: `display: "flex"` activates it. `padding` takes a number, a CSS-style array, or per-side `paddingTop`/`paddingRight`/`paddingBottom`/`paddingLeft`. Margins (number, array or per side), gap, alignItems, justifyContent, flexGrow, flexShrink and flexBasis all supported.
- Focus: `onFocusChanged`, `onFocus`, `onBlur`, `onEnter`, `onUp`/`onDown`/`onLeft`/`onRight`. One item should have `autofocus`. `Row`/`Column` manage child focus automatically.
