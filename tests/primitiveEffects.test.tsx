// The primitives whose effects had no test: Portal, MarqueeText, Visible and
// Image. Under Solid 2.0 an effect is a compute and an effect function, and a
// mistake in the split only shows when that code path runs.
import * as v from 'vitest';
import * as s from 'solid-js';
import * as lng from '@solidtv/solid';
import {
  Image,
  MarqueeText,
  Portal,
  Visible,
} from '@solidtv/solid/primitives';
import { renderer } from './setup.js';

v.describe('Portal', () => {
  v.test('mounts its children under the node with the given id, and takes them out when it goes', () => {
    const [show, setShow] = s.createSignal(true);
    let target!: lng.ElementNode;
    let child!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view>
        <view id="portalTarget" ref={target} />
        <s.Show when={show()}>
          <Portal mount="portalTarget">
            <view ref={child} />
          </Portal>
        </s.Show>
      </view>
    ));
    s.flush();
    v.expect(child.parent).toBe(target);
    v.expect(target.children).toContain(child);

    setShow(false);
    s.flush();
    v.expect(target.children).not.toContain(child);
    dispose();
  });

  v.test('children follow a signal read inside the portal', () => {
    const [label, setLabel] = s.createSignal('one');
    let target!: lng.ElementNode;
    let text!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view>
        <view id="portalTarget2" ref={target} />
        <Portal mount="portalTarget2">
          <text ref={text}>{label()}</text>
        </Portal>
      </view>
    ));
    s.flush();
    v.expect(text.parent).toBe(target);
    v.expect(text.text).toBe('one');

    setLabel('two');
    s.flush();
    v.expect(text.text).toBe('two');
    dispose();
  });
});

