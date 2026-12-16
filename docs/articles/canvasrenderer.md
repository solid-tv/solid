# Canvas2D Build

`@solidtv/renderer` 2.1 comes as two builds of the same code. The default draws with WebGL and SDF text. The other draws with the Canvas 2D context and web fonts, for devices that have no WebGL, such as the PlayStation 5. It never asks for a WebGL context.

The build is chosen when the app is bundled, with the renderer's `__renderCanvas__` flag. Nothing is set in application code, and the same app code runs on both. It needs `@solidtv/renderer` 2.1.0 or later.

## Enabling the Canvas2D build

### Vite

```ts
import { defineConfig } from 'vite';

export default defineConfig({
  define: {
    // true: the Canvas2D build. false: the WebGL build.
    __renderCanvas__: true,
  },
  // ... other config options
});
```

Define the flag in every config that bundles the app, `false` for WebGL: a second Vite config for a platform, Storybook and Vitest too. The dev server reads the same `define`, so it serves whichever build the flag names. Left undefined, the app draws with WebGL but the bundle holds both backends, their text and their shaders: about 24.5 kB minified (7.3 kB gzipped) of code that never runs. See [SolidTV Renderer](/articles/solidtv_renderer.md) for the renderer's other flags.

To make both builds from one config, take the flag from the environment:

```ts
// SOLIDTV_CANVAS=true vite build --outDir dist-canvas
const CANVAS = process.env.SOLIDTV_CANVAS === 'true';

export default defineConfig({
  define: {
    __renderCanvas__: CANVAS,
  },
});
```

### webpack

```js
const webpack = require('webpack');

module.exports = {
  plugins: [new webpack.DefinePlugin({ __renderCanvas__: true })],
};
```

### What a build contains

With the flag defined a bundle holds one backend. One bundle cannot switch between the two at run time: to ship both, make two builds and load the one the device can run.

## Fonts

Fonts are the one place the two builds need different things from the app. The WebGL build draws SDF fonts only (an MSDF or SSDF atlas). The Canvas2D build draws web fonts only (`.ttf`, `.woff`), loaded through the browser's FontFace API. Each rejects the other's.

Pass both kinds to `loadFonts`. SolidTV hands the renderer the ones this build draws and skips the rest:

```ts
import { loadFonts } from '@solidtv/solid';

loadFonts([
  // The WebGL build
  {
    type: 'msdf',
    fontFamily: 'Roboto',
    atlasDataUrl: '/fonts/Roboto-Regular.msdf.json',
    atlasUrl: '/fonts/Roboto-Regular.msdf.png',
  },
  // The Canvas2D build, and the DOM renderer
  {
    fontFamily: 'Roboto',
    fontUrl: '/fonts/Roboto-Regular.ttf',
    // The SDF font's metrics, from the end of Roboto-Regular.msdf.json
    metrics: {
      ascender: 1536,
      descender: -512,
      lineGap: 102,
      unitsPerEm: 2048,
    },
  },
]);
```

A font with a `fontUrl` and no `type` is a web font.

- **Every family needs a web font.** A text whose `fontFamily` has no web font loaded is not measured and draws nothing, as with a missing SDF font in the WebGL build, and nothing is logged. That includes a family the SDF list points at another font's atlas: give it a web font entry of its own, with that font's `fontUrl`. The exception is `sans-serif`, the default family: it is there from the start and draws with the browser's own font.
- **Metrics.** Give each web font the `metrics` of its SDF font: the ones on the SDF entry or, when it has none, the `lightningMetrics` at the end of its atlas JSON. Without them a web font gets `{ ascender: 800, descender: -200, lineGap: 200, unitsPerEm: 1000 }`, its lines get a different height than in the WebGL build, and flex layouts shift.
- **Sizes differ.** The browser shapes the text, so glyph shapes, text widths and line breaks are not those of the SDF font. Let flex size text containers rather than writing widths measured in the WebGL build.
- `fontStyle` (`italic`, `oblique`) is drawn. The WebGL build ignores it.

## Shaders

The built-in shader types in `@solidtv/renderer/shaders` are Canvas2D versions under the same names and props, so `border`, `borderRadius`, `shadow`, `linearGradient` and the rest work as they are. Register them exactly as in the WebGL build:

```ts
import { DOM_RENDERING } from '@solidtv/solid';
import { Rounded, RoundedWithBorder } from '@solidtv/renderer/shaders';

// False in both builds of @solidtv/renderer, true only for the DOM renderer.
if (!DOM_RENDERING) {
  renderer.registerShaderType('rounded', Rounded);
  renderer.registerShaderType('roundedWithBorder', RoundedWithBorder);
}
```

A custom shader type written in GLSL registers, but its nodes draw without the effect, with one console warning. Give it a Canvas `render` function for this build: see the renderer's [Canvas shader types](https://github.com/solid-tv/renderer/blob/main/docs/canvas-shader-types.md).

## Which build is running

The renderer reports it:

```ts
const { renderer } = createRenderer();

// 'webgl' or 'canvas'
const { renderMode } = renderer.getCapabilities();
```

In the WebGL build `getCapabilities()` reads GL parameters, so call it once and keep the result.

## What differs from the WebGL build

Nodes, animations, textures, events, focus, flex and the inspector work the same. What the app can see:

- **Drawing.** Text is the browser's. Shadows, gradients and blur are the 2D context's own, so their edges and placement differ. A textured node is tinted by its top-left colour only, and a colour node draws a two-colour gradient, not four corner colours. The colours a shader brings (border, shadow, gradient) are not faded by the node's `alpha`. The renderer lists every difference in [Canvas build: differences from the WebGL build](https://github.com/solid-tv/renderer/blob/main/docs/upgrade-1.x-to-2.0.md#canvas-build-differences-from-the-webgl-build).
- **A gradient on an image.** An image node with `colorTop` and `colorBottom`, a scrim over a backdrop for example, is tinted by the one colour and loses the gradient. Draw the gradient on a colour node above the image instead.
- **Settings.** `forceWebGL2`, `disableVertexArrayObject`, `powerPreference`, `enableContextSpy` and `imageAtlas` are ignored.
- **Compressed textures** (`.ktx`, `.pvr`) fail to load: keep `__enableCompressedTextures__` false in this build.
- **Speed.** There is no batching to gain on a 2D context. This build is for devices that cannot run WebGL, not a faster path for those that can.

## Canvas2D build or DOM renderer?

Both serve a device without WebGL. The Canvas2D build is the same renderer with another backend: one `<canvas>`, the same node tree, events and inspector. The [DOM Renderer](/articles/domrenderer.md) is a different renderer that outputs HTML elements, chosen with the `@solidtv/dom` resolve condition. Both load web fonts from the same `fontUrl` entries. Measure the two on the device before choosing.
