# DOM Renderer

SolidTV JS relies on WebGL or Canvas to deliver high-performance rendering across a wide range of devices. However, for certain devices where HTML rendering might be better suited or more performant, such as the PlayStation 5, or environments with specific WebGL constraints, we offer a standalone **DOM Renderer**.

When enabled, the DOM Renderer outputs standard HTML DOM elements instead of drawing to a canvas. This can offer advantages for particular target platforms that are highly optimized for HTML/CSS rendering.

For a device without WebGL there is a second option: the renderer's own [Canvas2D build](/articles/canvasrenderer.md), which keeps the canvas and draws it with the 2D context.

## Enabling the DOM Renderer

The renderer is chosen when the app is built, not while it runs. A build contains one of the two: the WebGL renderer by default, or the DOM renderer when your bundler resolves the `@solidtv/dom` condition. Nothing is set in application code.

### Vite

```ts
import { defineConfig, defaultClientConditions } from 'vite';

export default defineConfig({
  resolve: {
    // `conditions` replaces Vite's own list, so keep the defaults in it.
    conditions: ['@solidtv/dom', ...defaultClientConditions],
  },
  // ... other config options
});
```

`defaultClientConditions` is exported by Vite 6 and later. On Vite 5, `conditions: ['@solidtv/dom']` is enough: there it adds to the defaults.

A Vitest suite that runs on the DOM renderer (in jsdom, for example) sets the same condition in its config.

### webpack

```js
module.exports = {
  resolve: {
    conditionNames: ['@solidtv/dom', '...'],
  },
};
```

### What a build contains

A build made with the condition takes no WebGL renderer and no shader sources from SolidTV. A build made without it has no DOM renderer. To ship both, make two builds. What the app itself imports from `@solidtv/renderer` can still end up in a DOM build.

`DOM_RENDERING` from `@solidtv/solid` (or `isDomRendererActive()`) tells application code which of the two it was built for:

```ts
import { DOM_RENDERING } from '@solidtv/solid';

if (!DOM_RENDERING) {
  // @solidtv/renderer only (WebGL or Canvas2D): register shaders, set up
  // telemetry, ...
}
```

?> Before 2.0 the DOM renderer took the `SOLIDTV_DOM_RENDERING` define and `Config.domRendererEnabled = true`. Both are gone: remove them and set the condition.
