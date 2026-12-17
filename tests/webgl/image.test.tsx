/**
 * The Image primitive on the real renderer: it builds an ImageTexture from
 * its props and gives it to the node, and builds another when `src` changes.
 * The DOM renderer half is tests/primitiveEffects.test.tsx.
 *
 *   pnpm test:webgl
 */
import * as v from 'vitest';
import { createSignal, flush } from 'solid-js';
import type { ElementNode } from '@solidtv/solid';
import { Image } from '@solidtv/solid/primitives';
import atlasUrl from './fonts/Lato-Regular.msdf.png?url';
import { render, settle } from './setup.js';

v.test('<Image> shows a texture built from src, and a new one when src changes', async () => {
  const [src, setSrc] = createSignal(atlasUrl);
  let el!: ElementNode;
  const loaded = v.vi.fn();

  const dispose = render(() => (
    <Image
      ref={el}
      width={100}
      height={100}
      src={src()}
      onEvent={{ loaded }}
    />
  ));

  await v.vi.waitFor(() => v.expect(loaded).toHaveBeenCalled(), {
    timeout: 5000,
  });
  await settle();

  const first = el.texture;
  v.expect(first).toBeTruthy();
  v.expect(el.lng.texture).toBe(first);

  setSrc(atlasUrl + '?again');
  flush();
  v.expect(el.texture).toBeTruthy();
  v.expect(el.texture).not.toBe(first);
  dispose();
});
