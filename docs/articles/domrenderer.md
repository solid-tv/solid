# DOM Renderer

SolidTV JS relies on WebGL or Canvas to deliver high-performance rendering across a wide range of devices. However, for certain devices where HTML rendering might be better suited or more performant, such as the PlayStation 5, or environments with specific WebGL constraints, we offer a standalone **DOM Renderer**.

When enabled, the DOM Renderer outputs standard HTML DOM elements instead of drawing to a canvas. This can offer advantages for particular target platforms that are highly optimized for HTML/CSS rendering.

## Enabling the DOM Renderer

Switching to the DOM Renderer is a two-step process:

### 1. Vite Configuration (Bundling)

First, you need to use a Vite flag to bundle the DOM Renderer code into your application. You do this by defining the global variable in your `vite.config.ts` so that it gets compiled correctly.

```ts
import { defineConfig } from 'vite';

export default defineConfig({
  define: {
    SOLIDTV_DOM_RENDERING: true,
  },
  // ... other config options
});
```

### 2. Runtime Configuration (Activation)

Once the bundle is configured, you must turn on the DOM Renderer in your application's `Config` settings. This allows you to toggle it on and off dynamically within the application code.

```ts
import { Config } from '@solidtv/solid';

Config.domRendererEnabled = true;

// Initialize your app...
```

By completing both setup steps, your application will output an HTML DOM structure instead of utilizing the WebGL canvas.

## Image fitting on old engines

Images with a `resizeMode` (`contain`, `cover`) are fitted with CSS `object-fit` and `object-position`. Where the engine lacks them, the DOM Renderer sizes and places the image in pixels instead.

Some engines support `object-fit` but paint a new `src` unfitted for a few frames before fitting it, so the image appears at one size and then jumps to another (seen on Chrome 38, webOS 3). Set `legacyObjectFit` in the renderer options to always fit images in pixels there:

```ts
Config.rendererOptions = {
  ...Config.rendererOptions,
  legacyObjectFit: true,
};
```

Pixel fitting cuts a `cover` image to the node box with CSS `clip`. A node with a border radius still rounds the image, through its background layer.
