import { describe, it, expect } from 'vitest';
import * as s from 'solid-js';
import type { ElementNode } from '@solidtv/solid';
import { renderer } from './setup.js';

const nextTask = () => new Promise<void>((r) => setTimeout(r, 0));

describe('flexShrink: sized from the own size on every layout', () => {
  it('a shrunk item returns to its own size when the overflow goes away', async () => {
    const [showB, setShowB] = s.createSignal(true);
    let a!: ElementNode;
    const dispose = renderer.render(() => (
      <view display="flex" width={300} height={50}>
        <view ref={a} width={200} height={50} flexShrink={1} />
        <s.Show when={showB()}>
          <view width={200} height={50} flexShrink={1} />
        </s.Show>
      </view>
    ));
    await nextTask();
    expect(a.width).toBe(150);
    setShowB(false);
    await nextTask();
    expect(a.width).toBe(200);
    dispose();
  });

  it('a relayout with nothing changed does not shrink again', async () => {
    let row!: ElementNode;
    let b!: ElementNode;
    let c!: ElementNode;
    const dispose = renderer.render(() => (
      <view ref={row} display="flex" width={300} height={50}>
        <view width={250} height={50} />
        <view ref={b} width={100} height={50} flexShrink={1} minWidth={80} />
        <view ref={c} width={100} height={50} flexShrink={1} />
      </view>
    ));
    await nextTask();
    const first = [b.width, c.width];
    row.updateLayout();
    row.updateLayout();
    row.updateLayout();
    expect([b.width, c.width]).toEqual(first);
    dispose();
  });

  it('a size the app writes to a shrunk item is its new own size', async () => {
    let row!: ElementNode;
    let a!: ElementNode;
    const dispose = renderer.render(() => (
      <view ref={row} display="flex" width={300} height={50}>
        <view ref={a} width={200} height={50} flexShrink={1} />
        <view width={200} height={50} flexShrink={1} />
      </view>
    ));
    await nextTask();
    expect(a.width).toBe(150);
    a.width = 100;
    row.updateLayout();
    // Own sizes 100 and 200 overflow 300 by nothing: no shrink.
    expect(a.width).toBe(100);
    dispose();
  });
});

describe('flex with container padding', () => {
  it('flexGrow fills the space inside the padding', async () => {
    let b!: ElementNode;
    const dispose = renderer.render(() => (
      <view display="flex" width={400} height={50} padding={10}>
        <view width={100} height={30} />
        <view ref={b} width={0} height={30} flexGrow={1} />
      </view>
    ));
    await nextTask();
    // 400 - 2 * 10 - 100 = 280, ending at the end padding (390).
    expect({ x: b.x, w: b.width }).toEqual({ x: 110, w: 280 });
    dispose();
  });

  it('flexShrink shrinks to the space inside the padding', async () => {
    let a!: ElementNode;
    let b!: ElementNode;
    const dispose = renderer.render(() => (
      <view display="flex" width={300} height={50} padding={10}>
        <view ref={a} width={200} height={50} flexShrink={1} />
        <view ref={b} width={200} height={50} flexShrink={1} />
      </view>
    ));
    await nextTask();
    // 280 inside the padding, shared evenly.
    expect([a.x, a.width, b.x, b.width]).toEqual([10, 140, 150, 140]);
    dispose();
  });

  it("flexBoundary='contain' with flexGrow and padding keeps its size on relayout", async () => {
    let col!: ElementNode;
    const dispose = renderer.render(() => (
      <view
        ref={col}
        display="flex"
        flexDirection="column"
        flexBoundary="contain"
        width={100}
        height={200}
        padding={10}
      >
        <view width={100} height={20} />
        <view width={100} height={20} flexGrow={1} />
      </view>
    ));
    await nextTask();
    expect(col.height).toBe(200);
    col.updateLayout();
    col.updateLayout();
    expect(col.height).toBe(200);
    dispose();
  });

  for (const alignItems of ['flexStart', 'center', 'flexEnd'] as const) {
    it(`a row with no height fits its items and its cross padding (alignItems=${alignItems})`, async () => {
      let row!: ElementNode;
      let tall!: ElementNode;
      let short!: ElementNode;
      const dispose = renderer.render(() => (
        <view y={100} height={600} width={1000}>
          <view
            ref={row}
            display="flex"
            padding={10}
            alignItems={alignItems}
            width={400}
          >
            <view ref={tall} width={50} height={50} />
            <view ref={short} width={50} height={20} />
          </view>
        </view>
      ));
      await nextTask();
      expect(row.height).toBe(70);
      expect(tall.y).toBe(10);
      expect(short.y).toBe(
        alignItems === 'flexStart' ? 10 : alignItems === 'center' ? 25 : 40,
      );
      row.updateLayout();
      expect(row.height).toBe(70);
      dispose();
    });
  }
});
