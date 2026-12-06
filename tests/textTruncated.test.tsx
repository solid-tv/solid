// The DOM renderer's text `loaded` carries `truncated` (renderer 2.0.11's
// NodeTextLoadedPayload), and its text node has `truncated` as renderer v2's
// TextNode does. jsdom has no layout: size and overflow are stubbed.
import { afterEach, beforeEach, expect, test } from 'vitest';
import * as s from 'solid-js';
import type { ElementNode } from '@solidtv/solid';
import { renderer } from './setup.js';

const settle = (ms = 20) => new Promise<void>((r) => setTimeout(r, ms));

const proto = HTMLElement.prototype;
const savedScrollHeight = Object.getOwnPropertyDescriptor(
  Element.prototype,
  'scrollHeight',
)!;
const savedClientHeight = Object.getOwnPropertyDescriptor(
  Element.prototype,
  'clientHeight',
)!;

beforeEach(() => {
  // Every text box is 100 x 40 (two clamped lines); its text overflows it
  // when it is longer than 10 characters.
  proto.getBoundingClientRect = function () {
    return {
      width: 100,
      height: 40,
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 100,
      bottom: 40,
    } as DOMRect;
  };
  Object.defineProperty(Element.prototype, 'scrollHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return (this.innerText ?? this.textContent ?? '').length > 10 ? 60 : 40;
    },
  });
  Object.defineProperty(Element.prototype, 'clientHeight', {
    configurable: true,
    get() {
      return 40;
    },
  });
});

afterEach(() => {
  // Not an own property of HTMLElement.prototype before the stub: delete it,
  // or it hides Element.prototype's (and any spy on it) in later files of
  // the worker (isolate: false).
  delete (proto as { getBoundingClientRect?: unknown }).getBoundingClientRect;
  Object.defineProperty(Element.prototype, 'scrollHeight', savedScrollHeight);
  Object.defineProperty(Element.prototype, 'clientHeight', savedClientHeight);
});

test('loaded tells truncated, again when it changes at the same size', async () => {
  const events: { truncated: boolean }[] = [];
  const [txt, setTxt] = s.createSignal('short');
  let t!: ElementNode;
  const dispose = renderer.render(() => (
    <view width={1920} height={1080}>
      <text
        ref={t}
        contain="width"
        maxWidth={100}
        maxLines={2}
        onEvent={{
          loaded: (_n: unknown, p: { truncated: boolean }) => events.push(p),
        }}
      >
        {txt()}
      </text>
    </view>
  ));
  await settle();
  expect(events.at(-1)?.truncated).toBe(false);
  expect((t.lng as unknown as { truncated: boolean }).truncated).toBe(false);

  setTxt('a much longer text that is clamped');
  await settle();
  expect(events.at(-1)?.truncated).toBe(true);
  expect((t.lng as unknown as { truncated: boolean }).truncated).toBe(true);

  setTxt('short');
  await settle();
  expect(events.at(-1)?.truncated).toBe(false);
  dispose();
});