v.describe('MarqueeText', () => {
  // The renderer's `loaded` for the contained text: whether it was cut to fit.
  const loaded = (text: lng.ElementNode, truncated: boolean) =>
    text.onEvent?.loaded?.call(text, text, { truncated } as never);

  v.test('scrolls two copies once the text is wider than the clip, and stops when marquee turns off', () => {
    const [marquee, setMarquee] = s.createSignal(false);
    let box!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view ref={box} width={100}>
        <MarqueeText clipWidth={100} marquee={marquee()}>
          A text wider than the clip
        </MarqueeText>
      </view>
    ));
    s.flush();
    // Not focused yet: only the contained text, which the renderer cut.
    v.expect(box.children.length).toBe(1);
    loaded(box.children[0] as lng.ElementNode, true);

    setMarquee(true);
    s.flush();
    v.expect(box.children.length).toBe(3);
    const [first, second, contained] = box.children as lng.ElementNode[];

    // The renderer reports the first copy's size: wider than the clip.
    const stops: string[] = [];
    const animate = (name: string, node: lng.ElementNode) => {
      const real = node.lng.animate!.bind(node.lng);
      node.lng.animate = ((...args: Parameters<typeof real>) => {
        const controller = real(...args);
        const stop = controller.stop.bind(controller);
        controller.stop = () => {
          stops.push(name);
          return stop();
        };
        return controller;
      }) as typeof node.lng.animate;
    };
    animate('first', first!);
    animate('second', second!);
    first!.width = 300;
    first!.onEvent!.loaded!.call(first!, first!, {} as never);
    s.flush();

    v.expect(contained!.hidden).toBe(true);
    v.expect(first!.hidden).toBe(false);
    v.expect(second!.hidden).toBe(false);
    // The second copy starts one text width plus the gap (half the clip) on.
    v.expect(second!.lng.x).toBe(350);

    setMarquee(false);
    s.flush();
    v.expect(contained!.hidden).toBe(false);
    v.expect(stops.sort()).toEqual(['first', 'second']);
    // Once made, the copies stay for the next time.
    v.expect(box.children.length).toBe(3);
    dispose();
  });

  v.test('a text that fits makes no copies when it is focused', () => {
    const [marquee, setMarquee] = s.createSignal(false);
    let box!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view ref={box} width={100}>
        <MarqueeText clipWidth={100} marquee={marquee()}>
          Fits
        </MarqueeText>
      </view>
    ));
    s.flush();
    loaded(box.children[0] as lng.ElementNode, false);

    setMarquee(true);
    s.flush();
    v.expect(box.children.length).toBe(1);
    v.expect((box.children[0] as lng.ElementNode).hidden).toBe(false);
    dispose();
  });

  v.test('a text cut while it is focused gets its copies then', () => {
    const [marquee, setMarquee] = s.createSignal(false);
    let box!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view ref={box} width={100}>
        <MarqueeText clipWidth={100} marquee={marquee()}>
          Fits
        </MarqueeText>
      </view>
    ));
    s.flush();
    const contained = box.children[0] as lng.ElementNode;
    loaded(contained, false);
    setMarquee(true);
    s.flush();
    v.expect(box.children.length).toBe(1);

    // Its text changed to one that no longer fits.
    loaded(contained, true);
    s.flush();
    v.expect(box.children.length).toBe(3);
    dispose();
  });

  v.test('a text with no width to be cut to gets its copies when focused, as before', () => {
    const [marquee, setMarquee] = s.createSignal(false);
    let box!: lng.ElementNode;
    // No width to contain the text in: the renderer cannot tell whether it
    // overflows, so the copies measure it.
    const dispose = renderer.render(() => (
      <view ref={box} width={0}>
        <MarqueeText clipWidth={100} marquee={marquee()}>
          A text wider than the clip
        </MarqueeText>
      </view>
    ));
    s.flush();
    loaded(box.children[0] as lng.ElementNode, false);

    setMarquee(true);
    s.flush();
    v.expect(box.children.length).toBe(3);
    dispose();
  });

  v.test('its own props are not written to the text nodes', () => {
    const [marquee, setMarquee] = s.createSignal(false);
    let box!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view ref={box} width={100}>
        <MarqueeText
          clipWidth={100}
          marquee={marquee()}
          speed={100}
          delay={500}
          scrollGap={20}
          easing="linear"
          fontSize={30}
        >
          A text wider than the clip
        </MarqueeText>
      </view>
    ));
    s.flush();
    loaded(box.children[0] as lng.ElementNode, true);
    setMarquee(true);
    s.flush();

    for (const text of box.children as lng.ElementNode[]) {
      v.expect(text.fontSize).toBe(30);
      for (const own of ['marquee', 'clipWidth', 'speed', 'delay', 'scrollGap', 'easing']) {
        v.expect(text[own], own).toBeUndefined();
      }
    }
    dispose();
  });

  v.test("the app's own loaded handler still hears the contained text", () => {
    const heard: unknown[] = [];
    let box!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view ref={box} width={100}>
        <MarqueeText
          clipWidth={100}
          marquee={false}
          onEvent={{ loaded: (_el, payload) => heard.push(payload) }}
        >
          Fits
        </MarqueeText>
      </view>
    ));
    s.flush();
    loaded(box.children[0] as lng.ElementNode, false);
    v.expect(heard).toEqual([{ truncated: false }]);
    dispose();
  });

  // Scrolling asked only whether the text was wider than the clip less its
  // margin. A clip narrower than the margin made that true of a text not
  // measured yet, whose copies did not exist: a Marquee with no width starts
  // from 0 until it is laid out.
  v.test('mounted already on with a clip narrower than the margin, it waits for the text to be measured', () => {
    let box!: lng.ElementNode;
    let dispose!: () => void;
    v.expect(() => {
      dispose = renderer.render(() => (
        <view ref={box}>
          <MarqueeText clipWidth={0} marquee={true}>
            A text
          </MarqueeText>
        </view>
      )) as unknown as () => void;
      s.flush();
    }).not.toThrow();
    // Not measured: nothing scrolls, and the contained text shows.
    v.expect(box.children.length).toBe(1);
    const contained = box.children[0] as lng.ElementNode;
    v.expect(contained.hidden).toBe(false);

    // The renderer cut it: the copies are made, and scroll once measured.
    loaded(contained, true);
    s.flush();
    v.expect(box.children.length).toBe(3);
    const first = box.children[0] as lng.ElementNode;
    first.width = 300;
    first.onEvent!.loaded!.call(first, first, {} as never);
    s.flush();
    v.expect(contained.hidden).toBe(true);
    v.expect(first.hidden).toBe(false);
    dispose();
  });
});

