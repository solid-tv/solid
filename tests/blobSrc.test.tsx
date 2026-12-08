// A Blob `src` on the DOM renderer: shown through an object URL the node owns,
// revoked once its <img> no longer uses it.
import * as v from 'vitest';
import * as s from 'solid-js';
import * as lng from '@solidtv/solid';
import { renderer } from './setup.js';

/** Lets the post-mutation pass (which destroys removed nodes) run. */
const settle = () => new Promise<void>((r) => setTimeout(r, 0));

/** The renderer node behind an element, as the DOM renderer makes it. */
const dom = (el: lng.ElementNode) => el.lng as unknown as lng.DOMNode;

const blob = () => new Blob(['x'], { type: 'image/png' });

// jsdom has no object URLs: stand in for them, tracking which are live.
let live: Set<string>;
let made: number;
const original = {
  create: URL.createObjectURL,
  revoke: URL.revokeObjectURL,
};

v.beforeEach(() => {
  live = new Set();
  made = 0;
  URL.createObjectURL = () => {
    const url = `blob:test/${++made}`;
    live.add(url);
    return url;
  };
  URL.revokeObjectURL = (url: string) => {
    v.expect(live.has(url), `revoked ${url} twice or never made`).toBe(true);
    live.delete(url);
  };
});

v.afterEach(() => {
  URL.createObjectURL = original.create;
  URL.revokeObjectURL = original.revoke;
});

/**
 * Renders an image view showing `view`'s props inside a parent, so
 * `remove()` takes it out of the tree and the renderer node is destroyed.
 */
async function renderImage(
  view: (ref: (el: lng.ElementNode) => void) => s.JSX.Element,
) {
  const [show, setShow] = s.createSignal(true);
  let el!: lng.ElementNode;
  const dispose = renderer.render(() => (
    <view width={1920} height={1080}>
      <s.Show when={show()}>{view((e) => (el = e))}</s.Show>
    </view>
  ));
  await settle();
  return {
    el,
    node: dom(el),
    async remove() {
      setShow(false);
      s.flush();
      await settle();
      dispose();
    },
  };
}

/** The URL the <img> loads. */
const shown = (node: lng.DOMNode) => node.imgEl?.getAttribute('src');

v.describe('Blob src on the DOM renderer', () => {
  v.test('<view src={blob}> shows the blob through an object URL', async () => {
    const b = blob();
    const { el, node, remove } = await renderImage((ref) => (
      <view ref={ref} width={10} height={10} src={b} />
    ));

    v.expect(el.src).toBe(b);
    v.expect(shown(node)).toBe('blob:test/1');
    // A same-origin inline source: no CORS request (old WebKit fails it).
    v.expect(node.imgEl!.hasAttribute('crossorigin')).toBe(false);

    // Restyling the same Blob reuses its URL.
    node.alpha = 0.5;
    node.w = 20;
    v.expect(made).toBe(1);
    v.expect(shown(node)).toBe('blob:test/1');

    await remove();
    v.expect(node.destroyed).toBe(true);
    v.expect(live.size).toBe(0);
  });

  v.test(
    'a new src revokes the old URL once the <img> has moved off it',
    async () => {
      const [src, setSrc] = s.createSignal<string | Blob>('poster.png');
      const { node, remove } = await renderImage((ref) => (
        <view ref={ref} width={10} height={10} src={src()} />
      ));

      const b = blob();
      setSrc(b);
      s.flush();
      v.expect(shown(node)).toBe('blob:test/1');
      // Set after render, a Blob turns an uncolored view white, as a URL does.
      v.expect(node.color).toBe(0xffffffff);

      setSrc(blob());
      s.flush();
      v.expect(shown(node)).toBe('blob:test/2');
      v.expect(live).toEqual(new Set(['blob:test/2']));

      setSrc('poster.png');
      s.flush();
      v.expect(shown(node)).toBe('poster.png');
      v.expect(live.size).toBe(0);

      // The same Blob again gets a fresh URL: its old one is revoked.
      setSrc(b);
      s.flush();
      v.expect(shown(node)).toBe('blob:test/3');

      await remove();
      v.expect(live.size).toBe(0);
    },
  );

  v.test(
    'out of bounds, the URL the <img> still shows lives until it moves off',
    async () => {
      const [src, setSrc] = s.createSignal<Blob>(blob());
      const [x, setX] = s.createSignal(0);
      const { node, remove } = await renderImage((ref) => (
        <view ref={ref} x={x()} width={10} height={10} src={src()} />
      ));
      v.expect(shown(node)).toBe('blob:test/1');

      setX(100_000);
      s.flush();
      await settle();
      setSrc(blob());
      s.flush();
      setSrc(blob());
      s.flush();
      // The <img> still shows #1; #2 was never shown, so it is revoked.
      v.expect(shown(node)).toBe('blob:test/1');
      v.expect(live).toEqual(new Set(['blob:test/1', 'blob:test/3']));

      setX(0);
      s.flush();
      await settle();
      v.expect(shown(node)).toBe('blob:test/3');
      v.expect(live).toEqual(new Set(['blob:test/3']));

      await remove();
      v.expect(live.size).toBe(0);
    },
  );

  v.test('a destroyed node makes no new URL when restyled', async () => {
    const { node, remove } = await renderImage((ref) => (
      <view ref={ref} width={10} height={10} src={blob()} />
    ));
    await remove();
    v.expect(node.destroyed).toBe(true);

    // An animation or effect that outlives the node keeps writing to it.
    node.alpha = 0.5;
    node.src = blob() as unknown as string;
    v.expect(made).toBe(1);
    v.expect(live.size).toBe(0);
  });

  v.test('a SubTexture of a Blob ImageTexture shows the Blob', async () => {
    const image = lng.renderer.createTexture('ImageTexture', { src: blob() });
    const sub = lng.renderer.createTexture('SubTexture', {
      texture: image,
      x: 2,
      y: 3,
      w: 4,
      h: 5,
    });
    const { node, remove } = await renderImage((ref) => (
      <view ref={ref} width={4} height={5} texture={sub} />
    ));

    v.expect(shown(node)).toBe('blob:test/1');
    await remove();
    v.expect(live.size).toBe(0);
  });
});
