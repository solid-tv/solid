// The DOM renderer and a subtree removed as a whole. Solid destroys the root
// of what it removes, and the renderer marks everything under it destroyed:
// whatever the renderer keeps per node must let go of those nodes then too,
// or every page ever shown is held, with its detached DOM, for good.
import * as v from 'vitest';
import * as s from 'solid-js';
import * as lng from '@solidtv/solid';
import { renderer } from './setup.js';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

class FakeFontFace {
  constructor(
    public family: string,
    public source: string,
  ) {}
  load(): Promise<FakeFontFace> {
    return Promise.resolve(this);
  }
}

const isConnected = Object.getOwnPropertyDescriptor(
  Node.prototype,
  'isConnected',
)!.get!;

/**
 * Counts the times the renderer looks at `text`'s element to see whether it
 * is still in the page: what it does to each text it tracks when a font has
 * loaded, before measuring it again.
 */
function visits(text: lng.ElementNode): () => number {
  let count = 0;
  const div = (text.lng as unknown as { div: HTMLElement }).div;
  Object.defineProperty(div, 'isConnected', {
    configurable: true,
    get(this: HTMLElement) {
      count++;
      return isConnected.call(this) as boolean;
    },
  });
  return () => count;
}

v.describe.runIf(lng.DOM_RENDERING)('DOM renderer: a removed subtree', () => {
  v.afterEach(() => {
    v.vi.unstubAllGlobals();
  });

  v.test('its texts leave the list a loaded font measures again', async () => {
    v.vi.stubGlobal('FontFace', FakeFontFace);
    const [shown, setShown] = s.createSignal(true);
    let kept!: lng.ElementNode;
    let gone!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view width={1920} height={1080}>
        <text ref={kept}>stays</text>
        <s.Show when={shown()}>
          <view>
            <text ref={gone}>goes with its parent</text>
          </view>
        </s.Show>
      </view>
    ));
    await wait(20);
    const keptVisits = visits(kept);
    const goneVisits = visits(gone);

    // The view goes, and the text under it with it: not removed on its own.
    setShown(false);
    await wait(20);
    v.expect(gone.destroyed).toBe(true);

    lng.loadFontToDom({ fontFamily: 'Any', fontUrl: 'any.woff2' });
    await wait(20);

    // The list is walked, and the text still shown is on it...
    v.expect(keptVisits()).toBeGreaterThan(0);
    // ...and the destroyed one is not.
    v.expect(goneVisits()).toBe(0);
    dispose();
  });

  // A looping animation the app never stopped would otherwise run on the
  // detached node for good: a write per frame, the node held, and the
  // renderer never idle, so the task queue (scheduleTask) never running.
  v.test('an animation left running on one of its nodes is stopped, and the renderer goes idle', async () => {
    const [shown, setShown] = s.createSignal(true);
    let child!: lng.ElementNode;
    const dispose = renderer.render(() => (
      <view width={1920} height={1080}>
        <s.Show when={shown()}>
          <view>
            <view ref={child} width={10} height={10} />
          </view>
        </s.Show>
      </view>
    ));
    await wait(50);
    const controller = child
      .animate({ x: 100 }, { duration: 200, loop: true })
      .start();
    let stopped = false;
    void controller.waitUntilStopped().then(() => {
      stopped = true;
    });
    await wait(50);
    const idle = v.vi.fn();
    renderer.renderer.on('idle', idle);

    setShown(false);
    await wait(200);

    v.expect(child.destroyed).toBe(true);
    v.expect(controller.state).toBe('stopped');
    // Whoever waited for it to stop is told.
    v.expect(stopped).toBe(true);
    v.expect(idle).toHaveBeenCalled();
    renderer.renderer.off('idle', idle);
    controller.stop();
    dispose();
  });
});
