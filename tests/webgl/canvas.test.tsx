/**
 * Solid on @solidtv/renderer's Canvas2D build (`__renderCanvas__: true`).
 *
 *   pnpm test:canvas
 *
 * Skipped in the WebGL run. flex-text.test.tsx pins text layout to Lato's
 * SDF metrics there; here the browser's own font draws the text, so sizes
 * are compared with each other, not with numbers.
 */
import * as v from 'vitest';
import { loadFonts, type ElementNode } from '@solidtv/solid';
import { CANVAS, latoFont, render, renderer, settle } from './setup.js';

v.describe.runIf(CANVAS)('the Canvas2D build', () => {
  v.test('draws with the 2D context, and holds no WebGL context', () => {
    // A canvas keeps the first kind of context it hands out.
    v.expect(renderer.canvas.getContext('2d')).not.toBeNull();
    v.expect(renderer.canvas.getContext('webgl')).toBeNull();
  });

  // The renderer rejects it ("SDF fonts are not supported in the Canvas
  // build"); an app lists its SDF fonts whatever it is built for.
  v.test('loadFonts skips an SDF font', async () => {
    await v.expect(loadFonts([latoFont('LatoSkipped')])).resolves.toBe(
      undefined,
    );
  });

  v.test('a flex row is sized by its text children', async () => {
    let row!: ElementNode;
    let home!: ElementNode;
    let movies!: ElementNode;

    const dispose = render(() => (
      <view ref={row} display="flex" gap={20} padding={10}>
        <text ref={home}>Home</text>
        <text ref={movies}>Movies</text>
      </view>
    ));
    await settle();

    v.expect(home.width).toBeGreaterThan(0);
    v.expect(home.height).toBeGreaterThan(0);
    v.expect(movies.width).toBeGreaterThan(home.width);
    v.expect(home.x).toBe(10);
    v.expect(movies.x).toBeCloseTo(10 + home.width + 20, 3);
    v.expect(row.width).toBeCloseTo(movies.x + movies.width + 10, 3);
    v.expect(row.height).toBeCloseTo(home.height, 3);

    dispose();
  });
});
