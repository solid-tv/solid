// A fontStyle change re-measures the text and re-runs its flex parent, as
// a fontSize or text change does.
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as s from 'solid-js';
import * as lng from '@solidtv/solid';
import { renderer } from './setup.js';

// 10px per char (20px when italic), 20px per line.
function mockTextMeasure() {
  return vi
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: Element) {
      const node = (
        this as unknown as {
          _node?: { props?: { text?: unknown; fontStyle?: string } };
        }
      )._node;
      const text = node?.props?.text;
      const isText = typeof text === 'string';
      const per = node?.props?.fontStyle === 'italic' ? 20 : 10;
      const width = isText ? text.length * per : 0;
      const height = isText ? 20 : 0;
      return {
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: width,
        bottom: height,
        width,
        height,
        toJSON() {},
      } as DOMRect;
    });
}

const nextTask = () => new Promise<void>((r) => setTimeout(r, 0));
const microtasks = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('fontStyle', () => {
  it('a fontStyle change re-runs the flex parent', async () => {
    mockTextMeasure();
    // As on the WebGL renderer: render() listens for `loaded` to lay out
    // again only on the DOM renderer.
    vi.spyOn(lng.ElementNode.prototype, '_listenTextLoaded').mockImplementation(
      () => {},
    );
    const [style, setStyle] = s.createSignal<'normal' | 'italic'>('normal');
    let t!: lng.ElementNode;
    let after!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view display="flex" gap={0} height={50}>
        <text ref={t} fontStyle={style()}>
          abcde
        </text>
        <view ref={after} width={10} height={10} />
      </view>
    ));
    await nextTask();
    expect(t.width).toBe(50);
    expect(after.x).toBe(50);

    setStyle('italic');
    await microtasks();
    await nextTask();
    expect(t.width).toBe(100);
    expect(after.x).toBe(100);
    dispose();
  });
});
