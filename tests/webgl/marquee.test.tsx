/**
 * MarqueeText on the real renderer. Whether a focused text gets its two
 * scrolling copies rests on what the renderer says of the contained text
 * (`truncated` in its `loaded`), which only the real text layout can tell:
 * the jsdom suite hands that event in by hand (primitiveEffects.test.tsx).
 *
 *   pnpm test:webgl
 */
import * as v from 'vitest';
import * as s from 'solid-js';
import type { ElementNode } from '@solidtv/solid';
import { MarqueeText } from '@solidtv/solid/primitives';
import { render, settle } from './setup.js';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

v.describe('MarqueeText on the WebGL renderer', () => {
  v.test('a text wider than its clip gets its copies when focused, and scrolls', async () => {
    const [marquee, setMarquee] = s.createSignal(false);
    let box!: ElementNode;
    const dispose = render(() => (
      <view ref={box} width={200} height={50} clipping>
        <MarqueeText clipWidth={200} marquee={marquee()} delay={0} speed={400}>
          A text that is much wider than the two hundred pixels it is given
        </MarqueeText>
      </view>
    ));
    await settle();
    v.expect(box.children.length).toBe(1);

    setMarquee(true);
    // A looping animation never settles: give it time to start instead.
    await wait(500);
    v.expect(box.children.length).toBe(3);
    const [first, second, contained] = box.children as ElementNode[];
    v.expect(contained!.hidden).toBe(true);
    v.expect(first!.hidden).toBe(false);
    v.expect(second!.hidden).toBe(false);
    v.expect(first!.lng.x as number).toBeLessThan(0);

    setMarquee(false);
    await settle();
    v.expect(contained!.hidden).toBe(false);
    dispose();
  });

  v.test('a text that fits its clip makes no copies when focused', async () => {
    const [marquee, setMarquee] = s.createSignal(false);
    let box!: ElementNode;
    const dispose = render(() => (
      <view ref={box} width={600} height={50} clipping>
        <MarqueeText clipWidth={600} marquee={marquee()}>
          Short
        </MarqueeText>
      </view>
    ));
    await settle();

    setMarquee(true);
    await settle();
    v.expect(box.children.length).toBe(1);
    v.expect((box.children[0] as ElementNode).hidden).toBe(false);
    dispose();
  });
});