v.describe('Visible', () => {
  v.test('hides its children instead of removing them', () => {
    const [when, setWhen] = s.createSignal(true);
    let box!: lng.ElementNode;
    let child!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view ref={box}>
        <Visible when={when()}>
          <view ref={child} />
        </Visible>
      </view>
    ));
    s.flush();
    v.expect(box.children).toContain(child);
    v.expect(child.hidden).toBe(false);

    setWhen(false);
    s.flush();
    v.expect(box.children).toContain(child);
    v.expect(child.hidden).toBe(true);

    setWhen(true);
    s.flush();
    v.expect(child.hidden).toBe(false);
    dispose();
  });
});

v.describe('Visible: what it hides stays alive', () => {
  v.test('a hidden child is not cleaned up, and still follows its signals when shown again', () => {
    const [when, setWhen] = s.createSignal(true);
    const [alpha, setAlpha] = s.createSignal(1);
    let child!: lng.ElementNode;
    let cleaned = 0;
    const Kid = () => {
      s.onCleanup(() => {
        cleaned++;
      });
      return <view ref={child} alpha={alpha()} />;
    };
    const dispose = renderer.render(() => (
      <view>
        <Visible when={when()}>
          <Kid />
        </Visible>
      </view>
    ));
    s.flush();

    setWhen(false);
    s.flush();
    v.expect(child.hidden).toBe(true);
    v.expect(cleaned).toBe(0);

    setWhen(true);
    s.flush();
    setAlpha(0.5);
    s.flush();
    v.expect(child.hidden).toBe(false);
    v.expect(child.alpha).toBe(0.5);

    dispose();
    v.expect(cleaned).toBe(1);
  });
});

v.describe('Image (DOM renderer)', () => {
  class FakeImage {
    static last: FakeImage;
    crossOrigin = '';
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    src = '';
    constructor() {
      FakeImage.last = this;
    }
  }

  v.beforeEach(() => {
    v.vi.stubGlobal('Image', FakeImage);
  });
  v.afterEach(() => {
    v.vi.unstubAllGlobals();
  });

  v.test('shows the placeholder until the image loads, and loads again when src changes', () => {
    const [src, setSrc] = s.createSignal('a.png');
    let node!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <Image ref={node} src={src()} placeholder="placeholder.png" />
    ));
    s.flush();
    v.expect(node.src).toBe('placeholder.png');
    v.expect(FakeImage.last.src).toBe('a.png');

    FakeImage.last.onload!();
    s.flush();
    v.expect(node.src).toBe('a.png');

    const first = FakeImage.last;
    setSrc('b.png');
    s.flush();
    v.expect(FakeImage.last).not.toBe(first);
    v.expect(FakeImage.last.src).toBe('b.png');
    FakeImage.last.onload!();
    s.flush();
    v.expect(node.src).toBe('b.png');
    dispose();
  });

  v.test('falls back when the image fails', () => {
    let node!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <Image
        ref={node}
        src="missing.png"
        placeholder="placeholder.png"
        fallback="fallback.png"
      />
    ));
    s.flush();
    FakeImage.last.onerror!();
    s.flush();
    v.expect(node.src).toBe('fallback.png');
    dispose();
  });
});
