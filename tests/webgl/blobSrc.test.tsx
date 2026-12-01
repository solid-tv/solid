/**
 * A Blob `src` on the real renderer: `<view src={blob}>` reaches the renderer
 * node and loads, as a URL src does. The DOM renderer half is
 * tests/blobSrc.test.tsx.
 *
 *   pnpm test:webgl
 */
import * as v from 'vitest';
import type { ElementNode } from '@solidtv/solid';
import atlasUrl from './fonts/Lato-Regular.msdf.png?url';
import { render, settle } from './setup.js';

v.test('<view src={blob}> loads the Blob', async () => {
  const blob = await (await fetch(atlasUrl)).blob();
  let el!: ElementNode;
  let dimensions: unknown;
  const failed = v.vi.fn();

  const dispose = render(() => (
    <view
      ref={el}
      width={100}
      height={100}
      src={blob}
      onEvent={{
        loaded: (_el: ElementNode, payload: { dimensions: unknown }) => {
          dimensions = payload.dimensions;
        },
        failed,
      }}
    />
  ));

  await v.vi.waitFor(() => v.expect(dimensions).toBeDefined(), {
    timeout: 5000,
  });
  await settle();

  v.expect(el.src).toBe(blob);
  v.expect(el.lng.src).toBe(blob);
  v.expect(failed).not.toHaveBeenCalled();
  v.expect(dimensions).toMatchObject({
    w: v.expect.any(Number),
    h: v.expect.any(Number),
  });
  dispose();
});
